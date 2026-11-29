// Unprompted public demo: a Cloudflare Worker in front of ONE container that runs the Java app.
//
//   browser -> Worker (this file) -> Durable Object (UnpromptedContainer) -> container (Java, port 8080)
//
// The container has no public address of its own: the only way in is through this Worker.
// That is why the Worker is careful with headers (see forward()): the Java app trusts
// X-Client-IP, X-Forwarded-Host and X-Forwarded-Proto, so only this file may set them.

import { DurableObject } from "cloudflare:workers";

const PORT = 8080;
const SLEEP_AFTER_MS = 15 * 60 * 1000; // the container stops 15 minutes after the last request
const READY_WAIT_MS = 25_000; // how long one request waits for a cold container before showing the "starting" page
const MAX_BODY_BYTES = 128 * 1024; // the app itself refuses more than 64 KB; refuse early here

interface Env {
  UNPROMPTED: DurableObjectNamespace<UnpromptedContainer>;
}

export class UnpromptedContainer extends DurableObject<Env> {
  private starting: Promise<void> | undefined;
  private monitoring: Promise<void> | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    if (ctx.container?.running) {
      // The Durable Object restarted (for example after a deploy) while its container kept running.
      void ctx.blockConcurrencyWhile(() => ctx.container!.setInactivityTimeout(SLEEP_AFTER_MS));
      this.observeExit();
    }
  }

  async fetch(request: Request): Promise<Response> {
    try {
      await this.waitUntilReady();
    } catch {
      return startingResponse(request);
    }
    const url = new URL(request.url);
    url.protocol = "http:";
    url.host = "container";
    const forwarded = new Request(url, request);
    forwarded.headers.delete("host");
    return this.ctx.container!.getTcpPort(PORT).fetch(forwarded);
  }

  /** Starts the container if needed and waits (at most READY_WAIT_MS) until /api/health answers. */
  private async waitUntilReady(): Promise<void> {
    // Several visitors may arrive while it boots: they all share ONE startup attempt.
    this.starting ??= this.startAndWaitForPort().finally(() => {
      this.starting = undefined;
    });
    const startup = this.starting;
    startup.catch(() => {}); // a late failure after we stopped waiting must not become an unhandled rejection
    let timer = 0;
    const tooSlow = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("still starting")), READY_WAIT_MS);
    });
    try {
      await Promise.race([startup, tooSlow]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async startAndWaitForPort(): Promise<void> {
    const container = this.ctx.container!;
    if (!container.running) {
      container.start({
        enableInternet: true, // the app fetches news, search results and the pages you Distill
        env: { PUBLIC_MODE: "true", PORT: String(PORT) },
      });
    }
    this.observeExit();
    await container.setInactivityTimeout(SLEEP_AFTER_MS);

    // "running" only means startup was requested: poll the app's cheap health endpoint until it answers.
    const port = container.getTcpPort(PORT);
    for (let attempt = 0; attempt < 150; attempt++) {
      try {
        const response = await port.fetch("http://container/api/health", { signal: AbortSignal.timeout(1500) });
        await response.body?.cancel();
        if (response.ok) return;
      } catch {
        // not listening yet: try again
      }
      await scheduler.wait(300);
    }
    throw new Error("The container did not become ready");
  }

  private observeExit(): void {
    if (this.monitoring) return;
    this.monitoring = this.ctx
      .container!.monitor()
      .then(() => console.log("Container stopped"))
      .catch((error: unknown) => console.error("Container failed:", error))
      .finally(() => {
        this.monitoring = undefined;
      });
    this.ctx.waitUntil(this.monitoring);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Answered by the Worker itself: always fast, never wakes the container.
    if (url.pathname === "/healthz") {
      return Response.json({ ok: true, service: "unprompted-worker" }, { headers: { "Cache-Control": "no-store" } });
    }

    const declared = Number(request.headers.get("Content-Length") ?? "0");
    if (declared > MAX_BODY_BYTES) {
      return jsonError(413, "TOO_LARGE", "That request is too large.", "Send less text.");
    }

    return env.UNPROMPTED.getByName("main").fetch(forward(request, url));
  },
} satisfies ExportedHandler<Env>;

/**
 * A copy of the request for the container, with the headers the Java app trusts set by US:
 * anything a visitor sent under those names is deleted first, so it can't be faked.
 */
function forward(request: Request, url: URL): Request {
  const headers = new Headers(request.headers);
  for (const name of ["x-client-ip", "x-forwarded-host", "x-forwarded-proto", "x-forwarded-for", "x-real-ip", "forwarded"]) {
    headers.delete(name);
  }
  headers.set("X-Forwarded-Host", url.host);
  headers.set("X-Forwarded-Proto", url.protocol.replace(":", ""));
  headers.set("X-Client-IP", request.headers.get("CF-Connecting-IP") ?? "unknown");
  headers.delete("cf-connecting-ip"); // the app reads X-Client-IP; one name is enough
  return new Request(request, { headers });
}

/** What a visitor sees while the container is booting after a sleep: a page that retries by itself, or a JSON error for the app. */
function startingResponse(request: Request): Response {
  const retryAfter = "10";
  if (new URL(request.url).pathname.startsWith("/api/")) {
    return jsonError(503, "STARTING", "Unprompted is waking up.", "This takes about a minute after a quiet period. Try again in a few seconds.", retryAfter);
  }
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="${retryAfter}"><title>Unprompted is waking up</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;color:#1b1d22}h1{font-size:1.4rem}p{color:#555}@media(prefers-color-scheme:dark){body{background:#121419;color:#eceef2}p{color:#aab}}</style></head>
<body><h1>Unprompted is waking up</h1><p>The demo sleeps when nobody is using it, and starting it again takes up to a minute. This page reloads by itself every ${retryAfter} seconds.</p></body></html>`;
  return new Response(page, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": retryAfter, "Cache-Control": "no-store" },
  });
}

function jsonError(status: number, code: string, message: string, hint: string, retryAfter?: string): Response {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (retryAfter) headers["Retry-After"] = retryAfter;
  return Response.json({ error: { code, message, hint } }, { status, headers });
}
