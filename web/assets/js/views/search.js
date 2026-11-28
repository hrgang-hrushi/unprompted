// Search: type tabs with counts, sort, polymorphic result cards, suggestions, warnings.
import { html, icon, setHTML, debounce, plural } from "../util.js";
import { api } from "../api.js";
import { loader, skeletonRows, emptyState, offlineBanner, warningsList, announce } from "../ui.js";
import { navigate, hrefFor } from "../router.js";
import { resourceCard, register, bindCardActions } from "../cards.js";
import { recent } from "../store.js";

const TYPES = [
  ["all", "All", "search"], ["tutorial", "Tutorials", "type-tutorial"], ["documentation", "Docs", "type-documentation"],
  ["discussion", "Discussions", "type-discussion"], ["repository", "Repos", "type-repository"], ["news", "News", "type-news"],
];
const SORTS = [["relevance", "Best match"], ["recent", "Newest"], ["popular", "Most popular"]];
const EXAMPLES = ["react hooks", "rag chunking", "spring boot rest api", "python asyncio", "css grid", "testing ai generated code"];

const read = (p) => ({
  q: (p.get("q") || "").trim(),
  type: TYPES.some(([t]) => t === p.get("type")) ? p.get("type") : "all",
  sort: SORTS.some(([s]) => s === p.get("sort")) ? p.get("sort") : "relevance",
});

