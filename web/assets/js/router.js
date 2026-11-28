// Hash router with View Transitions. Routes: #/, #/news, #/search?q=, #/distill?url=,
// #/library, #/community, #/profile.
import { $, $$, prefersReducedMotion, html, icon, setHTML } from "./util.js";
import { closeAllDialogs, errorState } from "./ui.js";

// Shown for unknown hashes (#/nonexistent).
const NotFound = {
  mount(root) {
    setHTML(root, html`<div class="empty" role="status">
      <h1 class="empty-title">This page doesn't exist</h1>
      <p class="empty-body">The link may be old or mistyped.</p>
      <ul class="notfound-links">${NAV_ROUTES.map((p) => { const r = ROUTES.find((x) => x.path === p); return html`<li><a class="link" href="${hrefFor(r.path)}">${r.label}</a></li>`; })}</ul>
    </div>`);
  },
};

// Shown when a view's code can't be loaded (server stopped, network dropped).
const loadFailed = (route) => ({
  mount(root) {
    setHTML(root, errorState({ code: "NETWORK", message: `Couldn't load ${route.label}.`, hint: "The server may have stopped. Check that run.sh is still running." }));
    root.querySelector("[data-retry]")?.addEventListener("click", () => { current = null; onHash(); });
  },
});

// News is home. Distill and Profile are reached from search, cards and the account menu.
export const ROUTES = [
  { path: "", label: "News", icon: "news", key: "n", load: () => import("./views/news.js") },
  { path: "search", label: "Search", icon: "search", key: "s", load: () => import("./views/search.js") },
  { path: "library", label: "Library", icon: "library", key: "l", load: () => import("./views/library.js") },
  { path: "community", label: "Community", icon: "community", key: "c", load: () => import("./views/community.js") },
  { path: "distill", label: "Distill", icon: "distill", key: "d", load: () => import("./views/distill.js") },
  { path: "profile", label: "Profile", icon: "profile", key: "p", load: () => import("./views/profile.js") },
];
export const NAV_ROUTES = ["", "search", "library", "community"];
export const TAB_ROUTES = NAV_ROUTES;

export function parseHash(hash = location.hash) {
  const h = hash.replace(/^#\/?/, "");
  const [path, query = ""] = h.split("?");
  return { path: path.replace(/\/$/, ""), params: new URLSearchParams(query) };
}

export function hrefFor(path, params) {
  const p = params instanceof URLSearchParams ? params : new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v != null && v !== ""));
  const s = p.toString();
  return "#/" + path + (s ? "?" + s : "");
}

export function navigate(path, params, { replace = false } = {}) {
  const href = hrefFor(path, params);
  if (replace) { history.replaceState(null, "", href); onHash(); }
  else if (location.hash === href) onHash();
  else location.hash = href;
}

let current = null; // { path, view, instance }
let ctx = null;
let seq = 0;

async function onHash() {
  let { path, params } = parseHash();
  if (path === "news") path = ""; // old links to #/news land on home
  const known = ROUTES.find((r) => r.path === path);
  const route = known || { path: "__404", label: "Not found" };
  const my = ++seq;
  closeAllDialogs();
  document.querySelector(".popover")?.remove();

  // Same route, new params → let the view update in place (no transition).
  if (current && current.path === route.path && current.instance?.update) {
    current.instance.update(params);
    return;
  }
  let view;
  if (!known) view = NotFound;
  else {
    try { view = (await route.load()).default; }
    catch (err) { console.warn("[unprompted] route load failed", err); view = loadFailed(route); }
  }
  if (my !== seq) return;
  const container = $("[data-view]");

  const swap = () => {
    current?.instance?.destroy?.();
    container.innerHTML = "";
    container.classList.remove("is-entering");
    document.title = route.path ? `${route.label} · Unprompted` : "Unprompted · The human layer for AI-built projects";
    // Fresh element per mount so listeners a view attaches die with it.
    const host = document.createElement("div");
    host.className = "view-host";
    container.append(host);
    const instance = view.mount(host, params, ctx) || {};
    current = { path: view === NotFound || !known ? "__none" : route.path, instance };
    markNav(route.path);
  };

  const first = !current;
  if (!first && document.startViewTransition && !prefersReducedMotion()) {
    document.startViewTransition(swap);
  } else {
    swap();
    if (!first && !prefersReducedMotion()) { void container.offsetWidth; container.classList.add("is-entering"); }
  }
  if (!first) {
    window.scrollTo({ top: 0 });
    $("#main").focus({ preventScroll: true });
  }
}

function markNav(path) {
  $$("[data-route]").forEach((a) => {
    if (a.dataset.route === path) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.body.dataset.route = path;

}

export function startRouter(context) {
  ctx = context;
  window.addEventListener("hashchange", onHash);
  onHash();
}
