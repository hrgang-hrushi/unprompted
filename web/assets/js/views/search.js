// Search: one field, quiet type tabs, a small sort control, results in the feed layout.
// Pasting a link here offers to read a clean version of it (Distill).
import { html, icon, setHTML, debounce, isHttpUrl } from "../util.js";
import { api } from "../api.js";
import { loader, skeletonRows, emptyState, offlineBanner, warningsList, announce } from "../ui.js";
import { navigate, hrefFor } from "../router.js";
import { resourceCard, register, bindCardActions } from "../cards.js";
import { recent } from "../store.js";

const TYPES = [["all", "All"], ["tutorial", "Tutorials"], ["documentation", "Docs"], ["discussion", "Discussions"], ["repository", "Repos"], ["news", "News"]];
const SORTS = [["relevance", "Best match"], ["recent", "Newest"], ["popular", "Most popular"]];
const EXAMPLES = ["react hooks", "rag evaluation", "spring boot rest api", "python asyncio", "css grid"];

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
        <div class="searchfield">
          ${icon("search")}
          <label class="sr-only" for="search-q">Search docs, tutorials, threads and repos</label>
          <input id="search-q" name="q" type="search" data-page-search autocomplete="off" spellcheck="false"
            role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="suggest-list"
            placeholder="Search, or paste a link to read" value="${st.q}">
          <button class="btn btn--primary" type="submit">${icon("arrow-right", "i-sm")}<span class="btn-label">Search</span></button>
        </div>
        <ul class="suggest" id="suggest-list" role="listbox" aria-label="Suggestions" hidden></ul>
      </form>
      <div class="search-bar" data-bar></div>
      <div data-results></div>`);

    const form = root.querySelector("[data-form]");
    const input = form.q;
    const bar = root.querySelector("[data-bar]");
    const results = root.querySelector("[data-results]");
    const sug = root.querySelector("#suggest-list");
    bindCardActions(root);

    function renderBar() {
      if (!st.q) { setHTML(bar, ""); return; }
      const ae = document.activeElement;
      const refocus = bar.contains(ae) && ae.classList.contains("ttab") ? `#tab-${st.type}` : null;
      setHTML(bar, html`
        <div class="ttabs" role="tablist" aria-label="Type">
          ${TYPES.map(([t, l]) => html`<button type="button" class="ttab" role="tab" id="tab-${t}" data-type="${t}" tabindex="${t === st.type ? "0" : "-1"}" aria-selected="${t === st.type ? "true" : "false"}" aria-controls="results-panel">${l}${counts ? html`<span class="count">${counts[t] ?? 0}</span>` : ""}</button>`)}
        </div>`);
      if (refocus) bar.querySelector(refocus)?.focus();
    }

    function renderIntro() {
      const rec = recent.list();
      setHTML(results, html`<div class="try">
        ${rec.length ? html`<h2>Recent</h2><ul>${rec.map((q) => html`<li><a href="${hrefFor("search", { q })}">${icon("clock", "i-sm")}${q}</a></li>`)}</ul>` : ""}
        <h2>Try</h2>
        <ul>${EXAMPLES.map((q) => html`<li><a href="${hrefFor("search", { q })}">${icon("search", "i-sm")}${q}</a></li>`)}</ul>
      </div>`);
    }

    const go = (patch) => {
      const next = { ...st, ...patch };
      navigate("search", { q: next.q, type: next.type === "all" ? "" : next.type, sort: next.sort === "relevance" ? "" : next.sort }, { replace: true });
    };

    const run = loader(results, {
      skeleton: skeletonRows(6),
      fetch: () => api.search(st),
      isEmpty: (d) => !d.items.length,
      announceEmpty: () => `No results for ${st.q}`,
      empty: (d) => {
        counts = d.counts; renderBar();
        const label = TYPES.find(([t]) => t === st.type)[1].toLowerCase();
        return html`${d.offline ? offlineBanner() : ""}${emptyState({
          title: st.type === "all" ? `No results for “${st.q}”` : `No ${label} for “${st.q}”`,
          body: st.type !== "all" && d.counts?.all ? `There are ${d.counts.all} results in other types.` : "Try fewer words, or the exact error message.",
          actions: st.type !== "all" && d.counts?.all ? html`<button type="button" class="textbtn" data-type="all">Show all results</button>` : "",
        })}${warningsList(d.warnings)}`;
      },
      render: (d) => {
        counts = d.counts; renderBar();
        register(d.items);
        setHTML(results, html`
          ${d.offline ? offlineBanner() : ""}
          <div class="search-status">
            <p>${d.items.length} ${d.items.length === 1 ? "result" : "results"}${d.warnings?.length ? html`. ${d.warnings.join(". ")}` : ""}</p>
            <label class="textselect">Sort:
              <select id="sort" data-sort-select>${SORTS.map(([s, l]) => html`<option value="${s}" ${s === st.sort ? html`selected` : ""}>${l}</option>`)}</select>
            </label>
          </div>
          <h2 class="sr-only">Results</h2>
          <div class="feed" id="results-panel" role="tabpanel" aria-labelledby="tab-${st.type}">${d.items.map((r, i) => resourceCard(r, i))}</div>`);
        announce(`${d.items.length} results for ${d.query}`);
        if (refocusSort) { refocusSort = false; results.querySelector("#sort")?.focus(); }
      },
    });

    function refresh() {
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
        return html`<li role="option" id="sug-${i}" data-s="${s}" aria-selected="${i === sugActive ? "true" : "false"}">${icon(s.startsWith("http") ? "distill" : "search", "i-xs")}<span>${label}</span></li>`;
      }));
      sug.hidden = false;
      input.setAttribute("aria-expanded", "true");
      if (sugActive >= 0) input.setAttribute("aria-activedescendant", "sug-" + sugActive);
      else input.removeAttribute("aria-activedescendant");
    };
    const fetchSug = debounce(async () => {
      const v = input.value.trim();
      if (isHttpUrl(v)) { sugItems = [`Read a clean version of ${v}`]; sugActive = 0; paintSug(); return; }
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
      else if (e.key === "Enter" && sugActive >= 0 && !isHttpUrl(input.value.trim())) { input.value = sugItems[sugActive]; }
    });
    input.addEventListener("blur", () => setTimeout(hideSug, 120));
    sug.addEventListener("mousedown", (e) => {
      const li = e.target.closest("[data-s]");
      if (!li) return;
      e.preventDefault();
      if (!isHttpUrl(input.value.trim())) input.value = li.dataset.s;
      hideSug();
      form.requestSubmit();
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      hideSug();
      const q = input.value.trim();
      if (!q) { input.focus(); return; }
      if (isHttpUrl(q)) { navigate("distill", { url: q }); return; } // a pasted link means "read this"
      recent.add(q);
      navigate("search", { q, sort: st.sort === "relevance" ? "" : st.sort }); // new query starts on All
    });
    root.addEventListener("click", (e) => {
      const t = e.target.closest("[data-type]");
      if (t && !t.closest(".story")) go({ type: t.dataset.type });
    });
    let refocusSort = false;
    results.addEventListener("change", (e) => { if (e.target.matches("[data-sort-select]")) { refocusSort = true; go({ sort: e.target.value }); } });
    bar.addEventListener("keydown", (e) => {
      const tab = e.target.closest(".ttab");
      if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const tabs = [...bar.querySelectorAll(".ttab")];
      let i = tabs.indexOf(tab);
      i = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      tabs[i].focus();
      tabs[i].click();
    });

    if (st.q) recent.add(st.q);
    refresh();
    if (!st.q) requestAnimationFrame(() => input.focus());

    return {
      update(p) {
        const next = read(p);
        const changed = next.q !== st.q || next.type !== st.type || next.sort !== st.sort;
        if (next.q !== st.q) counts = null;
        st = next;
        input.value = st.q;
        if (changed) refresh();
      },
    };
  },
};
