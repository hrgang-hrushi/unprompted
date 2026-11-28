// Story cards. Calm, but crafted: a cover or thumbnail, the publisher's favicon and name,
// a headline, a two-line summary, and one footer line. Every resource type shares the
// card; the footer is where each Java `Resource` subclass shows its own describeMeta()
// facts (points, reading time, official docs, answers, language and stars).
import { html, icon, compact, relTime, fullDate, $$, normalizeUrl, plural, domainOf, LANG_COLORS } from "./util.js";
import { api } from "./api.js";
import { isSaved, markSaved, markUnsaved, on, loadLibraryIndex, savedId } from "./store.js";
import { toast, errorToast, openMenu } from "./ui.js";
import { navigate } from "./router.js";

const registry = new Map(); // id -> Resource (for delegated actions)
export const register = (items) => items.forEach((r) => registry.set(r.id, r));
export const lookup = (id) => registry.get(id);

/** Repo blurbs often carry emoji and stray variation selectors; show clean text. */
export const cleanText = (t) => String(t || "").replace(/[\p{Extended_Pictographic}️‍]/gu, "").replace(/\s{2,}/g, " ").replace(/\s+([.,!?])/g, "$1").trim();

// ---- small visual helpers ----------------------------------------------------
export const KIND = { news: "News", tutorial: "Tutorial", documentation: "Docs", discussion: "Discussion", repository: "Repository" };
export const KIND_HUE = { news: "rose", tutorial: "green", documentation: "blue", discussion: "amber", repository: "violet" };
export const TOPIC_HUE = { models: "violet", agents: "teal", tools: "amber", research: "blue", policy: "rose" };
const TOPIC_LABEL = { models: "Models", agents: "Agents", tools: "Tools", research: "Research", policy: "Policy" };

/** Stable 0–359 hue from a string, for placeholder tiles and avatar tints. */
export function hueOf(s = "") {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}
const when = (iso) => (iso ? html`<time datetime="${iso}" title="${fullDate(iso)}">${relTime(iso)}</time>` : "");

/** Publisher host for a resource (news links point at the article's site). */
export function hostOf(r) {
  if (r.type === "news" && r.meta?.domain) return r.meta.domain;
  return domainOf(r.url) || r.source || "";
}
function prettyHost(h) {
  const map = { "github.com": "GitHub", "dev.to": "DEV Community", "stackoverflow.com": "Stack Overflow", "news.ycombinator.com": "Hacker News", "developer.mozilla.org": "MDN", "react.dev": "React", "docs.python.org": "Python docs" };
  return map[h] || h;
}

/** Favicon in a small circle; a monogram sits underneath if the icon can't load. */
export function favicon(host, size = 16) {
  const letter = (host || "?").replace(/^www\./, "").charAt(0).toUpperCase();
  return html`<span class="fav" style="--h:${hueOf(host)};--fs:${size}px" aria-hidden="true"><span class="fav-letter">${letter}</span>${host ? html`<img data-fav src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&amp;sz=64" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">` : ""}</span>`;
}

/** Fixed-ratio image box. The generated tile is always there underneath, so a
 *  missing or failed image never shows a broken icon or shifts the layout. */
export function cover(r, cls = "") {
  const host = hostOf(r);
  const h = hueOf(host || r.title);
  const mark = (prettyHost(host) || r.title || "?").replace(/^www\./, "").charAt(0).toUpperCase();
  return html`<div class="cover ${cls}" style="--h:${h}">
    <span class="ph" aria-hidden="true"><span class="ph-mark">${mark}</span></span>
    ${r.image ? html`<img data-cover src="${r.image}" alt="" loading="lazy" decoding="async">` : ""}
  </div>`;
}

export const chip = (label, hue, cls = "") => html`<span class="chip chip--${hue} ${cls}">${label}</span>`;

function topicOf(r) { return (r.tags || []).find((t) => TOPIC_HUE[t]); }

