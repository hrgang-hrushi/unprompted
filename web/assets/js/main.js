// App bootstrap: shell chrome, API mode, global listeners, router.
import { html, icon, setHTML, $, $$, isMac, prefersReducedMotion } from "./util.js";
import { api, init as initApi, getMode, getMockControls, onActivity } from "./api.js";
import { ROUTES, TAB_ROUTES, startRouter, navigate, hrefFor } from "./router.js";
import { state, on, loadLibraryIndex, loadMe, recent } from "./store.js";
import { cycleTheme, syncThemeUI, THEME_LABELS } from "./theme.js";
import { initShortcuts, openShortcutHelp } from "./shortcuts.js";
import { togglePalette } from "./palette.js";
import { announce, initRadioGroups } from "./ui.js";

function buildNav() {
  setHTML($("[data-nav]"), ROUTES.filter((r) => r.path !== "profile").map((r) => html`
    <li><a class="nav-link" href="${hrefFor(r.path)}" data-route="${r.path}">
      ${icon(r.icon)}<span class="nav-label">${r.label}</span>
      ${r.path === "library" ? html`<span class="nav-count" data-lib-count></span>` : ""}
      <span class="nav-key" aria-hidden="true">g ${r.key}</span>
    </a></li>`).concat(html`
    <li><a class="nav-link" href="#/profile" data-route="profile">${icon("profile")}<span class="nav-label">Profile</span><span class="nav-key" aria-hidden="true">g p</span></a></li>`));
  setHTML($("[data-tabs]"), TAB_ROUTES.map((p) => {
    const r = ROUTES.find((x) => x.path === p);
    return html`<li><a class="tab-link" href="${hrefFor(r.path)}" data-route="${r.path}">${icon(r.icon)}<span>${r.short || r.label}</span></a></li>`;
  }));
  $$("[data-mod-key]").forEach((k) => { k.textContent = isMac ? "⌘K" : "Ctrl K"; });
}

// Sources panel. It must never contradict what a page just showed: warnings and
// SOURCE_UNAVAILABLE errors mark the named sources down; an unreachable server says so.
const SOURCE_NAMES = ["Hacker News", "DEV Community", "GitHub", "Stack Overflow", "Official Docs"];
let downOverride = new Set();
let serverOffline = false;
let lastProblem = "";

function renderSources(health) {
  const el = $("[data-sources]");
  if (!el) return;
  const label = { up: "Up", down: "Down", unknown: "Not checked" };
  if (serverOffline || !health?.sources?.length) {
    el.hidden = false;
    setHTML(el, html`<p class="sources-title"><span>Sources</span></p>
      <p class="sources-offline"><span class="status-dot" data-status="down" aria-hidden="true"></span>Server offline</p>`);
    return;
  }
  el.hidden = false;
  setHTML(el, html`
    <p class="sources-title"><span>Sources</span>${getMode() === "mock" ? html`<span>sample data</span>` : html`<span>v${health.version}</span>`}</p>
    <ul>${health.sources.map((s) => {
      const st = downOverride.has(s.name) ? "down" : s.status;
      return html`<li><span class="status-dot" data-status="${st}" aria-hidden="true"></span>${s.name}<span class="src-status">${label[st] || st}</span></li>`;
    })}</ul>${lastProblem ? html`<p class="sources-note">${icon("alert", "i-xs")}${lastProblem}</p>` : ""}`);
}

function namesIn(text) { return SOURCE_NAMES.filter((n) => String(text).toLowerCase().includes(n.toLowerCase())); }

let healthTimer;
function onSourceActivity({ path, data, error }) {
  downOverride = new Set();
  lastProblem = error && error.status >= 500 && error.code === "INTERNAL" ? "Last request failed on the server" : "";
  if (data?.warnings) data.warnings.forEach((w) => namesIn(w).forEach((n) => downOverride.add(n)));
  if (error) {
    if (error.code === "NETWORK") serverOffline = true;
    namesIn(error.message).forEach((n) => downOverride.add(n));
    if (error.code === "SOURCE_UNAVAILABLE" && path.startsWith("/api/news") && !downOverride.size) { downOverride.add("Hacker News"); downOverride.add("DEV Community"); }
  }
  clearTimeout(healthTimer);
  healthTimer = setTimeout(async () => {
    try { const h = await api.health(); serverOffline = false; state.health = h; renderSources(h); }
    catch { serverOffline = true; renderSources(null); }
  }, 150);
}

