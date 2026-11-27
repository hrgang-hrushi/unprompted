// Shared UI primitives: toasts, dialogs, async states (skeleton / empty / error), banners.
import { html, icon, raw, setHTML, $, relTime, fullDate, prefersReducedMotion } from "./util.js";

// ---------------------------------------------------------------- announcer
export function announce(msg) {
  const el = $("[data-announcer]");
  if (!el) return;
  el.textContent = "";
  setTimeout(() => { el.textContent = msg; }, 30);
}

// ---------------------------------------------------------------- toasts
const MAX_TOASTS = 3;
/**
 * toast("Saved to Inbox", { action: { label: "Undo", run }, kind: "success"|"error"|"info", detail, duration })
 */
export function toast(message, { action, kind = "success", detail = "", duration = 5000 } = {}) {
  const host = $("[data-toasts]");
  const el = document.createElement("div");
  el.className = "toast";
  el.dataset.kind = kind;
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  const ic = kind === "error" ? "alert" : kind === "info" ? "pulse" : "check-circle";
  setHTML(el, html`${icon(ic)}<div class="toast-msg">${message}${detail ? html`<small>${detail}</small>` : ""}</div>
    ${action ? html`<button type="button" class="toast-action">${action.label}</button>` : ""}
    <button type="button" class="toast-close" aria-label="Dismiss">${icon("x", "i-sm")}</button>`);
  let timer;
  const close = () => {
    clearTimeout(timer);
    if (!el.isConnected) return;
    el.classList.add("is-leaving");
    setTimeout(() => el.remove(), prefersReducedMotion() ? 0 : 200);
  };
  const arm = () => { clearTimeout(timer); timer = setTimeout(close, duration); };
  el.querySelector(".toast-close").addEventListener("click", close);
  el.querySelector(".toast-action")?.addEventListener("click", () => { close(); action.run(); });
  el.addEventListener("mouseenter", () => clearTimeout(timer));
  el.addEventListener("mouseleave", arm);
  el.addEventListener("focusin", () => clearTimeout(timer));
  el.addEventListener("focusout", arm);
  host.append(el);
  while (host.children.length > MAX_TOASTS) host.firstElementChild.remove();
  arm();
  return { close };
}
export const errorToast = (err, fallback = "That didn't work.") =>
  toast(err?.message || fallback, { kind: "error", detail: err?.hint || "", duration: 7000 });

// ---------------------------------------------------------------- dialogs
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Open a <dialog> modally with a focus trap; restores focus to the opener on close. */
export function openDialog(dlg, { initialFocus, onClose } = {}) {
  const opener = document.activeElement;
  if (!dlg.isConnected) document.body.append(dlg);
  dlg.showModal();
  const trap = (e) => {
    if (e.key !== "Tab") return;
    const items = [...dlg.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const onCancel = (e) => { e.preventDefault(); close(); };
  const onBackdrop = (e) => { if (e.target === dlg) close(); };
  dlg.addEventListener("keydown", trap);
  dlg.addEventListener("cancel", onCancel);
  dlg.addEventListener("mousedown", onBackdrop);
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    dlg.removeEventListener("keydown", trap);
    dlg.removeEventListener("cancel", onCancel);
    dlg.removeEventListener("mousedown", onBackdrop);
    const finish = () => {
      dlg.classList.remove("is-closing");
      dlg.close();
      dlg.remove();
      onClose?.();
      if (opener && opener.isConnected && typeof opener.focus === "function") opener.focus();
    };
    if (prefersReducedMotion()) finish();
    else { dlg.classList.add("is-closing"); setTimeout(finish, 130); }
  }
  requestAnimationFrame(() => (initialFocus ? dlg.querySelector(initialFocus) : dlg.querySelector(FOCUSABLE))?.focus());
  return { close, el: dlg };
}

export function makeDialog(className, content, label) {
  const dlg = document.createElement("dialog");
  dlg.className = className;
  if (label) dlg.setAttribute("aria-labelledby", label);
  setHTML(dlg, content);
  return dlg;
}

// ---------------------------------------------------------------- async states
export function skeletonRows(n = 5) {
  return html`<div class="res-list" aria-hidden="true">${Array.from({ length: n }, (_, i) => html`
    <div class="sk-row">
      <div class="sk sk-box"></div>
      <div class="sk-lines">
        <div class="sk sk-line" style="width:${20 + (i * 7) % 18}%"></div>
        <div class="sk sk-line sk-line--title" style="width:${62 + (i * 13) % 30}%"></div>
        <div class="sk sk-line" style="width:${70 + (i * 11) % 25}%"></div>
      </div>
    </div>`)}</div>`;
}

export function emptyState({ icon: ic = "search", title, body, actions = "" }) {
  return html`<div class="state" role="status">
    <div class="state-icon">${icon(ic)}</div>
    <h2 class="state-title">${title}</h2>
    ${body ? html`<p class="state-body">${body}</p>` : ""}
    ${actions ? html`<div class="state-actions">${actions}</div>` : ""}
  </div>`;
}

export function errorState(err, { retryLabel = "Try again", compact = false } = {}) {
  const code = err?.code && err.code !== "INTERNAL" ? err.code : err?.status ? `HTTP ${err.status}` : "";
  return html`<div class="state state--error${compact ? " state--compact" : ""}" role="alert">
    <div class="state-icon">${icon("alert")}</div>
    <h2 class="state-title">${err?.message || "That didn't load."}</h2>
    <p class="state-body">${err?.hint || "Check your connection and try again."}</p>
    <div class="state-actions">
      <button type="button" class="btn btn--primary" data-retry>${icon("refresh", "i-sm")}${retryLabel}</button>
      ${code ? html`<span class="state-code" style="align-self:center">${code}</span>` : ""}
    </div>
  </div>`;
}

export function offlineBanner(fetchedAt) {
  return html`<div class="banner banner--offline" role="status">
    ${icon("offline")}
    <div class="banner-body">
      <p class="banner-title">Live sources aren't answering, so you're reading the saved edition.</p>
      <p class="banner-text">These stories were bundled ${fetchedAt ? html`<time datetime="${fetchedAt}" title="${fullDate(fetchedAt)}">${relTime(fetchedAt)}</time>` : "earlier"}. We'll switch back to live results as soon as they respond.</p>
    </div>
    <button type="button" class="btn btn--sm" data-retry>${icon("refresh", "i-sm")}Check again</button>
  </div>`;
}

export function warningsList(warnings = []) {
  if (!warnings?.length) return "";
  return html`<ul class="warnings" aria-label="Source warnings">${warnings.map((w) => html`<li>${icon("alert")}${w}</li>`)}</ul>`;
}

/**
 * Run an async load into a container with skeleton → content | empty | error.
 * Ignores stale responses when called again before the previous finishes.
 */
export function loader(container, { skeleton, fetch, render, isEmpty, empty, onError }) {
  let token = 0;
  async function run(...args) {
    const my = ++token;
    container.setAttribute("aria-busy", "true");
    if (skeleton) setHTML(container, skeleton);
    try {
      const data = await fetch(...args);
      if (my !== token) return;
      container.removeAttribute("aria-busy");
      if (isEmpty && isEmpty(data)) setHTML(container, empty(data));
      else render(data);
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
