# Putting Unprompted on the internet (Cloudflare)

> **This branch (`cloudflare-deploy`) is NOT part of the graded submission. `main` is.**
> Nothing here changes how the project runs on your own computer: `./run.sh` works exactly as before.
> The extra code only switches on when the environment variable `PUBLIC_MODE=true` is set,
> which only the Cloudflare container does.

## What you are building

```
  visitor's browser
        |  https://unprompted.<your-subdomain>.workers.dev
        v
  Cloudflare Worker  (cloudflare/src/index.ts)      <- the only public door
        |  adds X-Client-IP / X-Forwarded-* headers, wakes the container if it is asleep
        v
  Container: the Java app from ./Dockerfile, port 8080   <- no public address of its own
```

The Java app is the same code as on `main`, started in "public mode" (see *Security model* below).

## Before you start

| You need | Notes |
|---|---|
| A Cloudflare account on the **Workers Paid** plan | $5/month. Containers are not available on the Free plan. Upgrade in the dashboard: *Workers & Pages -> Plans*. |
| **Docker Desktop**, running | `wrangler deploy` builds the image on your Mac. Check with `docker info` (it must not say "Cannot connect to the Docker daemon"). On an Apple Silicon Mac the build is cross-built for `linux/amd64`, which Docker Desktop does for you; the first build is slower. |
| **Node.js 20 or newer** | `node -v`. Install from https://nodejs.org or with `brew install node`. |
| This branch checked out | `git checkout cloudflare-deploy` |

## Deploy, step by step (macOS)

1. Open Terminal and go to the Cloudflare folder:
   ```bash
   cd path/to/unprompted/cloudflare
   npm install
   ```
2. Log in to Cloudflare (a browser window opens; click *Allow*):
   ```bash
   npx wrangler login
   ```
3. Make sure Docker Desktop is running, then deploy:
   ```bash
   npx wrangler deploy
   ```
   Wrangler builds the Java image, uploads it, and publishes the Worker. The first deploy takes several minutes.
   At the end it prints your URL, which looks like `https://unprompted.<your-subdomain>.workers.dev`.
4. **Wait a few minutes after the first deploy.** Cloudflare is still preparing the container; until it is ready
   the Worker shows an "Unprompted is waking up" page that reloads by itself. Check progress with:
   ```bash
   npx wrangler containers list
   ```
5. Open the URL. The first visit after a quiet period takes a while (see *Limitations*).

### Finding the URL later

It is printed at the end of every `npx wrangler deploy`. You can also open the Cloudflare dashboard ->
*Workers & Pages* -> **unprompted**. `https://<that-url>/healthz` is answered by the Worker itself and tells you the
Worker is up (it does not wake the container). `https://<that-url>/api/health` asks the Java app.

### Logs

