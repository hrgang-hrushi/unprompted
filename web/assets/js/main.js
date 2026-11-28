// App bootstrap: a quiet shell (wordmark, four text tabs, search, account menu),
// API mode, global listeners, router.
import { html, icon, setHTML, $, $$, isMac, prefersReducedMotion } from "./util.js";
import { api, init as initApi, getMode, getMockControls, onActivity } from "./api.js";
import { ROUTES, NAV_ROUTES, TAB_ROUTES, startRouter, navigate, hrefFor } from "./router.js";
import { state, on, loadLibraryIndex, loadMe } from "./store.js";
import { getTheme, setTheme, THEME_LABELS } from "./theme.js";
import { initShortcuts, openShortcutHelp } from "./shortcuts.js";
import { togglePalette } from "./palette.js";
import { initRadioGroups, openMenu } from "./ui.js";

function buildNav() {
  const r = (p) => ROUTES.find((x) => x.path === p);
  setHTML($("[data-nav]"), NAV_ROUTES.map((p) => html`<li><a href="${hrefFor(p)}" data-route="${p}">${r(p).label}</a></li>`));
  setHTML($("[data-tabs]"), TAB_ROUTES.map((p) => html`<li><a class="tab-link" href="${hrefFor(p)}" data-route="${p}">${icon(r(p).icon)}<span>${r(p).label}</span></a></li>`));
}

function updateAvatar(me) {
  const a = $("[data-avatar]");
  if (a && me) { a.textContent = me.initials; a.setAttribute("aria-label", `Account menu for ${me.name}`); }
}

async function accountMenu(anchor) {
  const me = state.me;
  const theme = getTheme();
  const mock = getMode() === "mock";
  const fail = mock ? (await getMockControls()).failMode.get() : "none";
  const items = [
    { label: "Profile", icon: "profile", run: () => navigate("profile") },
    { label: "Keyboard shortcuts", icon: "keyboard", kbd: "?", run: () => openShortcutHelp() },
    { label: "Search and commands", icon: "search", kbd: isMac ? "⌘K" : "Ctrl K", run: () => togglePalette() },
    { sep: true },
    { heading: "Theme" },
    ...["system", "light", "dark"].map((t) => ({ label: THEME_LABELS[t], checked: theme === t, run: () => setTheme(t) })),
  ];
  if (mock) {
    const setFail = async (v) => { (await getMockControls()).failMode.set(v); location.reload(); };
    items.push({ sep: true }, { heading: "Sample data" },
      { note: "The Unprompted server isn't connected. Start it with ./run.sh to see live sources." },
      { label: "Normal", checked: fail === "none", run: () => setFail("none") },
      { label: "Simulate offline sources", checked: fail === "offline", run: () => setFail("offline") },
      { label: "Simulate server errors", checked: fail === "errors", run: () => setFail("errors") });
  }
  openMenu(anchor, items, {
    label: "Account", id: "account-menu",
    head: me ? html`<div class="menu-head" role="presentation"><b>${me.name}</b><span>@${me.handle}</span></div>` : "",
  });
}

function bindChrome() {
  // Covers and favicons that fail to load are removed; the generated tile or monogram
  // underneath stays, so there is never a broken-image icon or a layout shift.
  document.addEventListener("error", (e) => {
    const t = e.target;
    if (t && t.tagName === "IMG" && (t.hasAttribute("data-cover") || t.hasAttribute("data-fav"))) t.remove();
  }, true);

  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-action]");
    if (a) {
      if (a.dataset.action === "palette") togglePalette();
      if (a.dataset.action === "shortcuts") openShortcutHelp();
      return;
    }
    const h = e.target.closest("[data-href]");
    if (h) location.hash = h.dataset.href;
  });
  $("[data-avatar]").addEventListener("click", (e) => accountMenu(e.currentTarget));
  const strip = $("[data-offline-strip]");
  window.addEventListener("online", () => { strip.hidden = true; });
  window.addEventListener("offline", () => { strip.textContent = "You're offline. Saved items still open; searches will wait until you're back."; strip.hidden = false; });
}

/** A single quiet line, only when something is actually off: sample data or no server. */
function statusNote(text) {
  const strip = $("[data-offline-strip]");
  strip.textContent = text;
  strip.hidden = !text;
}

async function boot() {
  buildNav();
  bindChrome();
  initShortcuts();
  initRadioGroups();
  if (prefersReducedMotion()) document.documentElement.classList.add("reduced-motion");

  const health = await initApi();
  state.health = health;
  if (getMode() === "mock") statusNote("Showing sample data. The Unprompted server isn't connected.");

  // If the real server stops answering mid-session, say so once, quietly.
  onActivity(({ error }) => {
    if (getMode() === "mock") return;
    if (error?.code === "NETWORK") statusNote("Can't reach the Unprompted server. Check that run.sh is still running.");
    else if (!error) statusNote("");
  });

  on("me", updateAvatar);
  startRouter({ api });
  loadLibraryIndex();
  loadMe();
}

boot();
