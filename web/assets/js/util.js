// Small shared helpers: safe HTML templating, formatting, storage.

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s));

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

function val(v) {
  if (v == null || v === false || v === true) return "";
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(val).join("");
  return esc(v);
}

/** Tagged template: interpolations are escaped unless wrapped in raw() or produced by html``. */
export function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += val(vals[i]) + strings[i + 1];
  return new Raw(out);
}

export const icon = (name, cls = "") => raw(`<svg class="i ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`);

export function setHTML(el, tpl) { el.innerHTML = val(tpl); return el; }

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Error type for every failed API call (real or mock). */
export class ApiError extends Error {
  constructor({ status = 0, code = "INTERNAL", message = "Something broke on our side.", hint = "" } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

// ---- Formatting ----

/** "3h ago", "yesterday", "Nov 12" */
export function relTime(iso, now = Date.now()) {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const s = Math.round((now - t) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d}d ago`;
  if (d < 30) return `${Math.round(d / 7)}w ago`;
  const date = new Date(t);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

export function fullDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/** 15234 → "15.2k", 1200000 → "1.2m" */
export function compact(n) {
  const x = Number(n) || 0;
  const a = Math.abs(x);
  if (a < 1000) return String(x);
  if (a < 1e6) return (x / 1e3).toFixed(a < 1e4 ? 1 : a < 1e5 ? 1 : 0).replace(/\.0$/, "") + "k";
  return (x / 1e6).toFixed(1).replace(/\.0$/, "") + "m";
}

export const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}
export function pathOf(url) {
  try { const u = new URL(url); return (u.hostname.replace(/^www\./, "") + u.pathname).replace(/\/$/, ""); } catch { return url || ""; }
}
export function normalizeUrl(url) {
  try {
    const u = new URL(url);
    u.hash = "";
    let s = u.protocol + "//" + u.hostname.replace(/^www\./, "").toLowerCase() + u.pathname.replace(/\/+$/, "") + u.search;
    return s.toLowerCase();
  } catch { return String(url || "").trim().toLowerCase(); }
}
export function isHttpUrl(s) {
  try { const u = new URL(String(s).trim()); return u.protocol === "http:" || u.protocol === "https:"; } catch { return false; }
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Wrap matched query words in <mark class="hit"> (input already escaped). */
export function highlight(text, query) {
  const safe = esc(text);
  const words = String(query || "").toLowerCase().split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return raw(safe);
  const re = new RegExp(`(${words.join("|")})`, "gi");
  // Adjacent matches joined only by a hyphen or space read as one swipe ("react-hooks").
  return raw(safe.replace(re, '<mark class="hit">$1</mark>').replace(/<\/mark>([-\s])<mark class="hit">/g, "$1"));
}

// ---- Storage (never throws: private mode, blocked cookies, quota) ----
export const storage = {
  get(key, fallback = null, area = "local") {
    try {
      const s = (area === "session" ? sessionStorage : localStorage).getItem("unprompted." + key);
      return s == null ? fallback : JSON.parse(s);
    } catch { return fallback; }
  },
  set(key, value, area = "local") {
    try { (area === "session" ? sessionStorage : localStorage).setItem("unprompted." + key, JSON.stringify(value)); } catch { /* ignore */ }
  },
  remove(key, area = "local") {
    try { (area === "session" ? sessionStorage : localStorage).removeItem("unprompted." + key); } catch { /* ignore */ }
  },
};

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Deterministic pastel-ish avatar tint from a handle. */
export function avatarTint(seed = "") {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hues = [48, 152, 210, 265, 18, 330, 190];
  return `hsl(${hues[h % hues.length]} 70% 82%)`;
}

export const LANG_COLORS = {
  TypeScript: "#3178c6", JavaScript: "#e8c600", Python: "#3572a5", Java: "#b07219", Go: "#00add8",
  Rust: "#dea584", "C++": "#f34b7d", C: "#555555", Ruby: "#701516", Swift: "#f05138", Kotlin: "#a97bff",
  Shell: "#89e051", HTML: "#e34c26", CSS: "#563d7c", "Jupyter Notebook": "#da5b0b", PHP: "#4f5d95", "C#": "#178600",
};
