// API client. Calls the real Java server with fetch, parses the contract's error
// envelope into a typed ApiError {status, code, message, hint}. Falls back to the
// mock layer when ?mock=1 is set or the server can't be reached.

import { ApiError, storage } from "./util.js";

export { ApiError };

let mode = "real"; // "real" | "mock"
let mock = null;
let local = null;        // local-backend.js, loaded only when the server says it is the public demo
let publicMode = false;  // true: the visitor's library, profile and posts live in this browser
let seedPosts = null;    // promise of the shared seed community posts (fetched once from the server)
const listeners = new Set();

export const getMode = () => mode;
/** True on the public demo: the page keeps the visitor's own data in this browser (see local-backend.js). */
export const isPublicMode = () => mode === "real" && publicMode;
export const onModeChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

async function loadMock() {
  if (!mock) mock = await import("./mock.js");
  return mock;
}

async function useMock(reason) {
  await loadMock();
  mode = "mock";
  listeners.forEach((fn) => fn(mode, reason));
}

/** Decide between the real server and demo data. Returns the health payload. */
export async function init() {
  const params = new URLSearchParams(location.search);
  if (params.get("mock") === "0") storage.remove("mock", "session");
  if (params.get("mock") === "1") storage.set("mock", true, "session");
  const fm = params.get("mockFail");
  if (fm) storage.set("mockFail", fm, "session");

  if (storage.get("mock", false, "session")) {
    await useMock("flag");
    return api.health().catch(() => null);
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch("/api/health", { signal: ctrl.signal, headers: { Accept: "application/json" } });
    clearTimeout(t);
    const data = await res.json();
    if (!res.ok || !data || data.ok !== true) throw new Error("unhealthy");
    mode = "real";
    if (data.publicMode === true) {
      local = await import("./local-backend.js");
      publicMode = true;
    }
    return data;
  } catch {
    await useMock("unreachable");
    return api.health().catch(() => null);
  }
}

const WRITES = new Set(["POST", "PUT", "PATCH"]);
const activity = new Set();
/** Called after every call that touches outside sources (news, search, distill). */
export const onActivity = (fn) => { activity.add(fn); return () => activity.delete(fn); };
const TOUCHES_SOURCES = /^\/api\/(news|search(?!\/suggest)|distill)/;

async function request(method, path, body) {
  if (!TOUCHES_SOURCES.test(path)) return send(method, path, body);
  try {
    const data = await send(method, path, body);
    activity.forEach((fn) => fn({ path, data }));
    return data;
  } catch (error) {
    activity.forEach((fn) => fn({ path, error }));
    throw error;
  }
}

async function send(method, path, body) {
  // Every write carries a JSON body and Content-Type: application/json (the server
  // answers 415 otherwise). Body-less writes like a vote send "{}".
  if (WRITES.has(method) && body === undefined) body = {};
  const headers = { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) };
  if (mode === "mock") {
    const data = await mock.handle(method, path, body, headers);
    if (data && "__status" in data) { const { __status, ...rest } = data; return rest; }
    return data;
  }
  if (publicMode && local.handles(method, path)) {
    return local.handle(method, path, body, { getSeed });
  }
  return network(method, path, body, headers);
}

/** The shared seed posts: the real server's list, fetched once (they are read-only for everyone). */
function getSeed() {
  if (!seedPosts) {
    seedPosts = network("GET", "/api/community?sort=new", undefined, { Accept: "application/json" }).then((d) => d.posts || []);
    seedPosts.catch(() => { seedPosts = null; }); // a failure is not cached: the next call tries again
  }
  return seedPosts;
}

async function network(method, path, body, headers) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError({
      status: 0, code: "NETWORK",
      message: "Couldn't reach the Unprompted server.",
      hint: "Check that run.sh is still running in your terminal, then try again.",
    });
  }
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON body */ }
  if (!res.ok) {
    const e = (data && data.error) || {};
    throw new ApiError({
      status: res.status,
      code: e.code || (res.status >= 500 ? "INTERNAL" : "INVALID_INPUT"),
      message: e.message || `The server answered with an error (${res.status}).`,
      hint: e.hint || "",
    });
  }
  if (data == null) throw new ApiError({ status: res.status, code: "INTERNAL", message: "The server sent a response we couldn't read.", hint: "Try again. If it keeps happening, restart the server." });
  return data;
}

const qs = (o) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => { if (v != null && v !== "") p.set(k, v); });
  const s = p.toString();
  return s ? "?" + s : "";
};
const enc = encodeURIComponent;

export const api = {
  health: () => request("GET", "/api/health"),
  news: ({ topic = "all", limit = 30, refresh = false } = {}) => request("GET", "/api/news" + qs({ topic, limit, refresh: refresh ? "true" : "" })),
  search: ({ q, type = "all", sort = "relevance" }) => request("GET", "/api/search" + qs({ q, type, sort })),
  suggest: (q) => request("GET", "/api/search/suggest" + qs({ q })),
  distill: (url) => request("POST", "/api/distill", { url }),
  library: () => request("GET", "/api/library"),
  // Optional fields let "Undo delete" restore an item exactly as it was.
  save: (resource, { collection, note, status, savedAt } = {}) => request("POST", "/api/library", {
    resource,
    ...(collection ? { collection } : {}), ...(note ? { note } : {}), ...(status ? { status } : {}), ...(savedAt ? { savedAt } : {}),
  }),
  updateSaved: (id, patch) => request("PATCH", "/api/library/" + enc(id), patch),
  deleteSaved: (id) => request("DELETE", "/api/library/" + enc(id)),
  community: ({ sort = "top", tag = "" } = {}) => request("GET", "/api/community" + qs({ sort, tag })),
  createPost: (post) => request("POST", "/api/community", post),
  vote: (id) => request("POST", "/api/community/" + enc(id) + "/vote"),
  me: () => request("GET", "/api/me"),
  updateMe: (data) => request("PUT", "/api/me", data),
};

export async function getMockControls() { return loadMock(); }
