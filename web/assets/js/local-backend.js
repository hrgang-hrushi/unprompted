// Browser-side backend for the public demo.
//
// Vercel runs several server instances at once and cannot pin a visitor to one of them, so the
// per-visitor state (library, profile, own community posts, votes) cannot live on the server there.
// When GET /api/health says "publicMode": true, api.js sends these endpoints here instead of the network:
//   GET/POST /api/library, PATCH/DELETE /api/library/{id}, GET/PUT /api/me,
//   GET/POST /api/community, POST /api/community/{id}/vote.
// Requests and responses have the same shape (and the same error codes and messages) as the Java server
// (see docs/CONTRACT.md), so the views do not know the difference.
//
// Everything is one JSON blob in localStorage under "unprompted.demo.v1". Whatever is read back is
// untrusted (the visitor, an extension or an old version may have written it): it is rebuilt field by field
// with type checks and length caps and never used as markup. If storage is unavailable (private window,
// blocked site data, quota) the blob lives in memory for as long as the page stays open.

import { ApiError, normalizeUrl } from "./util.js";

export const STORAGE_KEY = "unprompted.demo.v1";
export const MAX_LIBRARY = 200;
export const MAX_POSTS = 20;
const MAX_VOTES = 400;

const STATUSES = ["to-read", "in-progress", "done"];
const KINDS = ["resource", "discovery", "improvement"];
const TYPE_LABELS = { news: "AI News", tutorial: "Tutorial", documentation: "Documentation", discussion: "Discussion", repository: "Repository" };
const DEFAULT_COLLECTION = "Inbox";

// ---------------------------------------------------------------- errors

const fail = (status, code, message, hint = "") => { throw new ApiError({ status, code, message, hint }); };
const invalid = (message, hint = "") => fail(400, "INVALID_INPUT", message, hint);

// ---------------------------------------------------------------- small helpers

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const collapse = (s) => String(s).trim().replace(/\s+/g, " ");
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const int = (v, fallback = 0) => (Number.isFinite(v) ? Math.max(-1e12, Math.min(1e12, Math.trunc(v))) : fallback);

function isHttpUrl(s) {
  if (typeof s !== "string" || !s.trim()) return false;
  try { const u = new URL(s.trim()); return (u.protocol === "http:" || u.protocol === "https:") && !!u.hostname; } catch { return false; }
}

function isoOrNull(v) {
  if (typeof v !== "string" || !v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

function randomHex(n = 8) {
  try {
    const a = new Uint8Array(n / 2);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  }
}

function hashCode(s) {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return (h >>> 0).toString(16);
}

/** Request-body field that must be text when present (like Json.requireString on the server). */
function reqString(body, key, fallback) {
  const v = body ? body[key] : undefined;
  if (v === undefined || v === null) return fallback;
  if (typeof v !== "string") invalid(`"${key}" must be text.`, `Send it as a string, e.g. "${key}": "...".`);
  return v;
}

function reqStringList(body, key) {
  const v = body ? body[key] : undefined;
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) invalid(`"${key}" must be a list.`, `Send it like "${key}": ["java", "testing"].`);
  return v.map((x) => {
    if (typeof x !== "string") invalid(`Every item in "${key}" must be text.`, 'Send it like ["java", "testing"].');
    return x;
  });
}

const initialsOf = (name) => {
  const words = collapse(name).split(" ").filter(Boolean);
  if (!words.length) return "?";
  const first = Array.from(words[0])[0] || "";
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] || "" : "";
  return (first + last).toUpperCase();
};