```bash
cd cloudflare
npx wrangler tail
```
Shows live logs (Worker messages and the Java app's `[api] GET /api/news -> 200 (35 ms)` lines). Logs are also in the
dashboard under the Worker's *Observability* tab.

### Updating

Change code on this branch, then run `npx wrangler deploy` again. Unchanged Docker layers are reused, so it is faster.
Every deploy restarts the container, which empties all visitors' in-memory data.

### Tearing it down (stop all charges)

```bash
cd cloudflare
npx wrangler delete
```
This removes the Worker, its container application and the Durable Object. You can also delete the Worker in the
dashboard, or downgrade the plan if you no longer need it.

### Trying it on your own computer first (optional)

Without Cloudflare, you can run the same image locally:
```bash
docker build -t unprompted .
docker run --rm -p 8080:8080 unprompted      # then open http://localhost:8080
```
Or run the Java app in public mode without Docker: `PUBLIC_MODE=true ./run.sh`.

## What it costs

From https://developers.cloudflare.com/containers/pricing/ (check the page, prices change):

- **$5/month** Workers Paid base price. It includes 25 GiB-hours of memory, 375 vCPU-minutes and 200 GB-hours of disk.
- Beyond that: memory $0.0000025 per GiB-second, CPU $0.000020 per vCPU-second (active use only), disk $0.00000007 per GB-second.
- The app uses the `basic` size (1/4 vCPU, 1 GiB memory, 4 GB disk) and `max_instances` is 1, so there is never more than one container.
- **A sleeping container costs nothing.** It sleeps 15 minutes after the last request.
- Rough numbers: a container that is awake only a few hours a day stays inside the included amounts, so about **$5/month**.
  A container kept awake 24 hours a day for a whole month would add roughly $7 for memory and disk, so about **$12/month** worst case.
- Network traffic (egress) is 1 TB/month free in North America/Europe. The Worker and Durable Object requests are billed separately but are tiny at this scale.

To cap the bill harder, set a billing alert in the Cloudflare dashboard, or run `npx wrangler delete` when your demo is over.

## Security model, in plain words

The demo is public, so strangers will use it. These rules are why that is safe enough for a class project:

- **Everybody gets their own private workspace.** The first visit sets a random cookie (`up_sid`). Your library, profile,
  votes and community posts are stored under that cookie only. Nobody else can see them, and you see only the built-in
  sample community posts plus your own. Because nobody ever sees someone else's text, there is nothing to moderate.
- **Nothing is written to disk.** All of it lives in the server's memory and disappears when the container sleeps,
  restarts or is redeployed. Each visitor is limited to 200 saved items and 20 posts, and the server remembers at most
  500 visitors (the least recently used is forgotten first; idle visitors are forgotten after 24 hours).
- **Rate limits per visitor IP.** 120 API calls per minute, 20 searches, 6 Distills and 10 changes per minute. Over the
  limit you get a friendly "slow down" message (`429`). At most 4 pages are downloaded for Distill at the same time.
- **Distill can't be aimed at the inside of the network.** The server refuses `localhost`, private networks, the cloud
  "metadata" address 169.254.169.254, carrier-grade NAT addresses and their IPv6 versions, and checks every redirect.
- **Other websites can't act in your name.** Writes (save, post, vote...) from a different site are refused (Origin check),
  the cookie is `SameSite=Lax` and `HttpOnly`, and a strict Content-Security-Policy plus the usual security headers are set.
- **Only the Worker can reach the Java app,** and the Worker deletes any `X-Client-IP`/`X-Forwarded-*` headers a visitor
  sends before adding its own, so nobody can fake their IP to dodge the rate limit.
- **Do not put real personal data into it.** It is a demo with no accounts and no passwords.

## Limitations (please read)

- **Cold starts.** After 15 minutes without visitors the container sleeps. The next visitor waits for Cloudflare to start it
  and for the JVM to boot, typically **tens of seconds up to about a minute**. During that time the Worker shows
  a "waking up" page (or a `503 STARTING` message inside the app) that retries by itself.
- **Data resets.** Everything visitors save disappears whenever the container sleeps, restarts or you redeploy. This is on purpose.
- **Sample data fallback.** If Hacker News, DEV, GitHub, Stack Overflow or the docs sites can't be reached, the app shows its built-in
  sample articles (the same fallback as on your computer) and says so.
- **One small container.** 1/4 vCPU shared by all visitors; many people at once will be slow. It is a class demo, not a production service.
- **Not for real user data**, and not hardened for abuse beyond the limits above.
- **Untested here:** the Cloudflare deploy itself (`wrangler deploy`) needs your account, so the steps above were checked against
  Cloudflare's documentation and a dry run, not against a live deployment. If a step fails, `npx wrangler tail` and the
  *Containers* page in the dashboard (*Workers & Pages -> Containers*) show why.

## Files on this branch

| File | What it is |
|---|---|
| `Dockerfile`, `.dockerignore` | Builds the Java app into a small image (compile with JDK 17 `--release 11`, run on a JRE, non-root user). |
| `cloudflare/wrangler.jsonc` | Worker + container settings: `basic` size, at most 1 instance, 15 minute sleep (in `index.ts`). |
| `cloudflare/src/index.ts` | The Worker: sets the trusted headers, wakes and waits for the container, shows the "waking up" page. |
| `cloudflare/package.json` | `npm run deploy`, `npm run dev`, pinned `wrangler` and TypeScript versions. |
| `src/com/unprompted/service/SessionStore.java`, `VisitorState.java` | Per-visitor in-memory data (read these: they use `ArrayList`, `HashMap` and an LRU `LinkedHashMap`). |
| `src/com/unprompted/web/PublicGuard.java`, `RateLimiter.java`, `SecurityHeaders.java` | Cookie, rate limits, Origin check and security headers. |
| `docs/CONTRACT.md` | New "Public demo mode" section and the `RATE_LIMITED` / `FORBIDDEN` error codes. |
