// AI News: topic chips, featured story + feed, refresh, offline banner.
import { html, icon, setHTML, relTime, fullDate, compact, plural, normalizeUrl } from "../util.js";
import { isSaved } from "../store.js";
import { api } from "../api.js";
import { loader, skeletonRows, emptyState, offlineBanner, warningsList, announce } from "../ui.js";
import { navigate } from "../router.js";
import { resourceCard, register, bindCardActions, saveButton, cover } from "../cards.js";

const TOPICS = [
  ["all", "Everything"], ["models", "Models"], ["agents", "Agents"], ["tools", "Tools"], ["research", "Research"], ["policy", "Policy"],
];

export default {
  mount(root, params) {
    let forceRefresh = false;
    let topic = TOPICS.some(([t]) => t === params.get("topic")) ? params.get("topic") : "all";
    setHTML(root, html`
      <header class="page-head">
        <div>
          <h1 class="page-title">AI News</h1>
          <p class="page-lede">What's moving in models, agents and tools, picked from Hacker News and DEV by the people who build with them.</p>
        </div>
        <div class="page-actions">
          <span class="muted fetched" data-fetched></span>
          <button type="button" class="btn" data-refresh>${icon("refresh", "i-sm")}Refresh</button>
        </div>
      </header>
      <div class="chips chips--scroll news-topics" role="group" aria-label="Filter by topic" data-topics></div>
      <div data-feed class="news-feed"></div>
    `);
    const feed = root.querySelector("[data-feed]");
    const fetched = root.querySelector("[data-fetched]");
    const refreshBtn = root.querySelector("[data-refresh]");
    bindCardActions(root);

    const renderTopics = () => setHTML(root.querySelector("[data-topics]"), TOPICS.map(([t, l]) =>
      html`<button type="button" class="chip" data-topic="${t}" aria-pressed="${t === topic ? "true" : "false"}">${l}</button>`));
    renderTopics();

    const run = loader(feed, {
      skeleton: html`<div class="feature feature--skel" aria-hidden="true"><div class="sk sk-line" style="width:30%"></div><div class="sk" style="height:34px;width:85%"></div><div class="sk" style="height:34px;width:60%"></div><div class="sk sk-line" style="width:90%"></div></div>${skeletonRows(5)}`,
      fetch: async () => {
        refreshBtn.disabled = true;
        const refresh = forceRefresh; forceRefresh = false;
        try { return await api.news({ topic, limit: 30, refresh }); } finally { refreshBtn.disabled = false; }
      },
      isEmpty: (d) => !d.items.length,
      empty: () => emptyState({
        icon: "news", title: "Nothing on this topic yet",
        body: "No one has posted about it in the last few days. Try everything, or check back later.",
        actions: html`<button type="button" class="btn btn--primary" data-topic="all">Show everything</button>`,
      }),
      render: (d) => {
        register(d.items);
        fetched.innerHTML = d.fetchedAt ? `Updated <time datetime="${d.fetchedAt}" title="${fullDate(d.fetchedAt)}">${relTime(d.fetchedAt)}</time>` : "";
        const [lead, ...rest] = d.items;
        setHTML(feed, html`
          ${d.offline ? offlineBanner(d.fetchedAt) : ""}
          ${d.warnings?.length && !d.offline ? warningsList(d.warnings) : ""}
          <article class="feature${lead.image ? " feature--img" : ""}" data-key="${normalizeUrl(lead.url)}" data-marked="${isSaved(lead.url) ? "true" : "false"}" aria-labelledby="t-feature">
            <div class="feature-top">
              <p class="feature-kicker"><span class="res-type" style="color:var(--type-news)">Leading today</span><span>${lead.source}</span><span class="domain">${lead.meta?.domain || ""}</span></p>
              <span class="feature-actions">${saveButton(lead)}<button type="button" class="act" data-distill="${lead.id}" aria-label="Distill: ${lead.title}">${icon("distill")}<span class="act-label" aria-hidden="true">Distill</span></button></span>
            </div>
            <div class="feature-copy">
            <h2 class="feature-title" id="t-feature"><a class="swipe" href="${lead.url}" target="_blank" rel="noopener noreferrer">${lead.title}</a></h2>
            ${lead.summary ? html`<p class="feature-sum">${lead.summary}</p>` : ""}
            <div class="feature-foot">
              ${lead.score > 0 ? html`<span class="metric">${icon("vote", "i-sm")}<b class="num">${compact(lead.score)}</b> ${lead.score === 1 ? "point" : "points"}</span>` : ""}
              ${lead.meta?.comments > 0 ? html`<span class="metric">${icon("comment", "i-sm")}${plural(lead.meta.comments, "comment")}</span>` : ""}
              ${lead.author ? html`<span>by ${lead.author}</span>` : ""}
              <time datetime="${lead.publishedAt}" title="${fullDate(lead.publishedAt)}">${relTime(lead.publishedAt)}</time>
            </div>
            </div>
            ${cover(lead)}
          </article>
          <h2 class="sr-only">More stories</h2>
          <div class="res-list">${rest.map((r, i) => resourceCard(r, i))}</div>`);
        feed.querySelector("[data-retry]")?.addEventListener("click", () => run());
        announce(`${d.items.length} stories loaded`);
      },
    });

    root.addEventListener("click", (e) => {
      const t = e.target.closest("[data-topic]");
      if (t) { navigate("news", t.dataset.topic === "all" ? {} : { topic: t.dataset.topic }, { replace: true }); }
    });
    refreshBtn.addEventListener("click", () => { forceRefresh = true; run(); });
    run();

    return {
      update(p) {
        const next = TOPICS.some(([t]) => t === p.get("topic")) ? p.get("topic") : "all";
        if (next === topic) return;
        topic = next;
        renderTopics();
        run();
      },
    };
  },
};
