// Story rows. Every resource type shares one calm layout: title, a short summary, and a
// single meta line. Polymorphism (the Java `Resource` subclasses and their describeMeta())
// shows up only in that meta line: each type contributes its own facts.
import { html, icon, compact, relTime, fullDate, $$, normalizeUrl, plural } from "./util.js";
import { api } from "./api.js";
import { isSaved, markSaved, markUnsaved, on, loadLibraryIndex, savedId } from "./store.js";
import { toast, errorToast, openMenu } from "./ui.js";
import { navigate } from "./router.js";

const registry = new Map(); // id -> Resource (for delegated actions)
export const register = (items) => items.forEach((r) => registry.set(r.id, r));
export const lookup = (id) => registry.get(id);

/** Repo blurbs often carry emoji and stray variation selectors; show clean text. */
export const cleanText = (t) => String(t || "").replace(/[\p{Extended_Pictographic}️‍]/gu, "").replace(/\s{2,}/g, " ").replace(/\s+([.,!?])/g, "$1").trim();

const KIND = { news: "News", tutorial: "Tutorial", documentation: "Docs", discussion: "Discussion", repository: "Repository" };
const when = (iso) => (iso ? html`<time datetime="${iso}" title="${fullDate(iso)}">${relTime(iso)}</time>` : "");

/** Type-specific facts for the meta line (mirrors each subclass's describeMeta()). */
const META = {
  news: (r) => [r.source, when(r.publishedAt)],
  tutorial: (r) => [r.source, r.meta.readingMinutes ? `${r.meta.readingMinutes} min read` : ""],
  documentation: (r) => [r.meta.framework, r.meta.official ? "Official" : "Community docs"],
  discussion: (r) => [r.source, r.meta.answered ? `${plural(r.meta.answers ?? 0, "answer")}, accepted` : plural(r.meta.answers ?? 0, "answer")],
  repository: (r) => [r.meta.language, `${compact(r.meta.stars ?? r.score)} stars`],
};

export function metaLine(r, extra = []) {
  const parts = (META[r.type] || (() => [r.source]))(r).concat(extra).filter(Boolean);
  return html`<p class="story-meta"><span class="story-kind">${KIND[r.type] || r.typeLabel}</span>${parts.map((p) => html`<span>${p}</span>`)}</p>`;
}

export function saveButton(r) {
  const saved = isSaved(r.url);
  return html`<button type="button" class="act" data-save="${r.id}" data-key="${normalizeUrl(r.url)}" data-saved="${saved ? "true" : "false"}"
      aria-pressed="${saved ? "true" : "false"}" aria-label="${saved ? "Saved. Remove from library" : "Save to library"}: ${r.title}" title="${saved ? "Saved" : "Save"}">${icon("bookmark")}</button>`;
}

/** One row in a feed. `lead` gives the first story a larger title. */
export function resourceCard(r, i = 0, { lead = false, actions = true } = {}) {
  if (!r.meta) r.meta = {};
  registry.set(r.id, r);
  const summary = cleanText(r.summary);
  return html`<article class="story${lead ? " story--lead" : ""}" data-type="${r.type}" style="--i:${i}" aria-labelledby="t-${r.id}">
    <div class="story-main">
      <h3 class="story-title" id="t-${r.id}"><a href="${r.url}" target="_blank" rel="noopener noreferrer">${r.title}</a></h3>
      ${summary ? html`<p class="story-sum">${summary}</p>` : ""}
      ${metaLine(r)}
    </div>
    ${actions ? html`<div class="story-actions">
      ${saveButton(r)}
      ${r.type !== "repository" ? html`<button type="button" class="act act--distill" data-distill="${r.id}" aria-label="Read a clean version: ${r.title}" title="Read a clean version">${icon("distill")}</button>` : ""}
      <button type="button" class="act act--more" data-more-card="${r.id}" aria-haspopup="menu" aria-label="More actions: ${r.title}">${icon("more")}</button>
    </div>` : ""}
  </article>`;
}