/** Footer facts: the visible face of describeMeta() for each subtype. */
const FACTS = {
  news: (r) => html`${r.source && r.source !== prettyHost(hostOf(r)) ? html`<span>via ${r.source}</span>` : ""}<span class="fact" title="${r.score} points">${icon("vote", "i-xs")}${compact(r.score)}</span>${r.meta.comments != null ? html`<span class="fact">${icon("comment", "i-xs")}${compact(r.meta.comments)}</span>` : ""}`,
  tutorial: (r) => html`${r.meta.readingMinutes ? html`<span class="fact">${icon("clock", "i-xs")}${r.meta.readingMinutes} min read</span>` : ""}${r.meta.level ? html`<span>${r.meta.level}</span>` : ""}`,
  documentation: (r) => html`${r.meta.framework ? html`<span>${r.meta.framework}</span>` : ""}${r.meta.official ? html`<span class="fact">${icon("seal", "i-xs")}Official</span>` : html`<span>Community docs</span>`}`,
  discussion: (r) => html`${r.meta.answered ? html`<span class="fact fact--ok">${icon("check-circle", "i-xs")}Answered</span>` : ""}<span>${plural(r.meta.answers ?? 0, "answer")}</span>`,
  repository: (r) => html`${r.meta.language ? html`<span class="fact"><i class="lang-dot" style="--lang:${LANG_COLORS[r.meta.language] || "var(--ink-3)"}" aria-hidden="true"></i>${r.meta.language}</span>` : ""}<span class="fact">${icon("star", "i-xs")}${compact(r.meta.stars ?? r.score)}</span>${r.meta.forks != null ? html`<span class="fact">${icon("fork", "i-xs")}${compact(r.meta.forks)}</span>` : ""}`,
};
export const facts = (r) => (FACTS[r.type] || (() => ""))(r);

export function saveButton(r) {
  const saved = isSaved(r.url);
  return html`<button type="button" class="act" data-save="${r.id}" data-key="${normalizeUrl(r.url)}" data-saved="${saved ? "true" : "false"}"
      aria-pressed="${saved ? "true" : "false"}" aria-label="${saved ? "Saved. Remove from library" : "Save to library"}: ${r.title}" title="${saved ? "Saved" : "Save"}">${icon("bookmark")}</button>`;
}

function actionsTpl(r) {
  return html`<span class="card-actions">
    ${saveButton(r)}
    ${r.type !== "repository" ? html`<button type="button" class="act act--distill" data-distill="${r.id}" aria-label="Read a clean version: ${r.title}" title="Read a clean version">${icon("distill")}</button>` : ""}
    <button type="button" class="act act--more" data-more-card="${r.id}" aria-haspopup="menu" aria-label="More actions: ${r.title}">${icon("more")}</button>
  </span>`;
}

/**
 * One story card. Options:
 *  lead   – large card with a 16:9 cover above the text (home's top story)
 *  thumb  – "always" (placeholder when no image), "auto" (only when there is an image), or "none"
 *  chipFor – "type" (search, library) or "topic" (news home)
 */
export function resourceCard(r, i = 0, { lead = false, thumb = "auto", chipFor = "type", actions = true, customActions = "", extraFoot = "", below = "", attrs = "" } = {}) {
  if (!r.meta) r.meta = {};
  registry.set(r.id, r);
  const summary = cleanText(r.summary);
  const host = hostOf(r);
  const topic = topicOf(r);
  const chipTpl = chipFor === "topic" ? (topic ? chip(TOPIC_LABEL[topic], TOPIC_HUE[topic]) : "") : chip(KIND[r.type] || r.typeLabel, KIND_HUE[r.type] || "blue");
  // Repo and Q&A preview images are mostly text cards that crop badly; only stories and tutorials get thumbnails.
  const photoish = r.type === "news" || r.type === "tutorial";
  const showThumb = !lead && photoish && (thumb === "always" || (thumb === "auto" && r.image));
  return html`<article class="card${lead ? " card--lead" : ""}${showThumb ? " card--thumb" : ""}" data-type="${r.type}" ${attrs} style="--i:${i}" aria-labelledby="t-${r.id}">
    ${lead && r.image ? cover(r, "cover--lead") : ""}
    <div class="card-body">
      <p class="src">${favicon(host)}<span class="src-name">${prettyHost(host)}</span>${r.publishedAt ? html`<span class="src-time">${when(r.publishedAt)}</span>` : ""}</p>
      <h3 class="card-title" id="t-${r.id}"><a href="${r.url}" target="_blank" rel="noopener noreferrer">${r.title}</a></h3>
      ${summary ? html`<p class="card-sum">${summary}</p>` : ""}
      ${below}
      <div class="card-foot">${chipTpl}<span class="facts">${facts(r)}${extraFoot}</span>${customActions ? html`<span class="card-actions">${customActions}</span>` : actions ? actionsTpl(r) : ""}</div>
    </div>
    ${showThumb ? cover(r, "cover--thumb") : ""}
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
