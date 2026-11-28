// Global keyboard shortcuts and the "?" help sheet.
import { html, icon, isMac, $, storage } from "./util.js";
import { makeDialog, openDialog, runLastUndo } from "./ui.js";
import { ROUTES, navigate } from "./router.js";
import { togglePalette } from "./palette.js";

let helpOpen = null;

/** WCAG 2.1.4: single-character shortcuts can be turned off in Profile. */
export const singleKeys = {
  get: () => storage.get("singleKeyShortcuts", true) !== false,
  set: (v) => storage.set("singleKeyShortcuts", !!v),
};
let gPending = false;
let gTimer = null;

const typingIn = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export function openShortcutHelp() {
  if (helpOpen) return;
  const mod = isMac ? "⌘" : "Ctrl";
  const row = (label, keys) => html`<div class="key-row"><span>${label}</span><span>${keys}</span></div>`;
  const dlg = makeDialog("dialog", html`
    <div class="dialog-head">
      <div><h2 class="dialog-title" id="keys-title">Keyboard shortcuts</h2><p class="dialog-sub">${singleKeys.get() ? "Everything here works from any page." : "Single-key shortcuts are off. Turn them on in Profile."}</p></div>
      <button type="button" class="btn btn--ghost btn--icon" data-close aria-label="Close">${icon("x")}</button>
    </div>
    <div class="dialog-body">
      <div class="keys">
        <h3>General</h3>
        ${row("Command palette", html`<kbd>${mod}</kbd><kbd>K</kbd>`)}
        ${row("Focus search", html`<kbd>/</kbd>`)}
        ${row("Show this sheet", html`<kbd>?</kbd>`)}
        ${row("Close any overlay", html`<kbd>Esc</kbd>`)}
        ${row("Undo the last action", html`<kbd>${mod}</kbd><kbd>Z</kbd>`)}
        <h3>Go to</h3>
        ${ROUTES.map((r) => row(r.label, html`<kbd>G</kbd> then <kbd>${r.key.toUpperCase()}</kbd>`))}
      </div>
    </div>`, "keys-title");
  dlg.style.width = "min(620px, calc(100vw - 32px))";
  const inst = openDialog(dlg, { onClose: () => { helpOpen = null; } });
  dlg.querySelector("[data-close]").addEventListener("click", inst.close);
  helpOpen = inst;
}

function focusSearch() {
  const page = $("[data-page-search]");
  const top = $("#topsearch-input");
  const target = page && page.offsetParent !== null ? page : top && top.offsetParent !== null ? top : null;
  if (target) { target.focus(); target.select?.(); }
  else navigate("search");
}

export function initShortcuts() {
  document.addEventListener("keydown", (e) => {
    // ⌘K / Ctrl+K works everywhere, even while typing.
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      togglePalette();
      return;
    }
    // ⌘Z / Ctrl+Z undoes the last action that offered Undo (outside text fields).
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z" && !typingIn(e.target)) {
      if (runLastUndo()) e.preventDefault();
      return;
    }
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector("dialog[open]")) return;
    if (typingIn(e.target)) {
      if (e.key === "Escape") e.target.blur();
      return;
    }
    if (!singleKeys.get()) return;
    if (gPending) {
      gPending = false;
      clearTimeout(gTimer);
      const r = ROUTES.find((x) => x.key === e.key.toLowerCase());
      if (r) { e.preventDefault(); navigate(r.path); }
      return;
    }
    if (e.key === "/") { e.preventDefault(); focusSearch(); }
    else if (e.key === "?") { e.preventDefault(); openShortcutHelp(); }
    else if (e.key.toLowerCase() === "g") { gPending = true; gTimer = setTimeout(() => { gPending = false; }, 1200); }
  });
}