const normalizeTag = (t) => String(t).trim().replace(/^#+/, "").toLowerCase().replace(/\s+/g, "-");

// ---------------------------------------------------------------- validation (mirrors the Java server)

function checkName(name) {
  const n = collapse(name ?? "");
  if (!n) invalid("Your name can't be empty.", "Type the name you'd like others to see.");
  if (n.length > 40) invalid("Your name is too long (max 40 characters).", "Try a shorter version, like your first name and last initial.");
  return n;
}

function checkHandle(handle) {
  const h = String(handle ?? "").trim();
  if (h.length < 3 || h.length > 20) invalid("Your handle must be 3–20 characters long.", "Use lower-case letters, numbers and underscores, e.g. maya_builds.");
  if (!/^[a-z0-9_]+$/.test(h)) {
    let s = h.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
    if (s.length < 3) s = "coder_" + s;
    invalid("Your handle can only use lower-case letters, numbers and underscores.", `Try something like ${s.slice(0, 20)}.`);
  }
  return h;
}

function checkCollection(name) {
  const c = collapse(name ?? "");
  if (!c || c.length > 40) invalid("A collection name must be 1–40 characters.", 'Try something short like "Java project".');
  return c;
}

function checkNote(note) {
  const n = note ?? "";
  if (n.length > 2000) invalid("Notes can be at most 2000 characters.", "Shorten the note a little.");
  return n;
}

function checkStatus(status) {
  if (!STATUSES.includes(status)) invalid(`Unknown status "${status}".`, "Use to-read, in-progress or done.");
  return status;
}

function checkSavedAt(value) {
  if (value == null || (typeof value === "string" && !value.trim())) return new Date().toISOString();
  const t = typeof value === "string" ? Date.parse(value.trim()) : NaN;
  if (Number.isNaN(t)) invalid("savedAt must be a time like 2026-11-26T14:03:00Z.", "Leave it out to use the current time.");
  if (t > Date.now() + 60000) invalid("savedAt can't be in the future.", "Leave it out to use the current time.");
  return new Date(t).toISOString();
}

// ---------------------------------------------------------------- rebuilding objects from untrusted data

/** A Resource with only known fields, capped lengths and a safe URL. Returns null if it is unusable. */
function cleanResource(r) {
  if (!isObj(r)) return null;
  const type = r.type;
  if (!Object.prototype.hasOwnProperty.call(TYPE_LABELS, type)) return null;
  const title = collapse(str(r.title, 400)).slice(0, 300);
  const url = str(r.url, 2000).trim();
  if (!title || !isHttpUrl(url)) return null;
  const m = isObj(r.meta) ? r.meta : {};
  let meta;
  let score = int(r.score);
  if (type === "news") meta = { comments: int(m.comments), domain: str(m.domain, 200) };
  else if (type === "tutorial") meta = { readingMinutes: int(m.readingMinutes, 5), level: str(m.level, 30) || "Beginner" };
  else if (type === "documentation") meta = { framework: str(m.framework, 80), official: m.official !== false };
  else if (type === "discussion") meta = { answers: int(m.answers), answered: m.answered === true };
  else { meta = { stars: int(m.stars, score), language: str(m.language, 60), forks: int(m.forks) }; score = meta.stars; }
  const tags = (Array.isArray(r.tags) ? r.tags : []).filter((t) => typeof t === "string").slice(0, 20).map((t) => t.slice(0, 60));
  return {
    id: str(r.id, 120).trim() || `${type}-${hashCode(normalizeUrl(url))}`,
    type, typeLabel: TYPE_LABELS[type], title, url,
    source: str(r.source, 100), summary: str(r.summary, 3000),
    image: isHttpUrl(r.image) && r.image.length <= 2000 ? r.image : null,
    author: str(r.author, 200), publishedAt: isoOrNull(r.publishedAt), tags, score, meta,
  };
}

function cleanSaved(i) {
  if (!isObj(i)) return null;
  const resource = cleanResource(i.resource);
  const id = str(i.id, 40);
  if (!resource || !/^[A-Za-z0-9_-]{1,40}$/.test(id)) return null;
  let collection = collapse(str(i.collection, 200)).slice(0, 40);
  if (!collection) collection = DEFAULT_COLLECTION;
  return {
    id, resource, savedAt: isoOrNull(i.savedAt) || new Date().toISOString(), collection,
    note: str(i.note, 2000), status: STATUSES.includes(i.status) ? i.status : "to-read",
  };
}

function cleanAuthor(a) {
  if (!isObj(a)) return null;
  const name = collapse(str(a.name, 100)).slice(0, 40);
  const handle = str(a.handle, 40);
  if (!name || !/^[a-z0-9_]{3,20}$/.test(handle)) return null;
  return { name, handle, initials: initialsOf(name) };
}

/** A community post (from the browser blob, or a seed post the server sent). votes = the count BEFORE my own vote. */
function cleanPost(p, { own = false } = {}) {
  if (!isObj(p)) return null;
  const id = str(p.id, 60);
  const author = cleanAuthor(p.author);
  const title = collapse(str(p.title, 300)).slice(0, 120);
  const body = str(p.body, 2500).slice(0, 2000);
  if (!/^[A-Za-z0-9_-]{1,60}$/.test(id) || !author || !title || !body || !KINDS.includes(p.kind)) return null;
  const tags = [];
  for (const t of Array.isArray(p.tags) ? p.tags : []) {
    if (typeof t !== "string") continue;
    const n = normalizeTag(t.slice(0, 60)).slice(0, 30);
    if (n && !tags.includes(n)) tags.push(n);
    if (tags.length >= 5) break;
  }
  return {
    id, kind: p.kind, title, url: isHttpUrl(p.url) && p.url.length <= 2000 ? p.url.trim() : null, body, tags, author,
    votes: own ? 0 : Math.max(0, int(p.votes) - (p.votedByMe === true ? 1 : 0)),
    createdAt: isoOrNull(p.createdAt) || new Date().toISOString(),
  };
}

function defaultMe() {
  return { name: "Guest Coder", handle: "guest", joinedAt: new Date().toISOString() };
}

function cleanMe(me) {
  const d = defaultMe();
  if (!isObj(me)) return d;
  const name = collapse(str(me.name, 200));
  const handle = str(me.handle, 40).trim();
  return {
    name: name && name.length <= 40 ? name : d.name,
    handle: /^[a-z0-9_]{3,20}$/.test(handle) ? handle : d.handle,
    joinedAt: isoOrNull(me.joinedAt) || d.joinedAt,
  };
}

function cleanBlob(raw) {
  const b = isObj(raw) ? raw : {};
  const library = [];
  const seen = new Set();
  for (const i of Array.isArray(b.library) ? b.library : []) {
    const c = cleanSaved(i);
    if (!c || seen.has(c.id) || seen.has("u:" + normalizeUrl(c.resource.url))) continue;
    seen.add(c.id); seen.add("u:" + normalizeUrl(c.resource.url));
    library.push(c);
    if (library.length >= MAX_LIBRARY) break;
  }
  const posts = [];
  const postIds = new Set();
  for (const p of Array.isArray(b.posts) ? b.posts : []) {
    const c = cleanPost(p, { own: true });
    if (!c || postIds.has(c.id)) continue;
    postIds.add(c.id);
    posts.push(c);
    if (posts.length >= MAX_POSTS) break;
  }
  const votes = {};
  if (isObj(b.votes)) {
    for (const id of Object.keys(b.votes).slice(0, MAX_VOTES)) {
      if (b.votes[id] === true && /^[A-Za-z0-9_-]{1,60}$/.test(id)) votes[id] = true;
    }
  }
  const me = cleanMe(b.me);
  // Own posts always carry my current name and handle.
  const mine = { name: me.name, handle: me.handle, initials: initialsOf(me.name) };
  posts.forEach((p) => { p.author = mine; });
  return { v: 1, me, library, posts, votes };
}

// ---------------------------------------------------------------- storage

let memory = null;        // the blob as text, used when localStorage can't be used
let useMemory = false;

function readBlob() {
  let text = null;
  if (!useMemory) {
    try { text = localStorage.getItem(STORAGE_KEY); } catch { useMemory = true; }
  }
  if (useMemory) text = memory;
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
  return cleanBlob(parsed);
}

function writeBlob(blob) {
  const text = JSON.stringify(blob);
  memory = text;
  if (useMemory) return;
  try { localStorage.setItem(STORAGE_KEY, text); } catch { useMemory = true; }
}

// ---------------------------------------------------------------- endpoints

const sortByNewest = (a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt);

function collections(items) {
  const m = new Map([[DEFAULT_COLLECTION, 0]]);
  items.forEach((i) => m.set(i.collection, (m.get(i.collection) || 0) + 1));
  return [...m].map(([name, count]) => ({ name, count }));
}

function listLibrary(b) {
  return { items: b.library, collections: collections(b.library) };
}

function addToLibrary(b, body) {
  const rawResource = body?.resource;
  if (rawResource !== undefined && rawResource !== null && !isObj(rawResource)) invalid('"resource" must be an object.', "Send the resource exactly as the search API returned it.");
  if (!isObj(rawResource)) invalid("The resource is missing.", "Send the resource object you want to save.");
  if (!Object.prototype.hasOwnProperty.call(TYPE_LABELS, rawResource.type)) invalid(`Unknown resource type "${str(rawResource.type, 40)}".`, "Use one of: news, tutorial, documentation, discussion, repository.");
  if (!collapse(str(rawResource.title, 400))) invalid("The resource needs a title.", "Every saved item must have a title.");
  if (!isHttpUrl(rawResource.url)) invalid("The resource link must start with http:// or https://.", "Check the url field of the resource.");
  const resource = cleanResource(rawResource);
  const collection = checkCollection(reqString(body, "collection", DEFAULT_COLLECTION));
  const note = checkNote(reqString(body, "note", ""));
  const status = checkStatus(reqString(body, "status", "to-read"));
  const savedAt = checkSavedAt(reqString(body, "savedAt", null));
  const dupe = b.library.find((i) => normalizeUrl(i.resource.url) === normalizeUrl(resource.url));
  if (dupe) fail(409, "DUPLICATE", `"${dupe.resource.title}" is already in your library.`, `It's in your "${dupe.collection}" collection.`);
  if (b.library.length >= MAX_LIBRARY) invalid(`Your library is full (${MAX_LIBRARY} items).`, "Delete something you've finished with before saving more.");
  const saved = { id: "lib-" + randomHex(8), resource, savedAt, collection, note, status };
  // Newest first; a restored item goes back to its old place, not the top.
  let at = 0;
  while (at < b.library.length && Date.parse(b.library[at].savedAt) > Date.parse(savedAt)) at++;
  b.library.splice(at, 0, saved);
  return saved;
}

const savedNotFound = () => fail(404, "NOT_FOUND", "That saved item doesn't exist (maybe it was deleted).", "Refresh your library.");

function updateSaved(b, id, body) {
  const saved = b.library.find((i) => i.id === id);
  if (!saved) savedNotFound();
  const has = (k) => isObj(body) && Object.prototype.hasOwnProperty.call(body, k);
  // Validate everything first, so a bad field changes nothing at all.
  const collection = has("collection") ? checkCollection(reqString(body, "collection", "")) : null;
  const note = has("note") ? checkNote(reqString(body, "note", "")) : null;
  const status = has("status") ? checkStatus(reqString(body, "status", "")) : null;
  if (collection != null) saved.collection = collection;
  if (note != null) saved.note = note;
  if (status != null) saved.status = status;
  return saved;
}

function deleteSaved(b, id) {
  const i = b.library.findIndex((x) => x.id === id);
  if (i < 0) savedNotFound();
  b.library.splice(i, 1);
}

function meShape(b) {
  const me = b.me;
  return {
    name: me.name, handle: me.handle, initials: initialsOf(me.name), joinedAt: me.joinedAt,
    stats: {
      saved: b.library.length,
      posts: b.posts.length,
      votesReceived: b.posts.reduce((n, p) => n + postVotes(b, p), 0),
    },
  };
}

const postVotes = (b, p) => Math.max(0, p.votes) + (b.votes[p.id] ? 1 : 0);

function publicPost(b, p) {
  return {
    id: p.id, kind: p.kind, title: p.title, url: p.url, body: p.body, tags: p.tags.slice(),
    author: { ...p.author }, votes: postVotes(b, p), votedByMe: !!b.votes[p.id], createdAt: p.createdAt,
  };
}

function allPosts(b, seed) {
  const own = new Set(b.posts.map((p) => p.id));
  const seeds = (Array.isArray(seed) ? seed : []).map((p) => cleanPost(p)).filter((p) => p && !own.has(p.id));
  return [...b.posts, ...seeds];
}

function listCommunity(b, params, seed) {
  const sort = params.get("sort") || "top";
  if (sort !== "top" && sort !== "new") invalid(`Unknown sort "${sort}".`, "Use top or new.");
  const tag = normalizeTag(params.get("tag") || "");
  const posts = allPosts(b, seed);
  const counts = new Map();
  posts.forEach((p) => p.tags.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const shown = posts.filter((p) => !tag || p.tags.includes(tag)).map((p) => publicPost(b, p));
  const time = (p) => Date.parse(p.createdAt);
  shown.sort(sort === "new" ? (x, y) => time(y) - time(x) : (x, y) => y.votes - x.votes || time(y) - time(x));
  const tags = [...counts].map(([name, count]) => ({ name, count })).sort((x, y) => y.count - x.count || (x.name < y.name ? -1 : 1));
  return { posts: shown, tags };
}

function createPost(b, body) {
  if (b.posts.length >= MAX_POSTS) invalid(`You've reached the limit of ${MAX_POSTS} posts.`, "This is a demo. Run the app on your own computer for more.");
  const kind = reqString(body, "kind", "");
  if (!KINDS.includes(kind)) invalid("Pick what kind of post this is.", "Use resource, discovery or improvement.");
  const title = collapse(reqString(body, "title", ""));
  if (title.length < 4 || title.length > 120) invalid(`The title must be 4–120 characters (yours is ${title.length}).`, "Sum up your tip in one short sentence.");
  const text = reqString(body, "body", "").trim();
  if (text.length < 10 || text.length > 2000) invalid(`The post text must be 10–2000 characters (yours is ${text.length}).`, "Explain what you found and why it helps.");
  let url = reqString(body, "url", "").trim();
  if (!url) url = null;
  else if (!isHttpUrl(url) || url.length > 2000) invalid("The link must start with http:// or https://.", "Paste the full address, or leave the link empty.");
  const tags = [];
  for (const raw of reqStringList(body, "tags")) {
    const t = normalizeTag(raw);
    if (t.length > 30) invalid("Tags can be at most 30 characters.", 'Use short tags like "testing".');
    if (t && !tags.includes(t)) tags.push(t);
  }
  if (tags.length > 5) invalid("A post can have at most 5 tags.", "Keep the 5 that fit best.");
  const me = b.me;
  const post = {
    id: "post-" + randomHex(8), kind, title, url, body: text, tags,
    author: { name: me.name, handle: me.handle, initials: initialsOf(me.name) }, votes: 0, createdAt: new Date().toISOString(),
  };
  b.posts.unshift(post);
  return post;
}

function toggleVote(b, id, seed) {
  const post = allPosts(b, seed).find((p) => p.id === id);
  if (!post) fail(404, "NOT_FOUND", "That post doesn't exist (maybe it was removed).", "Refresh the community page.");
  if (b.votes[id]) delete b.votes[id];
  else {
    if (Object.keys(b.votes).length >= MAX_VOTES) invalid("You've used up the votes this demo can remember.", "Remove an upvote before adding another.");
    b.votes[id] = true;
  }
  return { votes: postVotes(b, post), votedByMe: !!b.votes[id] };
}

function updateMe(b, body, seed) {
  const name = checkName(reqString(body, "name", b.me.name));
  const handle = checkHandle(reqString(body, "handle", b.me.handle));
  if (handle !== b.me.handle && (Array.isArray(seed) ? seed : []).some((p) => p?.author?.handle === handle)) {
    invalid(`@${handle} is already used by another community member.`, "Pick a different handle.");
  }
  b.me = { ...b.me, name, handle };
  b.posts.forEach((p) => { p.author = { name, handle, initials: initialsOf(name) }; });
  return meShape(b);
}

// ---------------------------------------------------------------- routing

/** True for the requests this module answers (api.js asks before calling handle). */
export function handles(method, path) {
  const p = path.split("?")[0];
  if (p === "/api/library") return method === "GET" || method === "POST";
  if (/^\/api\/library\/[^/]+$/.test(p)) return method === "PATCH" || method === "DELETE";
  if (p === "/api/me") return method === "GET" || method === "PUT";
  if (p === "/api/community") return method === "GET" || method === "POST";
  return method === "POST" && /^\/api\/community\/[^/]+\/vote$/.test(p);
}

/**
 * Answers one request. `getSeed()` returns (a promise of) the shared seed posts from the real server;
 * it is only called when the answer needs them.
 */
export async function handle(method, path, body, { getSeed = async () => [] } = {}) {
  const url = new URL(path, "http://local.invalid");
  const p = url.pathname;
  let m;
  const b = readBlob();
  const save = (result) => { writeBlob(b); return JSON.parse(JSON.stringify(result)); };

  if (p === "/api/library" && method === "GET") return JSON.parse(JSON.stringify(listLibrary(b)));
  if (p === "/api/library" && method === "POST") return save(addToLibrary(b, body));
  if ((m = p.match(/^\/api\/library\/([^/]+)$/))) {
    const id = decodeURIComponent(m[1]);
    if (method === "PATCH") return save(updateSaved(b, id, body));
    if (method === "DELETE") { deleteSaved(b, id); return save({ deleted: true }); }
  }
  if (p === "/api/me" && method === "GET") return JSON.parse(JSON.stringify(meShape(b)));
  if (p === "/api/me" && method === "PUT") {
    const seed = await getSeed().catch(() => null); // best effort: only used to keep handles unique
    return save(updateMe(b, body, seed));
  }
  if (p === "/api/community" && method === "GET") return JSON.parse(JSON.stringify(listCommunity(b, url.searchParams, await getSeed())));
  if (p === "/api/community" && method === "POST") return save(publicPost(b, createPost(b, body)));
  if (method === "POST" && (m = p.match(/^\/api\/community\/([^/]+)\/vote$/))) {
    const id = decodeURIComponent(m[1]);
    const seed = b.posts.some((x) => x.id === id) ? [] : await getSeed();
    return save(toggleVote(b, id, seed));
  }
  return fail(404, "NOT_FOUND", `No endpoint for ${method} ${p}.`, "Check docs/CONTRACT.md for the list of routes.");
}
