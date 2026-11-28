// Shared UI primitives: toasts, dialogs, async states (skeleton / empty / error), banners,
// roving focus for radio groups.
import { html, icon, raw, setHTML, $, $$, relTime, fullDate, prefersReducedMotion } from "./util.js";

// ---------------------------------------------------------------- announcer
let announceTimer;
export function announce(msg) {
  const el = $("[data-announcer]");
  if (!el) return;
  clearTimeout(announceTimer);
  el.textContent = "";
  announceTimer = setTimeout(() => { el.textContent = msg; }, 60);
}

// ---------------------------------------------------------------- focus helpers
export function focusEl(el) {
  if (!el || !el.isConnected) return false;
  el.focus({ preventScroll: false });
  return document.activeElement === el;
}

// ---------------------------------------------------------------- toasts
const MAX_TOASTS = 3;
let lastUndo = null; // { run, close }

/** Run the most recent Undo (used by Ctrl/⌘+Z). Returns true if something ran. */
export function runLastUndo() {
  if (!lastUndo) return false;
  const u = lastUndo;
  lastUndo = null;
  u.close();
  u.run();
  return true;
}

/**
 * toast("Saved to Inbox", { action: { label: "Undo", run }, kind, detail, duration, returnFocus })
 * Toasts with an action stay at least 10s and pause while hovered or focused. After the
 * action runs, focus returns to `returnFocus` (default: whatever was focused when the
 * toast appeared) so keyboard users don't land on <body>.
 */
export function toast(message, { action, kind = "success", detail = "", duration = 5000, returnFocus } = {}) {
  const host = $("[data-toasts]");
  const opener = returnFocus || (document.activeElement !== document.body ? document.activeElement : null);
  const el = document.createElement("div");
  el.className = "toast";
  el.dataset.kind = kind;
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  const ic = kind === "error" ? "alert" : kind === "info" ? "pulse" : "check-circle";
  const isUndo = action && /undo/i.test(action.label);
  setHTML(el, html`${icon(ic)}<div class="toast-msg">${message}${detail ? html`<small>${detail}</small>` : ""}</div>
    ${action ? html`<button type="button" class="toast-action">${action.label}${isUndo ? html`<kbd class="toast-kbd" aria-hidden="true">${navigator.platform.includes("Mac") ? "⌘Z" : "Ctrl Z"}</kbd>` : ""}</button>` : ""}
    <button type="button" class="toast-close" aria-label="Dismiss">${icon("x", "i-sm")}</button>`);
  if (action) duration = Math.max(duration, 10000);
  let timer;
  const handle = { close, el };
  function close() {
    clearTimeout(timer);
    if (lastUndo && lastUndo.close === close) lastUndo = null;
    if (!el.isConnected) return;
    const hadFocus = el.contains(document.activeElement);
    el.classList.add("is-leaving");
    setTimeout(() => el.remove(), prefersReducedMotion() ? 0 : 200);
    if (hadFocus && opener) focusEl(opener);
  }
  const arm = () => { clearTimeout(timer); timer = setTimeout(close, duration); };
  el.querySelector(".toast-close").addEventListener("click", close);
  el.querySelector(".toast-action")?.addEventListener("click", () => {
    close();
    action.run();
    requestAnimationFrame(() => { if (!focusEl(opener) && action.fallbackFocus) focusEl(action.fallbackFocus()); });
  });
  el.addEventListener("mouseenter", () => clearTimeout(timer));
  el.addEventListener("mouseleave", arm);
  el.addEventListener("focusin", () => clearTimeout(timer));
  el.addEventListener("focusout", (e) => { if (!el.contains(e.relatedTarget)) arm(); });
  host.append(el);
  while (host.children.length > MAX_TOASTS) host.firstElementChild.remove();
  if (isUndo) lastUndo = { run: action.run, close };
  arm();
  return handle;
}
export const errorToast = (err, fallback = "That didn't work.") =>
  toast(err?.message || fallback, { kind: "error", detail: err?.hint || "", duration: 7000 });