// ---- actions ---------------------------------------------------------------
function refreshSaveButtons(url) {
  const key = normalizeUrl(url);
  const saved = isSaved(url);
  $$(`[data-save][data-key="${CSS.escape(key)}"]`).forEach((b) => {
    const r = registry.get(b.dataset.save);
    b.dataset.saved = String(saved);
    b.setAttribute("aria-pressed", String(saved));
    b.setAttribute("aria-label", `${saved ? "Saved. Remove from library" : "Save to library"}: ${r?.title || ""}`);
    b.title = saved ? "Saved" : "Save";
    if (savedId(url) === "pending") b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy");
    const l = b.querySelector(".btn-text");
    if (l) l.textContent = saved ? "Saved" : "Save";
  });
  if (!saved) { openToasts.get(key)?.close(); openToasts.delete(key); }
}
const openToasts = new Map(); // normalized url -> "Saved" toast, closed if unsaved another way
const findButton = (r) => document.querySelector(`[data-save="${CSS.escape(r.id)}"]`);
on("saved", ({ url }) => refreshSaveButtons(url));
on("library", () => $$("[data-save]").forEach((b) => { const r = registry.get(b.dataset.save); if (r) refreshSaveButtons(r.url); }));

const goLibrary = () => navigate("library");

export async function saveResource(r) {
  const key = normalizeUrl(r.url);
  const current = savedId(r.url);
  if (current === "pending") return; // a save or remove is in flight; ignore double clicks
  if (current) {
    markSaved(r.url, "pending");
    try {
      await api.deleteSaved(current);
      markUnsaved(r.url);
      toast("Removed from Library", {
        action: { label: "Undo", run: () => { if (!isSaved(r.url)) saveResource(r); }, fallbackFocus: () => findButton(r) },
      });
    } catch (err) {
      if (err.status === 404) { markUnsaved(r.url); return; } // already gone, which is what they wanted
      markSaved(r.url, current);
      errorToast(err);
    }
    return;
  }
  markSaved(r.url, "pending");
  try {
    const s = await api.save(r);
    markSaved(r.url, s.id);
    const t = toast(`Saved to ${s.collection}`, {
      action: {
        label: "Undo",
        fallbackFocus: () => findButton(r),
        run: async () => {
          if (savedId(r.url) !== s.id) return; // already removed or replaced elsewhere
          markSaved(r.url, "pending");
          try { await api.deleteSaved(s.id); markUnsaved(r.url); }
          catch (err) {
            if (err.status === 404) { markUnsaved(r.url); return; }
            markSaved(r.url, s.id); errorToast(err);
          }
        },
      },
    });
    openToasts.set(key, t);
  } catch (err) {
    markUnsaved(r.url);
    if (err.status === 409 || err.code === "DUPLICATE") {
      toast("Already in your Library", { kind: "info", action: { label: "View", run: goLibrary } });
      loadLibraryIndex();
    } else {
      errorToast(err, "Couldn't save that.");
    }
  }
}

/** Delegated handlers for save/distill buttons inside `root`. */
export function bindCardActions(root) {
  root.addEventListener("click", (e) => {
    const s = e.target.closest("[data-save]");
    if (s && root.contains(s)) {
      const r = registry.get(s.dataset.save);
      if (r) saveResource(r);
      return;
    }
    const m = e.target.closest("[data-more-card]");
    if (m && root.contains(m)) {
      const r = registry.get(m.dataset.moreCard);
      if (!r) return;
      openMenu(m, [
        { label: isSaved(r.url) ? "Remove from Library" : "Save to Library", icon: "bookmark", run: () => saveResource(r) },
        ...(r.type !== "repository" ? [{ label: "Read a clean version", icon: "distill", run: () => navigate("distill", { url: r.url }) }] : []),
        { label: "Open original", icon: "external", run: () => window.open(r.url, "_blank", "noopener") },
      ], { label: `Actions for ${r.title}` });
      return;
    }
    const d = e.target.closest("[data-distill]");
    if (d && root.contains(d)) {
      const r = registry.get(d.dataset.distill);
      if (r) navigate("distill", { url: r.url });
    }
  });
}

export { openMenu };
