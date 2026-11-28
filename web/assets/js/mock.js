// Mock backend: implements every endpoint in docs/CONTRACT.md with fixture data,
// realistic latency (300–900ms), contract-exact error envelopes, and switchable
// failure modes so every UI state can be demoed without the Java server.
//
// Enable with ?mock=1 (persisted in sessionStorage). It is also used automatically
// when /api/health is unreachable. Failure modes: ?mockFail=offline|errors, or the
// "Demo data" pill / command palette.

import { ApiError, storage, normalizeUrl, sleep } from "./util.js";
import { NEWS, RESOURCES, SUGGESTIONS, POSTS, LIBRARY, ME, ARTICLES, ago } from "./mock-data.js";

const SOURCES = ["Hacker News", "DEV Community", "GitHub", "Stack Overflow", "Official Docs"];

// ---- Persistent mock state (sessionStorage so a reload keeps your changes) ----
const KEY = "mockState.v1";
const byId = new Map([...RESOURCES, ...NEWS].map((r) => [r.id, r]));

function initialState() {
  return {
    library: LIBRARY.map((l) => ({ id: l.id, resource: byId.get(l.resourceId), savedAt: l.savedAt, collection: l.collection, note: l.note, status: l.status })),
    posts: POSTS.map((p) => ({ ...p })),
    me: { ...ME },
    seq: 6000,
  };
}
let state = storage.get(KEY, null, "session") || initialState();
const persist = () => storage.set(KEY, state, "session");

export const failMode = {
  get() { return storage.get("mockFail", "none", "session"); },
  set(v) { storage.set("mockFail", v, "session"); },
};

// ---- Helpers ----
const latency = (min = 300, max = 900) => sleep(min + Math.random() * (max - min));
const fail = (status, code, message, hint) => { throw new ApiError({ status, code, message, hint }); };
const tokens = (q) => String(q || "").toLowerCase().split(/[^a-z0-9+#.]+/).filter((t) => t.length > 1);
const hash = (s) => { let h = 0; for (const c of String(s)) h = (h * 33 + c.charCodeAt(0)) >>> 0; return h; };
const clone = (x) => JSON.parse(JSON.stringify(x));
const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || "").join("") || "?";

const TYPE_WORDS = {
  tutorial: "tutorial", tutorials: "tutorial", guide: "tutorial", docs: "documentation", documentation: "documentation",
  discussion: "discussion", question: "discussion", repo: "repository", repos: "repository", repository: "repository", news: "news",
};

function scoreResource(r, toks) {
  const title = r.title.toLowerCase();
  const sum = (r.summary || "").toLowerCase();
  const tags = r.tags.join(" ").toLowerCase();
  let s = 0;
  for (const t of toks) {
    if (TYPE_WORDS[t] === r.type) s += 2;
    if (title.includes(t)) s += 4;
    if (tags.includes(t)) s += 3;
    if (sum.includes(t)) s += 1;
  }
  if (s === 0) return 0;
  if (r.type === "documentation" && r.meta.official) s += 1.5;
  s += Math.log10(1 + r.score) * 0.4;
  return s;
}

function serverErrorsOn() { return failMode.get() === "errors"; }
function offlineOn() { return failMode.get() === "offline"; }

// ---- Endpoints ----
async function health() {
  await latency(120, 300);
  const off = offlineOn();
  return { ok: true, version: "1.0.0-demo", sources: SOURCES.map((name) => ({ name, status: off && name !== "Official Docs" ? "down" : name === "Stack Overflow" ? "unknown" : "up" })) };
}

async function getNews(params) {
  await latency();
  if (serverErrorsOn()) fail(502, "SOURCE_UNAVAILABLE", "Couldn't reach Hacker News or DEV right now.", "Both news sources timed out. Try again in a minute.");
  const topic = params.get("topic") || "all";
  const limit = Math.min(Number(params.get("limit")) || 30, 50);
  let items = NEWS.filter((n) => topic === "all" || n.tags.includes(topic));
  items = items.slice().sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)).slice(0, limit);
  const off = offlineOn();
  return {
    items: clone(items),
    fetchedAt: off ? ago(26) : new Date().toISOString(),
    offline: off,
    warnings: off ? ["Hacker News didn't respond, so these are bundled stories from the last refresh."] : [],
  };
}

