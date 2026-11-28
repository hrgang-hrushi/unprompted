// Command palette (⌘K / Ctrl+K): navigate, search, distill a URL, theme, recent searches.
import { html, icon, setHTML, isHttpUrl, isMac } from "./util.js";
import { makeDialog, openDialog, toast } from "./ui.js";
import { ROUTES, navigate } from "./router.js";
import { recent } from "./store.js";
import { setTheme, THEME_LABELS } from "./theme.js";
import { getMode, getMockControls } from "./api.js";

let openInstance = null;

function baseCommands() {
  const go = ROUTES.map((r) => ({
    id: "go-" + (r.path || "today"), group: "Go to", label: r.label, icon: r.icon,
    hint: html`<kbd>G</kbd><kbd>${r.key.toUpperCase()}</kbd>`, run: () => navigate(r.path), keywords: "go open page " + r.label,
  }));
  const actions = [
    { id: "compose", group: "Actions", label: "Share with the community", icon: "plus", keywords: "post new compose write share",
      run: async () => { navigate("community"); const m = await import("./views/community.js"); setTimeout(() => m.openCompose(), 60); } },
    { id: "distill", group: "Actions", label: "Read a clean version of a page", icon: "distill", keywords: "url read clean article", run: () => navigate("distill") },
    ...["system", "light", "dark"].map((t) => ({
      id: "theme-" + t, group: "Actions", label: `Theme: ${THEME_LABELS[t]}`, icon: t === "system" ? "monitor" : t === "light" ? "sun" : "moon",
      keywords: "theme appearance color mode dark light", run: () => { setTheme(t); toast(`Theme set to ${THEME_LABELS[t].toLowerCase()}`, { kind: "info", duration: 2200 }); },
    })),
    { id: "keys", group: "Actions", label: "Keyboard shortcuts", icon: "keyboard", hint: html`<kbd>?</kbd>`, keywords: "help keys hotkeys",
      run: async () => (await import("./shortcuts.js")).openShortcutHelp() },
  ];
  const demo = getMode() === "mock" ? [
    { id: "demo-none", group: "Demo data", label: "Demo: use normal sample data", icon: "check-circle", keywords: "mock demo normal", run: () => setFail("none") },
    { id: "demo-offline", group: "Demo data", label: "Demo: simulate sources being offline", icon: "offline", keywords: "mock demo offline outage", run: () => setFail("offline") },
    { id: "demo-errors", group: "Demo data", label: "Demo: simulate server errors", icon: "alert", keywords: "mock demo error fail 500", run: () => setFail("errors") },
    { id: "demo-reset", group: "Demo data", label: "Demo: reset library and posts", icon: "refresh", keywords: "mock demo reset clear",
      run: async () => { (await getMockControls()).resetMockState(); location.reload(); } },
  ] : [];
  return [...go, ...actions, ...demo];
}

async function setFail(mode) {
  (await getMockControls()).failMode.set(mode);
  toast(mode === "none" ? "Back to normal sample data" : mode === "offline" ? "Simulating offline sources" : "Simulating server errors", {
    kind: "info", detail: "Reloading this view.", duration: 2500,
  });
  setTimeout(() => location.reload(), 350);
}

/** Simple fuzzy score: label prefix > word start > substring > keyword > subsequence. */
function score(cmd, q) {
  if (!q) return 1;
  const label = cmd.label.toLowerCase();
  const query = q.toLowerCase().trim();
  const words = label.split(/[^a-z0-9]+/);
  if (label.startsWith(query)) return 100;
  if (words.some((w) => w.startsWith(query))) return 85;
  if (label.includes(query)) return 70;
  const toks = query.split(/\s+/).filter(Boolean);
  const hay = label + " " + (cmd.keywords || "").toLowerCase();
  if (toks.every((t) => hay.includes(t))) return 50;
  let i = 0;
  for (const ch of label) if (ch === query[i]) i++;
  return i === query.length ? 20 : 0;
}