// ---------------------------------------------------------------- dialogs
const FOCUSABLE = 'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
const openDialogs = new Set();

/** Close every open dialog (on route change). Focus is left to the router. */
export function closeAllDialogs() { [...openDialogs].forEach((d) => d.close({ restore: false })); openMenuEl?.close(false); }

/** Open a <dialog> modally with a focus trap; restores focus to the opener on close. */
export function openDialog(dlg, { initialFocus, onClose } = {}) {
  const opener = document.activeElement;
  if (!dlg.isConnected) document.body.append(dlg);
  dlg.showModal();
  const trap = (e) => {
    if (e.key !== "Tab") return;
    const items = [...dlg.querySelectorAll(FOCUSABLE)].filter((n) => n.getClientRects().length);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !dlg.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !dlg.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
  };
  const onCancel = (e) => { e.preventDefault(); close(); };
  const onBackdrop = (e) => { if (e.target === dlg) close(); };
  dlg.addEventListener("keydown", trap);
  dlg.addEventListener("cancel", onCancel);
  dlg.addEventListener("mousedown", onBackdrop);
  let closed = false;
  const hashAtOpen = location.hash;
  const inst = { close, el: dlg };
  openDialogs.add(inst);
  function close({ restore = true } = {}) {
    if (closed) return;
    closed = true;
    openDialogs.delete(inst);
    dlg.removeEventListener("keydown", trap);
    dlg.removeEventListener("cancel", onCancel);
    dlg.removeEventListener("mousedown", onBackdrop);
    const finish = () => {
      dlg.classList.remove("is-closing");
      // Native <dialog>.close() moves focus back to whatever had it at showModal().
      // If something else (the router) has focused an element since, keep it there.
      const movedTo = document.activeElement;
      if (dlg.open) dlg.close();
      if (movedTo && movedTo !== document.body && !dlg.contains(movedTo) && movedTo.isConnected) movedTo.focus({ preventScroll: true });
      dlg.remove();
      onClose?.();
      // Only restore when it makes sense: the opener still exists, isn't <body>, and
      // nothing else (e.g. the router after a palette command) has moved focus on.
      const lost = !document.activeElement || document.activeElement === document.body || dlg.contains(document.activeElement);
      if (restore && location.hash === hashAtOpen && opener && opener !== document.body && opener.isConnected && lost) opener.focus();
    };
    if (prefersReducedMotion() || !restore) finish();
    else { dlg.classList.add("is-closing"); setTimeout(finish, 130); }
  }
  requestAnimationFrame(() => (initialFocus ? dlg.querySelector(initialFocus) : dlg.querySelector(FOCUSABLE))?.focus());
  return inst;
}

export function makeDialog(className, content, label) {
  const dlg = document.createElement("dialog");
  dlg.className = className;
  if (label) dlg.setAttribute("aria-labelledby", label);
  setHTML(dlg, content);
  return dlg;
}

// ---------------------------------------------------------------- menus
let openMenuEl = null;
/**
 * A small popup menu anchored to a button. items: { label, icon?, run, checked?, kbd? } |
 * { sep: true } | { heading } | { note } | { html }. Arrow keys move, Esc closes and
 * returns focus to the anchor, Tab or a click outside closes.
 */
