// Resource cards. One base layout, five personalities — the UI mirror of the Java
// `Resource` hierarchy: each subtype renders its own `meta` (describeMeta()).
import { html, icon, compact, relTime, fullDate, highlight, pathOf, domainOf, LANG_COLORS, $$, normalizeUrl, plural } from "./util.js";
import { api } from "./api.js";
import { isSaved, markSaved, markUnsaved, on, loadLibraryIndex, savedId } from "./store.js";
import { toast, errorToast } from "./ui.js";
import { navigate } from "./router.js";

const registry = new Map(); // id -> Resource (for delegated actions)
export const register = (items) => items.forEach((r) => registry.set(r.id, r));
export const lookup = (id) => registry.get(id);

// ---- images ----------------------------------------------------------------
// Decorative cover pictures. The tile (soft tint + the domain's initial) is always
// rendered underneath, so a missing, slow or broken image never shifts layout and never
// shows a broken-image icon: on error the <img> is simply removed and the tile remains.
const TONES = 5;
const toneOf = (s = "") => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h % TONES; };
const initialOf = (d = "") => (d.replace(/^www\./, "").match(/[a-z0-9]/i)?.[0] || "·").toUpperCase();

/** A fixed-size thumbnail box. `size` picks a CSS size class (row, rank, saved). */
export function thumb(r, size = "row") {
  if (!r?.image) return "";
  const dom = r.meta?.domain || domainOf(r.url) || r.source || "";
  return html`<div class="thumb thumb--${size}" data-tone="${toneOf(dom)}" aria-hidden="true"><span class="thumb-ph">${initialOf(dom)}</span><img class="thumb-img" src="${r.image}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></div>`;
}

/** Cover for the lead story: same tile, larger, wrapped in a link that stays out of the tab order. */
export function cover(r) {
  if (!r?.image) return "";
  const dom = r.meta?.domain || domainOf(r.url) || r.source || "";
  return html`<a class="thumb thumb--cover" data-tone="${toneOf(dom)}" href="${r.url}" target="_blank" rel="noopener noreferrer" tabindex="-1" aria-hidden="true"><span class="thumb-ph">${initialOf(dom)}</span><img class="thumb-img" src="${r.image}" alt="" decoding="async" referrerpolicy="no-referrer" fetchpriority="low"></a>`;
}

// Capture-phase listeners: <img> load/error don't bubble, and these work for markup set via innerHTML.
const settle = (img) => {
  if (!img.classList?.contains("thumb-img")) return;
  if (!img.naturalWidth || (img.naturalWidth <= 2 && img.naturalHeight <= 2)) { img.remove(); return; } // failed, or a tracking pixel
  img.classList.add("is-loaded");
};
document.addEventListener("error", (e) => { if (e.target?.classList?.contains("thumb-img")) e.target.remove(); }, true);
document.addEventListener("load", (e) => { if (e.target?.classList?.contains("thumb-img")) settle(e.target); }, true);

const LEVELS = { Beginner: 1, Intermediate: 2, Advanced: 3 };

// ---- per-type pieces -------------------------------------------------------
const side = {
  news: (r) => (r.score > 0
    ? html`<div class="res-score" title="${r.score} ${r.score === 1 ? "point" : "points"} on ${r.source}">${icon("vote")}<b>${compact(r.score)}</b><span>${r.score === 1 ? "point" : "points"}</span></div>`
    : html`<div class="res-glyph">${icon("type-news")}</div>`),
  discussion: (r) => html`<div class="res-answers" data-answered="${r.meta.answered ? "true" : "false"}" title="${r.meta.answered ? "Has an accepted answer" : "No accepted answer yet"}">
      <b>${r.meta.answers ?? 0}</b><span>${r.meta.answered ? html`${icon("check")}` : r.meta.answers === 1 ? "answer" : "answers"}</span></div>`,
  default: (r) => html`<div class="res-glyph">${icon("type-" + r.type)}</div>`,
};