export function openPalette(initial = "") {
  if (openInstance) return;
  const dlg = makeDialog("dialog palette", html`
    <div class="palette-input">
      ${icon("search")}
      <input type="text" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
        aria-label="Search, paste a link, or jump to a page" placeholder="Search, paste a link, or jump to a page" autocomplete="off" spellcheck="false">
      <kbd>Esc</kbd>
    </div>
    <div class="palette-list" id="palette-list" role="listbox" aria-label="Commands" tabindex="-1"></div>
    <div class="palette-foot" aria-hidden="true">
      <span><kbd>↑</kbd><kbd>↓</kbd> to move</span><span><kbd>↵</kbd> to run</span><span><kbd>${isMac ? "⌘" : "Ctrl"}</kbd><kbd>K</kbd> to close</span>
    </div>`);
  dlg.setAttribute("aria-label", "Command palette");
  const input = dlg.querySelector("input");
  const list = dlg.querySelector(".palette-list");
  const commands = baseCommands();
  let items = [];
  let active = 0;

  function build() {
    const q = input.value.trim();
    const dynamic = [];
    if (q && isHttpUrl(q)) dynamic.push({ id: "dyn-distill", group: "Suggested", label: `Distill ${q}`, icon: "distill", run: () => navigate("distill", { url: q }) });
    if (q && !isHttpUrl(q)) dynamic.push({ id: "dyn-search", group: "Suggested", label: `Search for “${q}”`, icon: "search", run: () => navigate("search", { q }) });
    const rec = recent.list().filter((r) => !q || r.toLowerCase().includes(q.toLowerCase())).slice(0, q ? 3 : 5)
      .map((r, i) => ({ id: "rec-" + i, group: "Recent searches", label: r, icon: "clock", run: () => navigate("search", { q: r }) }));
    const hits = q ? commands.map((c) => [c, score(c, q)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([c]) => c) : [];
    const strong = hits.length && score(hits[0], q) >= 70;
    items = strong ? [...hits, ...dynamic, ...rec] : [...dynamic, ...hits, ...rec, ...(q ? [] : commands)];
    active = Math.min(active, Math.max(0, items.length - 1));
    render();
  }

  function render() {
    if (!items.length) {
      setHTML(list, html`<p class="palette-empty">No commands match. Press Enter to search for it instead.</p>`);
      input.removeAttribute("aria-activedescendant");
      return;
    }
    let lastGroup = "";
    setHTML(list, items.map((c, i) => {
      const head = c.group !== lastGroup ? html`<div class="palette-group" role="presentation">${c.group}</div>` : "";
      lastGroup = c.group;
      return html`${head}<button type="button" class="palette-item" role="option" id="pi-${c.id}" data-i="${i}" aria-selected="${i === active ? "true" : "false"}" tabindex="-1">
        ${icon(c.icon)}<span class="pi-label">${c.label}</span>${c.hint ? html`<span class="pi-hint">${c.hint}</span>` : ""}${icon("enter", "i-sm pi-enter")}</button>`;
    }));
    input.setAttribute("aria-activedescendant", "pi-" + items[active].id);
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }

  function run(i) {
    const c = items[i];
    const q = input.value.trim();
    instance.close({ restore: false });
    if (c) c.run();
    else if (q) navigate("search", { q });
  }

  input.addEventListener("input", () => { active = 0; build(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); active = (active + 1) % Math.max(1, items.length); render(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = (active - 1 + items.length) % Math.max(1, items.length); render(); }
    else if (e.key === "Home" && e.ctrlKey) { active = 0; render(); }
    else if (e.key === "Enter") { e.preventDefault(); run(active); }
  });
  list.addEventListener("mousemove", (e) => {
    const b = e.target.closest("[data-i]");
    if (b && Number(b.dataset.i) !== active) { active = Number(b.dataset.i); render(); }
  });
  list.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) run(Number(b.dataset.i)); });

  const instance = openDialog(dlg, { initialFocus: "input", onClose: () => { openInstance = null; } });
  openInstance = instance;
  input.value = initial;
  build();
}

export function togglePalette() {
  if (openInstance) openInstance.close();
  else openPalette();
}