export function openMenu(anchor, items, { label = "Menu", id, head } = {}) {
  if (openMenuEl) { const same = openMenuEl.anchor === anchor; openMenuEl.close(); if (same) return; }
  const el = document.createElement("div");
  el.className = "menu";
  el.setAttribute("role", "menu");
  el.setAttribute("aria-label", label);
  if (id) el.id = id;
  setHTML(el, html`${head || ""}${items.map((it, i) => it.sep ? html`<div class="menu-sep" role="separator"></div>`
    : it.heading ? html`<p class="menu-label" role="presentation">${it.heading}</p>`
    : it.note ? html`<p class="menu-note" role="presentation">${it.note}</p>`
    : html`<button type="button" class="menu-item" role="${it.checked != null ? "menuitemradio" : "menuitem"}" ${it.checked != null ? html`aria-checked="${it.checked ? "true" : "false"}"` : ""} data-mi="${i}" tabindex="-1">
        ${it.icon ? icon(it.icon, "i-sm") : ""}<span>${it.label}</span>${it.kbd ? html`<kbd>${it.kbd}</kbd>` : ""}</button>`)}`);
  // Live inside the banner landmark so it isn't orphaned content (position is fixed anyway).
  (document.querySelector(".bar") || document.body).append(el);
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth;
  el.style.top = `${Math.min(r.bottom + 6, window.innerHeight - el.offsetHeight - 8)}px`;
  el.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
  anchor.setAttribute("aria-expanded", "true");
  const btns = () => [...el.querySelectorAll(".menu-item")];
  btns()[0]?.focus();
  function close(restore = true) {
    if (!el.isConnected) return;
    el.remove();
    anchor.setAttribute("aria-expanded", "false");
    document.removeEventListener("mousedown", outside, true);
    openMenuEl = null;
    if (restore && anchor.isConnected) anchor.focus();
  }
  const outside = (e) => { if (!el.contains(e.target) && !anchor.contains(e.target)) close(false); };
  document.addEventListener("mousedown", outside, true);
  el.addEventListener("keydown", (e) => {
    const list = btns();
    const i = list.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); list[(i + 1) % list.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
    else if (e.key === "Home") { e.preventDefault(); list[0].focus(); }
    else if (e.key === "End") { e.preventDefault(); list[list.length - 1].focus(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") { close(false); }
  });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mi]");
    if (!b) return;
    const it = items[Number(b.dataset.mi)];
    close();
    it.run?.();
  });
  openMenuEl = { close, anchor };
  return openMenuEl;
}
export const closeMenu = () => openMenuEl?.close(false);

// ---------------------------------------------------------------- radio groups
// Every [role=radiogroup] gets roving tabindex (one tab stop) and arrow-key movement.
function syncRoving(root = document) {
  $$('[role="radiogroup"]', root).forEach((g) => {
    const radios = $$('[role="radio"]', g);
    const checked = radios.find((r) => r.getAttribute("aria-checked") === "true") || radios[0];
    radios.forEach((r) => r.setAttribute("tabindex", r === checked ? "0" : "-1"));
  });
}
export function initRadioGroups() {
  let queued = false;
  const mo = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; syncRoving(); });
  });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-checked"] });
  syncRoving();
  document.addEventListener("keydown", (e) => {
    const r = e.target.closest?.('[role="radio"]');
    if (!r || !["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const g = r.closest('[role="radiogroup"]');
    if (!g) return;
    const radios = $$('[role="radio"]', g).filter((x) => !x.disabled);
    let i = radios.indexOf(r);
    if (e.key === "Home") i = 0;
    else if (e.key === "End") i = radios.length - 1;
    else i = (i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1) + radios.length) % radios.length;
    e.preventDefault();
    const next = radios[i];
    next.click();
    // The click may re-render the group; re-find the radio by its data and focus it.
    requestAnimationFrame(() => {
      if (next.isConnected) { next.focus(); return; }
      const key = [...next.attributes].find((a) => a.name.startsWith("data-") && a.name !== "data-fk");
      const again = key && document.querySelector(`[role="radio"][${key.name}="${CSS.escape(key.value)}"]`);
      again?.focus();
    });
  });
}

// ---------------------------------------------------------------- async states
export function skeletonRows(n = 5, { thumb = true } = {}) {
  return html`<div class="feed" aria-hidden="true">${Array.from({ length: n }, (_, i) => html`
    <div class="sk-card${thumb ? " sk-card--thumb" : ""}">
      <div class="sk-lines">
        <div class="sk sk-line" style="width:${22 + (i * 7) % 14}%"></div>
        <div class="sk sk-title" style="width:${62 + (i * 13) % 30}%"></div>
        <div class="sk sk-line" style="width:${84 + (i * 7) % 14}%"></div>
        <div class="sk sk-line" style="width:${40 + (i * 11) % 18}%"></div>
      </div>
      ${thumb ? html`<div class="sk sk-thumb"></div>` : ""}
    </div>`)}</div>`;
}