async function search(params) {
  const started = performance.now();
  await latency(400, 900);
  const q = (params.get("q") || "").trim();
  if (!q) fail(400, "INVALID_INPUT", "Type something to search for.", "Try a library, an error message, or a concept like “rag evaluation”.");
  if (serverErrorsOn()) fail(500, "INTERNAL", "Search broke on our side.", "This one's on us, not your query. Try again, and if it keeps happening restart the server.");
  const type = params.get("type") || "all";
  const sort = params.get("sort") || "relevance";
  const toks = tokens(q);
  const warnings = [];
  const off = offlineOn();
  let pool = [...RESOURCES, ...NEWS];
  if (off) {
    warnings.push("GitHub didn't respond", "Stack Overflow didn't respond", "Hacker News didn't respond", "DEV Community didn't respond");
    pool = pool.filter((r) => r.source === "Official Docs" || hash(r.id) % 2 === 0);
  } else if (hash(q) % 3 === 0) {
    warnings.push("Stack Overflow didn't respond in time");
    pool = pool.filter((r) => r.source !== "Stack Overflow");
  }
  let scored = pool.map((r) => ({ r, s: scoreResource(r, toks) })).filter((x) => x.s > 0);
  const counts = { all: scored.length, news: 0, tutorial: 0, documentation: 0, discussion: 0, repository: 0 };
  scored.forEach((x) => counts[x.r.type]++);
  if (type !== "all") scored = scored.filter((x) => x.r.type === type);
  const time = (r) => (r.publishedAt ? new Date(r.publishedAt).getTime() : 0);
  if (sort === "recent") scored.sort((a, b) => time(b.r) - time(a.r));
  else if (sort === "popular") scored.sort((a, b) => b.r.score - a.r.score);
  else scored.sort((a, b) => b.s - a.s);
  return { query: q, items: clone(scored.map((x) => x.r)), counts, tookMs: Math.round(performance.now() - started), offline: off, warnings };
}

async function suggest(params) {
  await latency(40, 120);
  const q = (params.get("q") || "").trim().toLowerCase();
  if (!q) return { suggestions: [] };
  const lib = state.library.map((l) => l.resource.title.toLowerCase());
  const all = [...new Set([...SUGGESTIONS, ...lib])];
  const starts = all.filter((s) => s.startsWith(q));
  const contains = all.filter((s) => !s.startsWith(q) && s.includes(q));
  return { suggestions: [...starts, ...contains].slice(0, 6) };
}

function isPrivateHost(host) {
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?$)/i.test(host) || host.endsWith(".local");
}

async function distill(body) {
  const raw = String(body?.url || "").trim();
  let u;
  try { u = new URL(raw); } catch { u = null; }
  if (!u || !/^https?:$/.test(u.protocol)) {
    await latency(200, 400);
    fail(400, "INVALID_INPUT", "That doesn't look like a web address.", "Paste a full link that starts with https://");
  }
  if (isPrivateHost(u.hostname)) {
    await latency(200, 400);
    fail(400, "INVALID_INPUT", "Distill only reads public web pages.", "Links to localhost or private network addresses are blocked for safety.");
  }
  await latency(1800, 2600);
  if (serverErrorsOn() || /paywall|fail|login/i.test(raw)) {
    fail(422, "EXTRACTION_FAILED", "Couldn't find readable text on that page.", "It may be behind a login or built entirely with JavaScript. Try the article's print view, or a different link.");
  }
  const known = [...RESOURCES, ...NEWS].find((r) => normalizeUrl(r.url) === normalizeUrl(raw));
  const art = ARTICLES.find((a) => a.match.test(raw) || (known && a.match.test(known.title))) || ARTICLES[ARTICLES.length - 1];
  const words = art.blocks.reduce((n, b) => n + b.text.split(/\s+/).length, 0) * 3; // the "real page" is longer than our excerpt
  const host = u.hostname.replace(/^www\./, "");
  const headings = art.blocks.filter((b) => b.kind === "h2" || b.kind === "h3").map((b) => b.text);
  const keyPoints = art.blocks.filter((b) => b.kind === "p").slice(0, 8).filter((_, i) => i % 2 === 0).slice(0, 4).map((b) => b.text.split(/(?<=\.)\s/)[0]);
  return {
    url: raw,
    title: known?.title || art.title,
    siteName: known ? (known.source === "Official Docs" ? host : known.source) : art.siteName === "Applied ML Notes" ? host : art.siteName,
    description: known?.summary || art.description,
    author: known?.author || art.author,
    readingMinutes: known?.meta?.readingMinutes || Math.max(1, Math.round(words / 230)),
    wordCount: known?.meta?.readingMinutes ? known.meta.readingMinutes * 230 : words,
    headings,
    keyPoints,
    blocks: clone(art.blocks),
    links: clone(art.links),
    fetchedAt: new Date().toISOString(),
    image: known?.image || null, // optional in the contract
  };
}