function updateLibCount() {
  const n = [...state.saved.values()].length;
  $$("[data-lib-count]").forEach((el) => { el.textContent = n ? String(n) : ""; });
}

function updateAvatar(me) {
  const a = $("[data-avatar]");
  if (a && me) { a.textContent = me.initials; a.setAttribute("aria-label", `Your profile, ${me.name}`); }
}

async function demoPopover(anchor) {
  const existing = $(".popover");
  if (existing) { existing.remove(); return; }
  const ctl = await getMockControls();
  const cur = ctl.failMode.get();
  const pop = document.createElement("div");
  pop.className = "popover";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "About demo data");
  setHTML(pop, html`
    <h2>You're looking at sample data</h2>
    <p>Search, news, your library and posts are running on built-in examples, so everything works without the Java server. Start it with <span class="mono">./run.sh</span> to see live sources.</p>
    <p style="margin-top:12px;font-weight:600;color:var(--ink)">Try a failure state</p>
    <div class="seg seg--sm" role="radiogroup" aria-label="Simulate">
      ${[["none", "Normal"], ["offline", "Offline"], ["errors", "Errors"]].map(([v, l]) => html`<button type="button" role="radio" aria-checked="${cur === v ? "true" : "false"}" data-fail="${v}">${l}</button>`)}
    </div>`);
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = `${r.bottom + 8}px`;
  pop.style.left = `${Math.max(12, Math.min(window.innerWidth - pop.offsetWidth - 12, r.right - pop.offsetWidth))}px`;
  pop.querySelector(`[data-fail="${cur}"]`)?.focus();
  const close = (e) => {
    if (e.type === "keydown" && e.key !== "Escape") return;
    if (e.type === "mousedown" && (pop.contains(e.target) || anchor.contains(e.target))) return;
    pop.remove();
    document.removeEventListener("mousedown", close);
    document.removeEventListener("keydown", close);
    if (e.type === "keydown") anchor.focus();
  };
  document.addEventListener("mousedown", close);
  document.addEventListener("keydown", close);
  pop.addEventListener("click", (e) => {
    const b = e.target.closest("[data-fail]");
    if (!b) return;
    ctl.failMode.set(b.dataset.fail);
    location.reload();
  });
}

function bindChrome() {
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-action]");
    if (a) {
      const act = a.dataset.action;
      if (act === "palette") togglePalette();
      if (act === "shortcuts") openShortcutHelp();
      if (act === "theme") {
        // No pop-up: the page itself changes. Screen readers still hear it.
        const t = cycleTheme();
        announce(`Theme: ${THEME_LABELS[t]}`);
      }
      return;
    }
    const h = e.target.closest("[data-href]");
    if (h) location.hash = h.dataset.href;
  });
  $("[data-topsearch]").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = e.currentTarget.q;
    const q = input.value.trim();
    if (!q) { input.focus(); return; }
    recent.add(q);
    navigate("search", { q });
    input.value = "";
    input.blur();
  });
  $("[data-demo-pill]").addEventListener("click", (e) => demoPopover(e.currentTarget));
  window.addEventListener("online", () => { $("[data-offline-strip]").hidden = true; });
  window.addEventListener("offline", () => {
    const s = $("[data-offline-strip]");
    setHTML(s, html`${icon("offline")}<span>Your device is offline. Saved items still open; new searches will wait until you're back.</span>`);
    s.hidden = false;
  });
}

async function boot() {
  buildNav();
  syncThemeUI();
  bindChrome();
  initShortcuts();
  initRadioGroups();
  if (prefersReducedMotion()) document.documentElement.classList.add("reduced-motion");

  const health = await initApi();
  state.health = health;
  serverOffline = !health;
  if (getMode() === "mock") {
    $("[data-demo-pill]").hidden = false;
    const fm = (await getMockControls()).failMode.get();
    if (fm !== "none") $("[data-demo-label]").textContent = fm === "offline" ? "Demo: offline" : "Demo: errors";
  }
  renderSources(health);

  on("saved", updateLibCount);
  on("library", updateLibCount);
  on("me", updateAvatar);

  onActivity(onSourceActivity);

  startRouter({ api });
  loadLibraryIndex();
  loadMe();
}

boot();