const kicker = {
  news: (r) => html`<span class="res-type">${r.typeLabel}</span><span>${r.source}</span><span class="domain">${r.meta.domain || domainOf(r.url)}</span>`,
  tutorial: (r) => html`<span class="res-type">${r.typeLabel}</span><span>${r.source}</span>${r.author ? html`<span>by ${r.author}</span>` : ""}`,
  documentation: (r) => html`<span class="res-type">${r.typeLabel}</span>${r.meta.framework ? html`<span class="fw">${r.meta.framework}</span>` : ""}${r.meta.official ? html`<span class="official">${icon("seal")}Official</span>` : html`<span>Community docs</span>`}`,
  discussion: (r) => html`<span class="res-type">${r.typeLabel}</span><span>${r.source}</span>${r.meta.answered ? html`<span class="official" style="--tc:var(--ok)">${icon("check-circle")}Answered</span>` : html`<span>Unanswered</span>`}`,
  repository: (r) => html`<span class="res-type">${r.typeLabel}</span><span>${r.source}</span>`,
};

const title = {
  repository: (r, q) => {
    const [owner, name] = r.title.includes("/") ? r.title.split("/") : ["", r.title];
    return html`${owner ? html`<span class="owner">${owner}/</span>` : ""}<span class="repo-name">${highlight(name, q)}</span>`;
  },
  default: (r, q) => highlight(r.title, q),
};

const when = (iso, prefix = "") => (iso ? html`<time datetime="${iso}" title="${fullDate(iso)}">${prefix}${relTime(iso)}</time>` : "");
const tags = (r) => (r.tags?.length ? html`<span class="tags">${r.tags.slice(0, 3).map((t) => html`<span class="tag">${t}</span>`)}</span>` : "");

const foot = {
  news: (r) => html`${r.meta.comments > 0 ? html`<span class="metric">${icon("comment")}${plural(r.meta.comments, "comment")}</span>` : ""}${r.author ? html`<span>by ${r.author}</span>` : ""}${when(r.publishedAt)}`,
  tutorial: (r) => {
    const lvl = LEVELS[r.meta.level] || 1;
    const mins = r.meta.readingMinutes || 1;
    return html`<span class="level" title="${r.meta.level} level"><span class="pips" aria-hidden="true">${[1, 2, 3].map((n) => html`<i class="${n <= lvl ? "on" : ""}"></i>`)}</span>${r.meta.level}</span>
      <span class="readbar metric">${icon("clock")}${mins} min read<span class="readbar-track" aria-hidden="true"><span class="readbar-fill" style="width:${Math.min(100, (mins / 25) * 100)}%"></span></span></span>
      ${when(r.publishedAt)}${tags(r)}`;
  },
  documentation: (r) => html`<span class="res-path">${pathOf(r.url)}</span>${tags(r)}`,
  discussion: (r) => html`<span class="metric" title="Question score">${icon("vote")}${compact(r.score)} votes</span>${r.author ? html`<span>asked by ${r.author}</span>` : ""}${when(r.publishedAt)}${tags(r)}`,
  repository: (r) => html`<span class="metric"><span class="lang-dot" style="--lang:${LANG_COLORS[r.meta.language] || "var(--ink-3)"}"></span>${r.meta.language || "Unknown"}</span>
      <span class="metric" title="${r.meta.stars ?? r.score} stars">${icon("star")}${compact(r.meta.stars ?? r.score)}</span>
      ${r.meta.forks != null ? html`<span class="metric" title="${r.meta.forks} forks">${icon("fork")}${compact(r.meta.forks)}</span>` : ""}
      ${when(r.publishedAt, "updated ")}`,
};

const pick = (table, r) => (table[r.type] || table.default)(r);

export function saveButton(r, { label = true } = {}) {
  const saved = isSaved(r.url);
  return html`<button type="button" class="act${label ? " act--save" : ""}" data-save="${r.id}" data-key="${normalizeUrl(r.url)}" data-saved="${saved ? "true" : "false"}"
      aria-pressed="${saved ? "true" : "false"}" aria-label="${saved ? "Saved. Remove from library" : "Save to library"}: ${r.title}">
      ${icon(saved ? "bookmark-check" : "bookmark")}${label ? html`<span class="act-label">${saved ? "Saved" : "Save"}</span>` : ""}</button>`;
}

/** Repo blurbs often carry emoji and stray variation selectors; show clean text. */
export const cleanText = (t) => String(t || "").replace(/[\p{Extended_Pictographic}️‍]/gu, "").replace(/\s{2,}/g, " ").replace(/\s+([.,!?])/g, "$1").trim();