export default {
  mount(root, params) {
    let st = read(params);
    let counts = null;

    setHTML(root, html`
      <h1 class="sr-only">Search</h1>
      <form class="search-form" role="search" data-form>
        <div class="bigfield">
          ${icon("search")}
          <label class="sr-only" for="search-q">Search human-written sources</label>
          <input id="search-q" name="q" type="search" data-page-search autocomplete="off" spellcheck="false"
            role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="suggest-list"
            placeholder="Search docs, tutorials, threads and repos" value="${st.q}">
          <button class="btn btn--primary" type="submit">${icon("arrow-right", "i-sm")}<span class="btn-label">Search</span></button>
        </div>
        <ul class="suggest" id="suggest-list" role="listbox" aria-label="Suggestions" hidden></ul>
      </form>
      <div class="search-bar" data-bar></div>
      <div data-results></div>
    `);

    const form = root.querySelector("[data-form]");
    const input = form.q;
    const bar = root.querySelector("[data-bar]");
    const results = root.querySelector("[data-results]");
    const sug = root.querySelector("#suggest-list");
    bindCardActions(root);

    function renderBar() {
      if (!st.q) { setHTML(bar, ""); return; }
      const ae = document.activeElement;
      const refocus = bar.contains(ae) ? (ae.classList.contains("tab") ? `#tab-${st.type}` : ae.dataset.sort ? `[data-sort="${st.sort}"]` : null) : null;
      setHTML(bar, html`
        <div class="tabs" role="tablist" aria-label="Filter by type">
          ${TYPES.map(([t, l, ic]) => html`<button type="button" class="tab" role="tab" id="tab-${t}" data-type="${t}" tabindex="${t === st.type ? "0" : "-1"}" aria-selected="${t === st.type ? "true" : "false"}" aria-controls="results-panel">
            ${icon(ic)}${l}${counts ? html`<span class="tab-count">${counts[t] ?? 0}</span>` : ""}</button>`)}
        </div>
        <div class="search-sort">
          <span class="muted sort-label" id="sort-label">Sort</span>
          <div class="seg seg--sm" role="radiogroup" aria-labelledby="sort-label">
            ${SORTS.map(([s, l]) => html`<button type="button" role="radio" data-sort="${s}" aria-checked="${s === st.sort ? "true" : "false"}">${l}</button>`)}
          </div>
        </div>`);
      bar.querySelectorAll(".tab").forEach((t) => { t.style.setProperty("--tc", `var(--type-${t.dataset.type})`); });
      if (refocus) bar.querySelector(refocus)?.focus();
    }

    function renderIntro() {
      const rec = recent.list();
      setHTML(results, html`<div class="search-intro">
        <div class="intro-col">
          <h2 class="intro-title">Search what people wrote, not what a model guessed.</h2>
          <p class="intro-body">One query checks official docs, DEV tutorials, Stack Overflow answers, GitHub repos and Hacker News at once. Results keep their source, so you always know who said it.</p>
          <ul class="type-legend">
            ${TYPES.slice(1).map(([t, l, ic]) => html`<li style="--tc:var(--type-${t})">${icon(ic)}<span>${l}</span></li>`)}
          </ul>
        </div>
        <div class="intro-col">
          ${rec.length ? html`<h3 class="intro-sub">Recent</h3><div class="chips">${rec.map((q) => html`<a class="chip" href="${hrefFor("search", { q })}">${icon("clock", "i-xs")}${q}</a>`)}</div>` : ""}
          <h3 class="intro-sub">Try one of these</h3>
          <div class="chips">${EXAMPLES.map((q) => html`<a class="chip" href="${hrefFor("search", { q })}">${q}</a>`)}</div>
        </div>
      </div>`);
    }

    const run = loader(results, {
      skeleton: html`<p class="search-status"><span class="sk sk-line" style="display:inline-block;width:220px"></span></p>${skeletonRows(6)}`,
      fetch: () => api.search(st),
      isEmpty: (d) => !d.items.length,
      announceEmpty: () => `No results for ${st.q}`,
      empty: (d) => {
        counts = d.counts; renderBar();
        const other = TYPES.find(([t]) => t !== st.type && (d.counts?.[t] || 0) > 0 && t !== "all");
        return html`${d.offline ? offlineBanner() : ""}${emptyState({
          icon: "search",
          title: st.type === "all" ? `Nothing matched “${st.q}”` : `No ${TYPES.find(([t]) => t === st.type)[1].toLowerCase()} for “${st.q}”`,
          body: st.type !== "all" && d.counts?.all
            ? `There are ${plural(d.counts.all, "result")} in other types.`
            : "Try fewer words, the library's name, or the exact error message you're seeing.",
          actions: html`${st.type !== "all" && d.counts?.all ? html`<button type="button" class="btn btn--primary" data-type="all">Show all ${d.counts.all}</button>` : ""}
            ${other && st.type !== "all" ? "" : html`<a class="btn" href="${hrefFor("search", { q: EXAMPLES[0] })}">Try “${EXAMPLES[0]}”</a>`}`,
        })}${warningsList(d.warnings)}`;
      },
      render: (d) => {
        counts = d.counts; renderBar();
        register(d.items);
        setHTML(results, html`
          ${d.offline ? offlineBanner() : ""}
          <div class="search-meta">
            <p class="search-status"><b class="num">${d.items.length}</b> ${d.items.length === 1 ? "result" : "results"} for “${d.query}”<span class="muted"> in ${d.tookMs} ms</span></p>
            ${warningsList(d.warnings)}
          </div>
          <h2 class="sr-only">Results</h2>
          <div class="res-list" id="results-panel" role="tabpanel" aria-labelledby="tab-${st.type}">${d.items.map((r, i) => resourceCard(r, i, { query: d.query }))}</div>`);
        announce(`${d.items.length} results for ${d.query}`);
      },
    });

    function go() {
      renderBar();
      if (!st.q) { renderIntro(); return; }
      run();
    }

    // ---- suggestions (combobox)
    let sugItems = [];
    let sugActive = -1;
    const hideSug = () => { sug.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); sugActive = -1; };
    const paintSug = () => {
      if (!sugItems.length) { hideSug(); return; }
      const v = input.value.trim().toLowerCase();
      setHTML(sug, sugItems.map((s, i) => {
        const at = s.toLowerCase().indexOf(v);
        const label = at >= 0 && v ? html`${s.slice(0, at)}<b>${s.slice(at, at + v.length)}</b>${s.slice(at + v.length)}` : s;
        return html`<li role="option" id="sug-${i}" data-s="${s}" aria-selected="${i === sugActive ? "true" : "false"}">${icon("search", "i-xs")}<span>${label}</span></li>`;
      }));
      sug.hidden = false;
      input.setAttribute("aria-expanded", "true");
      if (sugActive >= 0) input.setAttribute("aria-activedescendant", "sug-" + sugActive);
      else input.removeAttribute("aria-activedescendant");
    };
    const fetchSug = debounce(async () => {
      const v = input.value.trim();
      if (v.length < 2 || document.activeElement !== input) { hideSug(); return; }
      try {
        const { suggestions } = await api.suggest(v);
        if (input.value.trim() !== v) return;
        sugItems = suggestions.filter((s) => s.toLowerCase() !== v.toLowerCase());
        sugActive = -1;
        paintSug();
      } catch { hideSug(); }
    }, 120);
    input.addEventListener("input", fetchSug);
    input.addEventListener("keydown", (e) => {
      if (sug.hidden) return;
      if (e.key === "ArrowDown") { e.preventDefault(); sugActive = (sugActive + 1) % sugItems.length; paintSug(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sugActive = sugActive <= 0 ? sugItems.length - 1 : sugActive - 1; paintSug(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); hideSug(); }
      else if (e.key === "Enter" && sugActive >= 0) { input.value = sugItems[sugActive]; }
    });
    input.addEventListener("blur", () => setTimeout(hideSug, 120));
    sug.addEventListener("mousedown", (e) => {
      const li = e.target.closest("[data-s]");
      if (!li) return;
      e.preventDefault();
      input.value = li.dataset.s;
      hideSug();
      form.requestSubmit();
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      hideSug();
      const q = input.value.trim();
      if (!q) { input.focus(); return; }
      recent.add(q);
      // A new query starts on "All" so results in other types aren't hidden.
      navigate("search", { q, sort: st.sort === "relevance" ? "" : st.sort });
    });
    root.addEventListener("click", (e) => {
      const t = e.target.closest("[data-type]");
      if (t && !t.closest(".res")) { navigate("search", { q: st.q, type: t.dataset.type === "all" ? "" : t.dataset.type, sort: st.sort === "relevance" ? "" : st.sort }, { replace: true }); return; }
      const s = e.target.closest("[data-sort]");
      if (s) navigate("search", { q: st.q, type: st.type === "all" ? "" : st.type, sort: s.dataset.sort === "relevance" ? "" : s.dataset.sort }, { replace: true });
    });
    bar.addEventListener("keydown", (e) => {
      const tab = e.target.closest(".tab");
      if (!tab || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      const tabs = [...bar.querySelectorAll(".tab")];
      const i = tabs.indexOf(tab) + (e.key === "ArrowRight" ? 1 : -1);
      const next = tabs[(i + tabs.length) % tabs.length];
      next.focus();
      next.click();
    });

    if (st.q) recent.add(st.q);
    go();
    if (!st.q) requestAnimationFrame(() => input.focus());

    return {
      update(p) {
        const next = read(p);
        const changed = next.q !== st.q || next.type !== st.type || next.sort !== st.sort;
        if (next.q !== st.q) counts = null;
        st = next;
        input.value = st.q;
        if (changed) go();
      },
    };
  },
};