function collections() {
  const m = new Map([["Inbox", 0]]);
  state.library.forEach((l) => m.set(l.collection, (m.get(l.collection) || 0) + 1));
  return [...m].map(([name, count]) => ({ name, count }));
}

async function getLibrary() {
  await latency(250, 600);
  if (serverErrorsOn()) fail(500, "INTERNAL", "Couldn't open your library file.", "data/library.json may be locked by another program. Close it and retry.");
  const items = state.library.slice().sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));
  return { items: clone(items), collections: collections() };
}

async function saveToLibrary(body) {
  await latency(250, 500);
  const r = body?.resource;
  if (!r || !r.url || !r.title) fail(400, "INVALID_INPUT", "That item is missing a title or link.", "Try saving it again from the search results.");
  const dupe = state.library.find((l) => normalizeUrl(l.resource.url) === normalizeUrl(r.url));
  if (dupe) fail(409, "DUPLICATE", "Already in your library.", `It's in ${dupe.collection}.`);
  if (body.status != null && !["to-read", "in-progress", "done"].includes(body.status)) fail(400, "INVALID_INPUT", "Status must be to-read, in-progress or done.", "");
  const item = { id: "lib-" + ++state.seq, resource: clone(r), savedAt: body.savedAt || new Date().toISOString(), collection: (body.collection || "Inbox").trim() || "Inbox", note: body.note || "", status: body.status || "to-read" };
  state.library.unshift(item);
  persist();
  return { __status: 201, ...clone(item) };
}

async function patchLibrary(id, body) {
  await latency(150, 350);
  const item = state.library.find((l) => l.id === id);
  if (!item) fail(404, "NOT_FOUND", "That saved item no longer exists.", "It may have been deleted in another tab. Refresh your library.");
  if (body.status != null && !["to-read", "in-progress", "done"].includes(body.status)) fail(400, "INVALID_INPUT", "Status must be to-read, in-progress or done.", "");
  if (body.collection != null) {
    const c = String(body.collection).trim();
    if (!c || c.length > 40) fail(400, "INVALID_INPUT", "Collection names need 1 to 40 characters.", "");
    item.collection = c;
  }
  if (body.note != null) {
    if (String(body.note).length > 2000) fail(400, "INVALID_INPUT", "Notes can be up to 2,000 characters.", "");
    item.note = String(body.note);
  }
  if (body.status != null) item.status = body.status;
  persist();
  return clone(item);
}

async function deleteLibrary(id) {
  await latency(150, 350);
  const i = state.library.findIndex((l) => l.id === id);
  if (i < 0) fail(404, "NOT_FOUND", "That saved item no longer exists.", "It may have been deleted already.");
  state.library.splice(i, 1);
  persist();
  return { deleted: true };
}

function publicPost(p) {
  const { voters, ...rest } = p;
  return { ...clone(rest), votedByMe: voters.includes(state.me.handle) || p.votedByMe };
}

async function getCommunity(params) {
  await latency();
  if (serverErrorsOn()) fail(500, "INTERNAL", "Couldn't load community posts.", "data/community.json couldn't be read. Restart the server and try again.");
  const sort = params.get("sort") || "top";
  const tag = (params.get("tag") || "").trim().toLowerCase();
  let posts = state.posts.slice();
  const tagCounts = new Map();
  posts.forEach((p) => p.tags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1)));
  if (tag) posts = posts.filter((p) => p.tags.includes(tag));
  posts.sort(sort === "new" ? (a, b) => new Date(b.createdAt) - new Date(a.createdAt) : (a, b) => b.votes - a.votes || new Date(b.createdAt) - new Date(a.createdAt));
  const tags = [...tagCounts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { posts: posts.map(publicPost), tags };
}

