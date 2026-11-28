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
      <h1 class="sr-only">News</h1>
      <p class="home-date">${today}</p>
      <div class="toolbar">
        <div class="ttabs" role="group" aria-label="Topic" data-topics></div>
      </div>
      <div data-feed></div>
      <p class="home-foot" data-foot></p>`);
    const feed = root.querySelector("[data-feed]");
    const foot = root.querySelector("[data-foot]");
    bindCardActions(root);

    const renderTopics = () => {
      const had = document.activeElement?.dataset?.topic != null && root.contains(document.activeElement);
      setHTML(root.querySelector("[data-topics]"), TOPICS.map(([t, l]) =>
        html`<button type="button" class="ttab" data-topic="${t}" aria-pressed="${t === topic ? "true" : "false"}">${l}</button>`));
      if (had) root.querySelector(`[data-topic="${topic}"]`)?.focus();
    };
    renderTopics();

    const run = loader(feed, {
      skeleton: skeletonRows(6),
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
        setHTML(feed, html`
          ${d.offline ? offlineBanner(d.fetchedAt) : ""}
          ${!d.offline ? warningsList(d.warnings) : ""}
          <h2 class="sr-only">Stories</h2>
          <div class="feed feed--home">${d.items.map((r, i) => resourceCard(r, i, { lead: i === 0 }))}</div>`);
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
