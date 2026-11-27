// Tiny shared state: who you are, which URLs are saved, recent searches.
import { api } from "./api.js";
import { normalizeUrl, storage } from "./util.js";

const subs = new Map();
export function on(evt, fn) {
  if (!subs.has(evt)) subs.set(evt, new Set());
  subs.get(evt).add(fn);
  return () => subs.get(evt).delete(fn);
}
export function emit(evt, data) { subs.get(evt)?.forEach((fn) => fn(data)); }

export const state = {
  me: null,
  health: null,
  saved: new Map(), // normalizedUrl -> savedId
  libraryLoaded: false,
};

export const isSaved = (url) => state.saved.has(normalizeUrl(url));
export const savedId = (url) => state.saved.get(normalizeUrl(url));
export function markSaved(url, id) { state.saved.set(normalizeUrl(url), id); emit("saved", { url, id }); }
export function markUnsaved(url) { state.saved.delete(normalizeUrl(url)); emit("saved", { url, id: null }); }

export function setLibrary(items) {
  state.saved = new Map(items.map((i) => [normalizeUrl(i.resource.url), i.id]));
  state.libraryLoaded = true;
  emit("library", items);
}

export async function loadLibraryIndex() {
  try { const lib = await api.library(); setLibrary(lib.items); return lib; } catch { return null; }
}

export async function loadMe() {
  try { state.me = await api.me(); emit("me", state.me); } catch { /* shown on Profile */ }
  return state.me;
}
export function setMe(me) { state.me = me; emit("me", me); }

// ---- Recent searches (per browser) ----
export const recent = {
  list: () => storage.get("recentSearches", []),
  add(q) {
    const s = q.trim();
    if (!s) return;
    const list = [s, ...recent.list().filter((x) => x.toLowerCase() !== s.toLowerCase())].slice(0, 6);
    storage.set("recentSearches", list);
  },
  clear: () => storage.set("recentSearches", []),
};