async function createPost(body) {
  await latency(400, 800);
  const title = String(body?.title || "").trim();
  const text = String(body?.body || "").trim();
  const url = body?.url ? String(body.url).trim() : "";
  const tags = Array.isArray(body?.tags) ? body.tags : [];
  if (!["resource", "discovery", "improvement"].includes(body?.kind)) fail(400, "INVALID_INPUT", "Pick what kind of post this is.", "Resource, discovery or improvement.");
  if (title.length < 4 || title.length > 120) fail(400, "INVALID_INPUT", "Titles need 4 to 120 characters.", `Yours has ${title.length}.`);
  if (text.length < 10 || text.length > 2000) fail(400, "INVALID_INPUT", "The body needs 10 to 2,000 characters.", `Yours has ${text.length}.`);
  if (url && !/^https?:\/\//i.test(url)) fail(400, "INVALID_INPUT", "Links must start with http:// or https://", "");
  if (tags.length > 5) fail(400, "INVALID_INPUT", "Use up to 5 tags.", "");
  if (/spam|buy now/i.test(title)) fail(400, "INVALID_INPUT", "That title looks like spam.", "Describe what you found in your own words.");
  const me = state.me;
  const p = { id: "post-" + ++state.seq, kind: body.kind, title, url: url || null, body: text, tags: tags.map((t) => String(t).toLowerCase()),
    author: { name: me.name, handle: me.handle, initials: me.initials }, votes: 1, votedByMe: true, createdAt: new Date().toISOString(), voters: [me.handle] };
  state.posts.unshift(p);
  persist();
  return { __status: 201, ...publicPost(p) };
}

async function vote(id) {
  await latency(150, 400);
  const p = state.posts.find((x) => x.id === id);
  if (!p) fail(404, "NOT_FOUND", "That post was removed.", "Refresh to see the latest posts.");
  const h = state.me.handle;
  const had = p.voters.includes(h) || p.votedByMe;
  if (had) { p.voters = p.voters.filter((v) => v !== h); p.votedByMe = false; p.votes -= 1; }
  else { p.voters.push(h); p.votedByMe = true; p.votes += 1; }
  persist();
  return { votes: p.votes, votedByMe: p.votedByMe };
}

function meShape() {
  const me = state.me;
  const posts = state.posts.filter((p) => p.author.handle === me.handle);
  return { ...clone(me), stats: { saved: state.library.length, posts: posts.length, votesReceived: posts.reduce((n, p) => n + Math.max(0, p.votes - 1), 0) } };
}

async function getMe() {
  await latency(200, 450);
  if (serverErrorsOn()) fail(500, "INTERNAL", "Couldn't load your profile.", "data/user.json couldn't be read. Restart the server and try again.");
  return meShape();
}

async function putMe(body) {
  await latency(300, 600);
  const name = String(body?.name || "").trim();
  const handle = String(body?.handle || "").trim();
  if (name.length < 1 || name.length > 60) fail(400, "INVALID_INPUT", "Names need 1 to 60 characters.", "");
  if (!/^[a-z0-9_]{3,20}$/.test(handle)) fail(400, "INVALID_INPUT", "Handles use 3 to 20 lowercase letters, numbers or underscores.", "Like maya_builds or devon22.");
  if (["admin", "root", "unprompted"].includes(handle)) fail(400, "INVALID_INPUT", `@${handle} is reserved.`, "Pick another handle.");
  const old = state.me.handle;
  state.me = { ...state.me, name, handle, initials: initials(name) };
  state.posts.forEach((p) => {
    if (p.author.handle === old) p.author = { name, handle, initials: state.me.initials };
    p.voters = p.voters.map((v) => (v === old ? handle : v));
  });
  persist();
  return meShape();
}

/** Route a request to its mock handler. Mirrors the Java WebServer routing table. */
export async function handle(method, path, body, headers = {}) {
  if (["POST", "PUT", "PATCH"].includes(method) && !/^application\/json/i.test(headers["Content-Type"] || "")) {
    await latency(80, 160);
    fail(415, "INVALID_INPUT", "Requests with a body must be sent as JSON.", "Set the header Content-Type: application/json.");
  }
  const url = new URL(path, "http://mock.local");
  const p = url.pathname;
  const q = url.searchParams;
  let m;
  if (method === "GET" && p === "/api/health") return health();
  if (method === "GET" && p === "/api/news") return getNews(q);
  if (method === "GET" && p === "/api/search") return search(q);
  if (method === "GET" && p === "/api/search/suggest") return suggest(q);
  if (method === "POST" && p === "/api/distill") return distill(body);
  if (method === "GET" && p === "/api/library") return getLibrary();
  if (method === "POST" && p === "/api/library") return saveToLibrary(body);
  if ((m = p.match(/^\/api\/library\/([^/]+)$/))) {
    if (method === "PATCH") return patchLibrary(decodeURIComponent(m[1]), body || {});
    if (method === "DELETE") return deleteLibrary(decodeURIComponent(m[1]));
  }
  if (method === "GET" && p === "/api/community") return getCommunity(q);
  if (method === "POST" && p === "/api/community") return createPost(body);
  if (method === "POST" && (m = p.match(/^\/api\/community\/([^/]+)\/vote$/))) return vote(decodeURIComponent(m[1]));
  if (method === "GET" && p === "/api/me") return getMe();
  if (method === "PUT" && p === "/api/me") return putMe(body);
  await latency(100, 200);
  fail(404, "NOT_FOUND", `No endpoint for ${method} ${p}.`, "Check docs/CONTRACT.md for the list of routes.");
}

export function resetMockState() { state = initialState(); persist(); }