/** Render one resource as a list row. `i` drives the staggered entrance. */
export function resourceCard(r, i = 0, { query = "", actions = true, thumbs = "auto" } = {}) {
  if (!r.meta) r.meta = {};
  registry.set(r.id, r);
  const summary = cleanText(r.summary);
  // Repositories and Stack Overflow previews crop poorly, so they only get a picture where we always show one (the library).
  const pic = r.image && (thumbs === "all" || r.type === "news" || r.type === "tutorial") ? thumb(r, thumbs === "all" ? "saved" : "row") : "";
  return html`<article class="res${pic ? " has-thumb" : ""}" data-type="${r.type}" data-key="${normalizeUrl(r.url)}" data-marked="${isSaved(r.url) ? "true" : "false"}" style="--i:${i}" aria-labelledby="t-${r.id}">
    <div class="res-side">${(side[r.type] || side.default)(r)}</div>
    <p class="res-kicker">${kicker[r.type] ? kicker[r.type](r) : html`<span class="res-type">${r.typeLabel}</span>`}</p>
    <h3 class="res-title" id="t-${r.id}"><a href="${r.url}" target="_blank" rel="noopener noreferrer">${(title[r.type] || title.default)(r, query)}</a></h3>
    ${summary ? html`<p class="res-summary">${summary}</p>` : ""}
    <div class="res-foot">${(foot[r.type] || (() => ""))(r)}</div>
    ${pic}
    ${actions ? html`<div class="res-actions">
      ${saveButton(r)}
      ${r.type !== "repository" ? html`<button type="button" class="act act--icon" data-distill="${r.id}" aria-label="Distill: ${r.title}" title="Distill into a clean reading view">${icon("distill")}</button>` : html`<span class="act-spacer" aria-hidden="true"></span>`}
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
    b.querySelector("use")?.setAttribute("href", saved ? "#i-bookmark-check" : "#i-bookmark");
    if (savedId(url) === "pending") b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy");
    const l = b.querySelector(".act-label");
    if (l) l.textContent = saved ? "Saved" : "Save";
  });
  // The signature highlighter swipe under the title of anything you kept.
  $$(`[data-marked][data-key="${CSS.escape(key)}"]`).forEach((c) => { c.dataset.marked = String(saved); });
  if (!saved) { openToasts.get(key)?.close(); openToasts.delete(key); }
}
const openToasts = new Map(); // normalized url -> "Saved" toast, closed if unsaved another way
const findButton = (r) => document.querySelector(`[data-save="${CSS.escape(r.id)}"]`);
on("saved", ({ url }) => refreshSaveButtons(url));
on("library", () => $$("[data-save]").forEach((b) => { const r = registry.get(b.dataset.save); if (r) refreshSaveButtons(r.url); }));

const goLibrary = () => navigate("library");

export async function saveResource(r, btn) {
  const key = normalizeUrl(r.url);
  const current = savedId(r.url);
  if (current === "pending") return; // a save or remove is in flight; ignore double clicks
  if (current) {
    markSaved(r.url, "pending");
    try {
      await api.deleteSaved(current);
      markUnsaved(r.url);
      toast("Removed from your library", {
        detail: r.title,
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
  if (btn) { btn.classList.remove("is-popping"); void btn.offsetWidth; btn.classList.add("is-popping"); }
  try {
    const s = await api.save(r);
    markSaved(r.url, s.id);
    const t = toast(`Saved to ${s.collection}`, {
      detail: r.title,
      action: {
        label: "Undo",
        fallbackFocus: () => findButton(r),
        run: async () => {
          if (savedId(r.url) !== s.id) return; // already removed or replaced elsewhere
          markSaved(r.url, "pending");
          try { await api.deleteSaved(s.id); markUnsaved(r.url); toast("Save undone", { kind: "info", duration: 2500 }); }
          catch (err) {
            if (err.status === 404) { markUnsaved(r.url); return; }
            markSaved(r.url, s.id); errorToast(err);
          }
        },
      },
    });
    openToasts.set(key, t);
  } catch (err) {
    if (err.status === 409 || err.code === "DUPLICATE") {
      markUnsaved(r.url);
      toast("Already in your library", { kind: "info", detail: err.hint || "", action: { label: "View", run: goLibrary } });
      loadLibraryIndex();
    } else {
      markUnsaved(r.url);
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
      if (r) saveResource(r, s);
      return;
    }
    const d = e.target.closest("[data-distill]");
    if (d && root.contains(d)) {
      const r = registry.get(d.dataset.distill);
      if (r) navigate("distill", { url: r.url });
    }
  });
}
