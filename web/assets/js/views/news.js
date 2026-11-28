// News (home): a calm headline feed. Topic tabs, a lead story, then uniform rows.
import { html, setHTML, relTime, fullDate } from "../util.js";
import { api } from "../api.js";
import { loader, skeletonRows, emptyState, offlineBanner, warningsList, announce } from "../ui.js";
import { navigate } from "../router.js";
import { resourceCard, register, bindCardActions } from "../cards.js";

const TOPICS = [["all", "Everything"], ["models", "Models"], ["agents", "Agents"], ["tools", "Tools"], ["research", "Research"], ["policy", "Policy"]];

export default {
  mount(root, params) {
    let topic = TOPICS.some(([t]) => t === params.get("topic")) ? params.get("topic") : "all";
    let forceRefresh = false;
    const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

    setHTML(root, html`
      <header class="masthead">
        <p class="masthead-date">${today}</p>
        <h1 class="masthead-title">What's new in AI, minus the noise.</h1>
      </header>
      <div class="topics" role="group" aria-label="Topic" data-topics></div>
      <div data-feed></div>
      <p class="home-foot" data-foot></p>`);
    const feed = root.querySelector("[data-feed]");
    const foot = root.querySelector("[data-foot]");
    bindCardActions(root);

    const renderTopics = () => {
      const had = document.activeElement?.dataset?.topic != null && root.contains(document.activeElement);
      setHTML(root.querySelector("[data-topics]"), TOPICS.map(([t, l]) =>
        html`<button type="button" class="topic" data-topic="${t}" aria-pressed="${t === topic ? "true" : "false"}">${l}</button>`));
      if (had) root.querySelector(`[data-topic="${topic}"]`)?.focus();
    };
    renderTopics();

    const run = loader(feed, {
      skeleton: html`<div class="sk-lead sk" aria-hidden="true"></div>${skeletonRows(4)}`,
      fetch: async () => { const refresh = forceRefresh; forceRefresh = false; return api.news({ topic, limit: 30, refresh }); },
      isEmpty: (d) => !d.items.length,
      announceEmpty: "No stories on this topic",
      empty: () => emptyState({
        title: "Nothing on this topic yet",
        body: "No one has posted about it in the last few days.",
        actions: html`<button type="button" class="textbtn" data-topic="all">Show everything</button>`,
      }),
      render: (d) => {
        register(d.items);
        // Lead with the highest-ranked of the top three stories that has a cover image.
        const li = Math.max(0, d.items.slice(0, 3).findIndex((r) => r.image));
        if (li > 0) d.items = [d.items[li], ...d.items.slice(0, li), ...d.items.slice(li + 1)];
        setHTML(feed, html`
          ${d.offline ? offlineBanner(d.fetchedAt) : ""}
          ${!d.offline ? warningsList(d.warnings) : ""}
          <h2 class="sr-only">Top story</h2>
          <div class="feed">${resourceCard(d.items[0], 0, { lead: true, chipFor: "topic" })}</div>
          ${d.items.length > 1 ? html`<h2 class="section-label">More stories</h2>
          <div class="feed">${d.items.slice(1).map((r, i) => resourceCard(r, i + 1, { thumb: "always", chipFor: "topic" }))}</div>` : ""}`);
        feed.querySelector("[data-retry]")?.addEventListener("click", () => { forceRefresh = true; run(); });
        setHTML(foot, d.fetchedAt ? html`Updated <time datetime="${d.fetchedAt}" title="${fullDate(d.fetchedAt)}">${relTime(d.fetchedAt)}</time>. <button type="button" class="textbtn" data-refresh>Refresh</button>` : "");
        announce(`${d.items.length} stories`);
      },
    });

    root.addEventListener("click", (e) => {
      const t = e.target.closest("[data-topic]");
      if (t) { navigate("", t.dataset.topic === "all" ? {} : { topic: t.dataset.topic }, { replace: true }); return; }
      if (e.target.closest("[data-refresh]")) { forceRefresh = true; setHTML(foot, ""); run(); }
    });
    run();

    return {
      update(p) {
        const next = TOPICS.some(([t]) => t === p.get("topic")) ? p.get("topic") : "all";
        if (next === topic) return;
        topic = next;
        renderTopics();
        setHTML(foot, "");
        run();
      },
    };
  },
};
