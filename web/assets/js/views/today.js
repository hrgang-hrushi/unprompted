// Today: greeting, search hero, top AI stories, fresh tutorials, library snapshot, community pulse.
import { html, icon, setHTML, relTime, compact, fullDate, plural, domainOf } from "../util.js";
import { api } from "../api.js";
import { loader, skeletonRows, emptyState, errorState, offlineBanner } from "../ui.js";
import { navigate, hrefFor } from "../router.js";
import { state, recent, setLibrary, on } from "../store.js";
import { register, bindCardActions, saveButton, thumb } from "../cards.js";

const POPULAR = ["react server components", "rag evaluation", "java arraylist", "prompt engineering", "typescript generics"];

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function greetLine() {
  const n = state.me?.name;
  return n ? `${greeting()}, ${n.split(/\s+/)[0]}.` : `${greeting()}.`;
}

export default {
  mount(root) {
    const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    const recents = recent.list();
    setHTML(root, html`
      <section class="today-hero" aria-labelledby="today-title">
        <p class="today-date"><time datetime="${new Date().toISOString().slice(0, 10)}">${today}</time></p>
        <h1 class="today-title" id="today-title"><span data-greet>${greetLine()}</span></h1>
        <p class="today-lede">Find what people actually wrote about the thing you're building. Docs, tutorials, real answers and real code, so the next commit is yours.</p>
        <form class="bigfield today-search" role="search" data-hero-search>
          ${icon("search")}
          <label class="sr-only" for="hero-q">Search human-written sources</label>
          <input id="hero-q" name="q" type="search" data-page-search autocomplete="off" placeholder="What are you stuck on?">
          <button class="btn btn--primary" type="submit">${icon("arrow-right", "i-sm")}<span class="btn-label">Search</span></button>
        </form>
        <div class="today-try">
          <span class="muted">${recents.length ? "Pick up where you left off" : "Try"}</span>
          <div class="chips">${(recents.length ? recents.slice(0, 4) : POPULAR).map((q) => html`<a class="chip" href="${hrefFor("search", { q })}">${recents.length ? icon("clock", "i-xs") : ""}${q}</a>`)}</div>
        </div>
      </section>

      <div class="today-grid">
        <section class="section today-stories" aria-labelledby="stories-title">
          <div class="section-head">
            <h2 class="section-title" id="stories-title">Top AI stories</h2>
            <a class="section-link" href="#/news">All news ${icon("arrow-right", "i-sm")}</a>
          </div>
          <div data-stories></div>
        </section>

        <aside class="today-aside" aria-label="Your activity">
          <section class="panel" aria-labelledby="lib-snap-title">
            <div class="panel-head">
              <h2 class="panel-title" id="lib-snap-title">${icon("library", "i-sm")}Your library</h2>
              <a class="section-link" href="#/library">Open ${icon("arrow-right", "i-sm")}</a>
            </div>
            <div data-lib></div>
          </section>
          <section class="panel" aria-labelledby="pulse-title">
            <div class="panel-head">
              <h2 class="panel-title" id="pulse-title">${icon("community", "i-sm")}Community pulse</h2>
              <a class="section-link" href="#/community">Join in ${icon("arrow-right", "i-sm")}</a>
            </div>
            <div data-pulse></div>
          </section>
        </aside>
      </div>

      <section class="section" aria-labelledby="tuts-title">
        <div class="section-head">
          <h2 class="section-title" id="tuts-title">Fresh tutorials</h2>
          <a class="section-link" href="${hrefFor("search", { q: "tutorial", type: "tutorial", sort: "recent" })}">More tutorials ${icon("arrow-right", "i-sm")}</a>
        </div>
        <div data-tuts></div>
      </section>
    `);

    root.querySelector("[data-hero-search]").addEventListener("submit", (e) => {
      e.preventDefault();
      const q = e.currentTarget.q.value.trim();
      if (!q) { e.currentTarget.q.focus(); return; }
      recent.add(q);
      navigate("search", { q });
    });
    bindCardActions(root);
    const offMe = on("me", () => { const g = root.querySelector("[data-greet]"); if (g) g.textContent = greetLine(); });

    // ---- stories
    const storiesEl = root.querySelector("[data-stories]");
    const runStories = loader(storiesEl, {
      skeleton: skeletonRows(5),
      fetch: () => api.news({ topic: "all", limit: 6 }),
      isEmpty: (d) => !d.items.length,
      empty: () => emptyState({ icon: "news", title: "No stories yet today", body: "The wires are quiet. Check AI News in a bit.", actions: html`<a class="btn" href="#/news">Open AI News</a>` }),
      render: (d) => {
        register(d.items);
        setHTML(storiesEl, html`${d.offline ? offlineBanner(d.fetchedAt) : ""}
          <ol class="rank-list">${d.items.map((r, i) => html`<li class="rank${r.image ? " has-thumb" : ""}" style="--i:${i}">
            <h3 class="rank-title"><a href="${r.url}" target="_blank" rel="noopener noreferrer">${r.title}</a></h3>
            <p class="rank-meta"><span class="domain">${r.meta?.domain || domainOf(r.url)}</span>${r.score > 0 ? html`<span class="num">${compact(r.score)} ${r.score === 1 ? "point" : "points"}</span>` : ""}${r.meta?.comments > 0 ? html`<span>${plural(r.meta.comments, "comment")}</span>` : ""}<time datetime="${r.publishedAt}" title="${fullDate(r.publishedAt)}">${relTime(r.publishedAt)}</time></p>
            ${thumb(r, "rank")}
          </li>`)}</ol>`);
        storiesEl.querySelector("[data-retry]")?.addEventListener("click", () => runStories());
      },
    });
    runStories();

    // ---- library snapshot
    const libEl = root.querySelector("[data-lib]");
    const libSkeleton = html`<div class="snap-skel" aria-hidden="true"><div class="sk" style="height:10px;border-radius:5px"></div><div class="sk sk-line" style="width:70%"></div><div class="sk sk-line" style="width:55%"></div></div>`;
    loader(libEl, {
      skeleton: libSkeleton,
      fetch: () => api.library(),
      isEmpty: (d) => !d.items.length,
      empty: () => html`<p class="snap-empty">Nothing saved yet. Hit ${icon("bookmark", "i-xs")} Save on anything worth keeping and it lands here.</p>`,
      render: (d) => {
        setLibrary(d.items);
        const c = { "to-read": 0, "in-progress": 0, done: 0 };
        d.items.forEach((i) => c[i.status]++);
        const total = d.items.length;
        const pct = (n) => (n / total) * 100;
        setHTML(libEl, html`
          <p class="snap-total"><b class="num">${total}</b> saved across ${plural(d.collections.filter((x) => x.count).length, "collection")}</p>
          <div class="snap-bar" role="img" aria-label="${c["to-read"]} to read, ${c["in-progress"]} in progress, ${c.done} done">
            <span class="sb-todo" style="width:${pct(c["to-read"])}%"></span><span class="sb-prog" style="width:${pct(c["in-progress"])}%"></span><span class="sb-done" style="width:${pct(c.done)}%"></span>
          </div>
          <ul class="snap-legend">
            <li><a href="${hrefFor("library", { status: "to-read" })}"><i class="sb-todo"></i>To read <b class="num">${c["to-read"]}</b></a></li>
            <li><a href="${hrefFor("library", { status: "in-progress" })}"><i class="sb-prog"></i>In progress <b class="num">${c["in-progress"]}</b></a></li>
            <li><a href="${hrefFor("library", { status: "done" })}"><i class="sb-done"></i>Done <b class="num">${c.done}</b></a></li>
          </ul>
          ${(() => {
            const next = d.items.find((i) => i.status === "in-progress") || d.items.find((i) => i.status === "to-read");
            return next ? html`<a class="snap-next" href="${next.resource.url}" target="_blank" rel="noopener noreferrer">
              <span class="muted">${next.status === "in-progress" ? "Continue reading" : "Up next"}</span>
              <b>${next.resource.title}</b></a>` : "";
          })()}`);
      },
    })();

    // ---- community pulse
    const pulseEl = root.querySelector("[data-pulse]");
    loader(pulseEl, {
      skeleton: libSkeleton,
      fetch: () => api.community({ sort: "top" }),
      isEmpty: (d) => !d.posts.length,
      empty: () => html`<p class="snap-empty">No posts yet. Be the first to share something you learned without a prompt.</p>`,
      render: (d) => {
        setHTML(pulseEl, html`<ul class="pulse">${d.posts.slice(0, 3).map((p) => html`<li>
          <span class="pulse-votes num" aria-label="${p.votes} votes">${icon("vote", "i-xs")}${p.votes}</span>
          <a href="#/community" class="pulse-title">${p.title}</a>
          <span class="pulse-meta">@${p.author.handle} ${relTime(p.createdAt)}</span>
        </li>`)}</ul>`);
      },
    })();

    // ---- fresh tutorials
    const tutsEl = root.querySelector("[data-tuts]");
    loader(tutsEl, {
      skeleton: html`<div class="tut-grid" aria-hidden="true">${[0, 1, 2].map(() => html`<div class="tut-tile"><div class="sk sk-line" style="width:40%"></div><div class="sk sk-line sk-line--title"></div><div class="sk sk-line"></div><div class="sk sk-line" style="width:60%"></div></div>`)}</div>`,
      fetch: () => api.search({ q: "tutorial", type: "tutorial", sort: "recent" }),
      isEmpty: (d) => !d.items.length,
      empty: () => emptyState({ icon: "type-tutorial", title: "No fresh tutorials right now", body: "DEV Community didn't return anything new. Try searching for a topic instead.", actions: html`<a class="btn" href="#/search">Search tutorials</a>` }),
      render: (d) => {
        register(d.items);
        const LV = { Beginner: 1, Intermediate: 2, Advanced: 3 };
        setHTML(tutsEl, html`<div class="tut-grid">${d.items.slice(0, 3).map((r, i) => html`
          <article class="tut-tile res" data-type="tutorial" style="--i:${i}">
            <p class="tut-kicker"><span class="level"><span class="pips" aria-hidden="true">${[1, 2, 3].map((n) => html`<i class="${n <= LV[r.meta.level] ? "on" : ""}"></i>`)}</span>${r.meta.level}</span><span class="muted">${r.meta.readingMinutes} min</span></p>
            <h3 class="tut-title"><a href="${r.url}" target="_blank" rel="noopener noreferrer">${r.title}</a></h3>
            <p class="tut-sum">${r.summary}</p>
            <div class="tut-foot"><span class="muted">by ${r.author} ${relTime(r.publishedAt)}</span>${saveButton(r, { label: false })}</div>
          </article>`)}</div>`);
      },
      onError: (err) => { setHTML(tutsEl, errorState(err)); },
    })();

    return { destroy: offMe };
  },
};