/** A small drawing made of soft shapes: stacked cards, or a card with a mark for errors. */
function glyph(kind = "empty") {
  return raw(`<svg class="glyph glyph--${kind}" viewBox="0 0 96 72" aria-hidden="true">
    <rect x="18" y="14" width="60" height="44" rx="9" class="g-back"/>
    <rect x="10" y="20" width="60" height="44" rx="9" class="g-front"/>
    <rect x="19" y="31" width="30" height="5" rx="2.5" class="g-line"/>
    <rect x="19" y="41" width="40" height="5" rx="2.5" class="g-line g-line--soft"/>
    ${kind === "error"
      ? `<circle cx="72" cy="18" r="11" class="g-dot"/><rect x="71" y="12" width="2" height="8" rx="1" class="g-ink"/><circle cx="72" cy="23.5" r="1.3" class="g-ink"/>`
      : `<circle cx="72" cy="18" r="11" class="g-dot"/><path d="M67 18.5l3.2 3.2 6-6.4" class="g-stroke"/>`}
  </svg>`);
}

/** Empty: a small drawing, a title, one line, at most two plain actions. */
export function emptyState({ title, body, actions = "" }) {
  return html`<div class="empty" role="status">
    ${glyph("empty")}
    <h2 class="empty-title">${title}</h2>
    ${body ? html`<p class="empty-body">${body}</p>` : ""}
    ${actions ? html`<div class="empty-actions">${actions}</div>` : ""}
  </div>`;
}

/** Error: the server's message and hint, calmly, with Retry. */
export function errorState(err, { retryLabel = "Try again" } = {}) {
  const code = err?.code && err.code !== "INTERNAL" ? err.code : err?.status ? `HTTP ${err.status}` : "";
  return html`<div class="empty empty--error" role="alert">
    ${glyph("error")}
    <h2 class="empty-title">${err?.message || "That didn't load."}</h2>
    <p class="empty-body">${err?.hint || "Check your connection and try again."}</p>
    <div class="empty-actions"><button type="button" class="btn btn--sm" data-retry>${icon("refresh", "i-sm")}${retryLabel}</button></div>
    ${code ? html`<p class="notice-code">Error code ${code}</p>` : ""}
  </div>`;
}

/** Offline: the bundled edition is showing. One line. */
export function offlineBanner(fetchedAt) {
  return html`<p class="notice" role="status">
    <span>Live sources aren't responding, so these are saved stories${fetchedAt ? html` from <time datetime="${fetchedAt}" title="${fullDate(fetchedAt)}">${relTime(fetchedAt)}</time>` : ""}.</span>
    <button type="button" class="textbtn" data-retry>Retry</button>
  </p>`;
}

export function warningsList(warnings = []) {
  if (!warnings?.length) return "";
  return html`<p class="warnings">${warnings.join(". ")}.</p>`;
}

/**
 * Run an async load into a container with skeleton → content | empty | error.
 * Ignores stale responses when called again before the previous finishes.
 */
export function loader(container, { skeleton, fetch, render, isEmpty, empty, onError, announceEmpty }) {
  let token = 0;
  async function run(...args) {
    const my = ++token;
    container.setAttribute("aria-busy", "true");
    if (skeleton) setHTML(container, skeleton);
    try {
      const data = await fetch(...args);
      if (my !== token) return;
      container.removeAttribute("aria-busy");
      if (isEmpty && isEmpty(data)) {
        setHTML(container, empty(data));
        if (announceEmpty) announce(typeof announceEmpty === "function" ? announceEmpty(data) : announceEmpty);
      } else render(data);
      return data;
    } catch (err) {
      if (my !== token) return;
      container.removeAttribute("aria-busy");
      console.warn("[unprompted]", err);
      if (onError) onError(err);
      else setHTML(container, errorState(err));
      container.querySelector("[data-retry]")?.addEventListener("click", () => run(...args));
    }
  }
  return run;
}

export { raw };
