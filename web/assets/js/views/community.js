// Community: top/new, tag filter, optimistic upvotes, compose dialog with live validation.
import { html, icon, setHTML, relTime, fullDate, domainOf, isHttpUrl, avatarTint, prefersReducedMotion } from "../util.js";
import { api } from "../api.js";
import { loader, emptyState, makeDialog, openDialog, toast, errorToast, announce } from "../ui.js";
import { navigate } from "../router.js";

const KINDS = {
  resource: { label: "Resource", desc: "A human-written link worth reading", icon: "link" },
  discovery: { label: "Discovery", desc: "Something you learned the hard way", icon: "beaker" },
  improvement: { label: "Improvement", desc: "How you fixed or rewrote AI code", icon: "pencil" },
};
const RULES = { title: [4, 120], body: [10, 2000], tags: 5 };

let refreshFeed = null;
let composeOpen = null;

function postTpl(p, i) {
  const k = KINDS[p.kind] || KINDS.resource;
  return html`<article class="post" id="${p.id}" data-marked="${p.votedByMe ? "true" : "false"}" style="--i:${i}" aria-labelledby="pt-${p.id}">
    <div class="vote">
      <button type="button" class="vote-btn" data-vote="${p.id}" aria-pressed="${p.votedByMe ? "true" : "false"}" aria-label="${p.votedByMe ? "Remove your upvote" : "Upvote"}: ${p.title}, ${p.votes} ${p.votes === 1 ? "vote" : "votes"}">
        ${icon("vote")}
      </button>
      <span class="vote-count num" data-count="${p.id}" aria-hidden="true">${p.votes}</span>
    </div>
    <div class="post-body">
      <p class="post-kicker"><span class="badge badge--${p.kind}">${icon(k.icon)}${k.label}</span>${p.url ? html`<span class="domain">${domainOf(p.url)}</span>` : ""}</p>
      <h3 class="post-title" id="pt-${p.id}">${p.url ? html`<a class="swipe" href="${p.url}" target="_blank" rel="noopener noreferrer">${p.title}</a>${icon("external", "i-xs post-ext")}` : html`<span class="swipe">${p.title}</span>`}</h3>
      <p class="post-text">${p.body}</p>
      <div class="post-foot">
        <span class="post-author"><span class="avatar" style="--av:${avatarTint(p.author.handle)}" aria-hidden="true">${p.author.initials}</span><b>${p.author.name}</b><span class="muted">@${p.author.handle}</span></span>
        <time class="muted" datetime="${p.createdAt}" title="${fullDate(p.createdAt)}">${relTime(p.createdAt)}</time>
        ${p.tags.length ? html`<span class="tags">${p.tags.map((t) => html`<button type="button" class="tag" data-tag="${t}" aria-label="Filter by ${t}">${t}</button>`)}</span>` : ""}
      </div>
    </div>
  </article>`;
}

export default {
  mount(root, params) {
    let sort = params.get("sort") === "new" ? "new" : "top";
    let tag = params.get("tag") || "";
    let posts = [];
    let tags = [];

    setHTML(root, html`
      <header class="page-head">
        <div>
          <h1 class="page-title">Community</h1>
          <p class="page-lede">What other vibe coders found, learned and fixed by hand. Share one thing you figured out without a prompt.</p>
        </div>
        <div class="page-actions"><button type="button" class="btn btn--mark btn--lg" data-compose>${icon("plus", "i-sm")}Share a find</button></div>
      </header>
      <div class="comm-bar">
        <div class="seg" role="radiogroup" aria-label="Sort posts">
          <button type="button" role="radio" data-sort="top" aria-checked="${sort === "top" ? "true" : "false"}">Top</button>
          <button type="button" role="radio" data-sort="new" aria-checked="${sort === "new" ? "true" : "false"}">New</button>
        </div>
        <div class="chips chips--scroll comm-tags" role="group" aria-label="Filter by tag" data-tags></div>
      </div>
      <h2 class="sr-only" id="posts-title">Posts</h2>
      <div data-feed></div>`);
    const feed = root.querySelector("[data-feed]");
    const tagsEl = root.querySelector("[data-tags]");

    const renderTags = () => setHTML(tagsEl, html`
      <button type="button" class="chip" data-tag="" aria-pressed="${!tag ? "true" : "false"}">All tags</button>
      ${tags.map((t) => html`<button type="button" class="chip" data-tag="${t.name}" aria-pressed="${t.name === tag ? "true" : "false"}">${t.name}<span class="chip-count">${t.count}</span></button>`)}`);

    const skeleton = html`<div aria-hidden="true">${[0, 1, 2, 3].map(() => html`<div class="post post--skel"><div class="sk" style="width:40px;height:56px;border-radius:8px"></div><div class="sk-lines"><div class="sk sk-line" style="width:90px"></div><div class="sk sk-line sk-line--title"></div><div class="sk sk-line"></div><div class="sk sk-line" style="width:50%"></div></div></div>`)}</div>`;

    const run = loader(feed, {
      skeleton,
      fetch: () => api.community({ sort, tag }),
      isEmpty: (d) => { tags = d.tags; renderTags(); return !d.posts.length; },
      empty: () => emptyState({
        icon: "community",
        title: tag ? `No posts tagged #${tag} yet` : "No posts yet",
        body: tag ? "Be the first to share something on this topic, or look at everything." : "Share one thing you learned by reading the docs instead of asking a model.",
        actions: html`<button type="button" class="btn btn--primary" data-compose>${icon("plus", "i-sm")}Share a find</button>${tag ? html`<button type="button" class="btn" data-tag="">Show all tags</button>` : ""}`,
      }),
      render: (d) => {
        posts = d.posts;
        setHTML(feed, html`<div class="post-list">${posts.map(postTpl)}</div>`);
        announce(`${sort === "new" ? "Newest first" : "Top posts"}${tag ? `, tagged ${tag}` : ""}. ${posts.length} ${posts.length === 1 ? "post" : "posts"}.`);
        const hash = location.hash.split("#")[2];
        if (hash) document.getElementById(hash)?.scrollIntoView({ block: "center" });
      },
    });
    refreshFeed = run;

    async function vote(id, btn) {
      const p = posts.find((x) => x.id === id);
      if (!p) return;
      const before = { votes: p.votes, votedByMe: p.votedByMe };
      p.votedByMe = !p.votedByMe;
      p.votes += p.votedByMe ? 1 : -1;
      paint(p, btn, true);
      announce(p.votedByMe ? `Upvoted. ${p.votes} votes.` : `Upvote removed. ${p.votes} votes.`);
      try {
        const r = await api.vote(id);
        p.votes = r.votes; p.votedByMe = r.votedByMe;
        paint(p, btn, false);
      } catch (err) {
        Object.assign(p, before);
        paint(p, btn, false);
        errorToast(err, "Your vote didn't go through.");
      }
    }
    function paint(p, btn, animate) {
      btn.setAttribute("aria-pressed", String(p.votedByMe));
      btn.setAttribute("aria-label", `${p.votedByMe ? "Remove your upvote" : "Upvote"}: ${p.title}, ${p.votes} ${p.votes === 1 ? "vote" : "votes"}`);
      btn.closest(".post").dataset.marked = String(p.votedByMe);
      const c = root.querySelector(`[data-count="${CSS.escape(p.id)}"]`);
      if (c) {
        if (animate && !prefersReducedMotion()) {
          c.classList.remove("is-up", "is-down"); void c.offsetWidth;
          c.classList.add(p.votedByMe ? "is-up" : "is-down");
          btn.classList.remove("is-bump"); void btn.offsetWidth; if (p.votedByMe) btn.classList.add("is-bump");
        }
        c.textContent = p.votes;
      }
    }

    root.addEventListener("click", (e) => {
      const v = e.target.closest("[data-vote]");
      if (v) { vote(v.dataset.vote, v); return; }
      const s = e.target.closest("[data-sort]");
      if (s) { navigate("community", { sort: s.dataset.sort === "top" ? "" : s.dataset.sort, tag }, { replace: true }); return; }
      const t = e.target.closest("[data-tag]");
      if (t) { navigate("community", { sort: sort === "top" ? "" : sort, tag: t.dataset.tag }, { replace: true }); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      if (e.target.closest("[data-compose]")) openCompose();
    });

    renderTags();
    run();

    return {
      update(p) {
        sort = p.get("sort") === "new" ? "new" : "top";
        tag = p.get("tag") || "";
        root.querySelectorAll("[data-sort]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.sort === sort)));
        renderTags();
        run();
      },
      destroy() { refreshFeed = null; },
    };
  },
};

// ---------------------------------------------------------------- compose
export function openCompose() {
  if (composeOpen) return;
  const dlg = makeDialog("dialog compose", html`
    <form novalidate data-form>
      <div class="dialog-head">
        <div>
          <h2 class="dialog-title" id="compose-title">Share a find</h2>
          <p class="dialog-sub">Post something a person made or learned. Others can upvote it.</p>
        </div>
        <button type="button" class="btn btn--ghost btn--icon" data-close aria-label="Close">${icon("x")}</button>
      </div>
      <div class="dialog-body">
        <div class="form-error" data-server-error hidden role="alert"></div>
        <fieldset class="field" style="border:0;padding:0;margin:0">
          <legend class="field-label">What is it?</legend>
          <div class="kind-group">
            ${Object.entries(KINDS).map(([k, v], i) => html`<div class="kind-opt">
              <input type="radio" name="kind" id="kind-${k}" value="${k}" ${i === 0 ? html`checked` : ""}>
              <label for="kind-${k}"><b>${v.label}</b><span>${v.desc}</span></label>
            </div>`)}
          </div>
        </fieldset>
        <div class="field">
          <label class="field-label" for="c-title">Title <span class="counter" data-counter="title"></span></label>
          <input class="input" id="c-title" name="title" maxlength="140" autocomplete="off" aria-describedby="c-title-err" placeholder="Say what someone will get from it">
          <p class="field-error" id="c-title-err" data-err="title" hidden></p>
        </div>
        <div class="field">
          <label class="field-label" for="c-url">Link <span class="optional">Optional</span></label>
          <input class="input" id="c-url" name="url" type="url" inputmode="url" autocomplete="off" aria-describedby="c-url-err" placeholder="https://">
          <p class="field-error" id="c-url-err" data-err="url" hidden></p>
        </div>
        <div class="field">
          <label class="field-label" for="c-body">Why it's worth it <span class="counter" data-counter="body"></span></label>
          <textarea class="textarea" id="c-body" name="body" rows="5" maxlength="2100" aria-describedby="c-body-err" placeholder="What did you learn, and what would you tell someone starting out?"></textarea>
          <p class="field-error" id="c-body-err" data-err="body" hidden></p>
        </div>
        <div class="field">
          <label class="field-label" for="c-tags">Tags <span class="counter" data-counter="tags"></span></label>
          <div class="taginput" data-taginput>
            <input id="c-tags" autocomplete="off" placeholder="Type a tag, press Enter" aria-describedby="c-tags-help c-tags-err">
          </div>
          <p class="field-help" id="c-tags-help">Up to 5. Lowercase letters, numbers and dashes.</p>
          <p class="field-error" id="c-tags-err" data-err="tags" hidden></p>
        </div>
      </div>
      <div class="dialog-foot">
        <span class="foot-note">Posting as <b data-me>@guest</b></span>
        <button type="button" class="btn btn--ghost" data-close>Cancel</button>
        <button type="submit" class="btn btn--primary" data-submit>Post to community</button>
      </div>
    </form>`, "compose-title");

  const form = dlg.querySelector("[data-form]");
  const tagBox = dlg.querySelector("[data-taginput]");
  const tagInput = dlg.querySelector("#c-tags");
  const tags = [];
  const touched = new Set();
  let submitting = false;

  import("../store.js").then(({ state }) => { if (state.me) dlg.querySelector("[data-me]").textContent = "@" + state.me.handle; });

  function errors() {
    const e = {};
    const t = form.title.value.trim();
    const b = form.body.value.trim();
    const u = form.url.value.trim();
    if (t.length < RULES.title[0]) e.title = t.length ? `Add ${RULES.title[0] - t.length} more character${RULES.title[0] - t.length === 1 ? "" : "s"}. Titles need at least ${RULES.title[0]}.` : "Give it a title.";
    else if (t.length > RULES.title[1]) e.title = `Trim ${t.length - RULES.title[1]} characters. Titles can be up to ${RULES.title[1]}.`;
    if (b.length < RULES.body[0]) e.body = b.length ? `A bit more, please. At least ${RULES.body[0]} characters.` : "Tell people why it's worth their time.";
    else if (b.length > RULES.body[1]) e.body = `Trim ${b.length - RULES.body[1]} characters. The limit is 2,000.`;
    if (u && !isHttpUrl(u)) e.url = "Links need to start with http:// or https://";
    if (tags.length > RULES.tags) e.tags = "Use up to 5 tags.";
    return e;
  }

  function counter(name, len, [min, max]) {
    const c = dlg.querySelector(`[data-counter="${name}"]`);
    c.textContent = `${len}/${max}`;
    c.dataset.state = len > max ? "over" : len > 0 && len < min ? "under" : "ok";
  }

  function paint() {
    counter("title", form.title.value.trim().length, RULES.title);
    counter("body", form.body.value.trim().length, RULES.body);
    const tc = dlg.querySelector('[data-counter="tags"]');
    tc.textContent = `${tags.length}/5`;
    const e = errors();
    ["title", "url", "body", "tags"].forEach((f) => {
      const show = touched.has(f) && e[f];
      const el = dlg.querySelector(`[data-err="${f}"]`);
      el.hidden = !show;
      setHTML(el, show ? html`${icon("alert")}<span>${e[f]}</span>` : "");
      const input = f === "tags" ? tagInput : form[f];
      if (show) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
    });
    return e;
  }

  function renderTags() {
    tagBox.querySelectorAll(".tagpill").forEach((n) => n.remove());
    tags.forEach((t, i) => {
      const s = document.createElement("span");
      s.className = "tagpill";
      setHTML(s, html`#${t}<button type="button" data-rm="${i}" aria-label="Remove tag ${t}">${icon("x", "i-xs")}</button>`);
      tagBox.insertBefore(s, tagInput);
    });
    tagInput.placeholder = tags.length >= 5 ? "That's the max" : tags.length ? "Add another" : "Type a tag, press Enter";
    tagInput.disabled = tags.length >= 5;
    paint();
  }
  function addTag(raw) {
    const t = raw.trim().toLowerCase().replace(/^#/, "").replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
    if (!t || tags.includes(t)) return;
    if (tags.length >= 5) { touched.add("tags"); paint(); return; }
    tags.push(t);
    renderTags();
  }
  tagInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(tagInput.value); tagInput.value = ""; }
    else if (e.key === "Backspace" && !tagInput.value && tags.length) { tags.pop(); renderTags(); }
  });
  tagInput.addEventListener("blur", () => { if (tagInput.value.trim()) { addTag(tagInput.value); tagInput.value = ""; } });
  tagBox.addEventListener("click", (e) => {
    const rm = e.target.closest("[data-rm]");
    if (rm) { tags.splice(Number(rm.dataset.rm), 1); renderTags(); tagInput.focus(); return; }
    tagInput.focus();
  });

  form.addEventListener("input", (e) => { if (e.target.name && e.target.value.length > 2) touched.add(e.target.name); if (e.target.name === "kind") touched.add("url"); paint(); });
  form.addEventListener("focusout", (e) => { if (e.target.name && e.target.value) { touched.add(e.target.name); paint(); } });
  form.addEventListener("change", (e) => { if (e.target.name === "kind" && form.url.value) touched.add("url"); paint(); });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitting) return;
    ["title", "url", "body", "tags"].forEach((f) => touched.add(f));
    const errs = paint();
    const first = Object.keys(errs)[0];
    if (first) { (first === "tags" ? tagInput : form[first]).focus(); announce("Fix the highlighted fields to post."); return; }
    submitting = true;
    const btn = dlg.querySelector("[data-submit]");
    btn.disabled = true;
    setHTML(btn, html`<span class="spinner"></span>Posting…`);
    const serr = dlg.querySelector("[data-server-error]");
    serr.hidden = true;
    try {
      const post = await api.createPost({ kind: form.kind.value, title: form.title.value.trim(), url: form.url.value.trim() || undefined, body: form.body.value.trim(), tags });
      inst.close();
      toast("Posted to the community", { detail: post.title, action: { label: "View", run: () => navigate("community", { sort: "new" }) } });
      if (location.hash.startsWith("#/community")) {
        if (/sort=new/.test(location.hash)) refreshFeed?.();
        else navigate("community", { sort: "new" }, { replace: true });
      }
    } catch (err) {
      submitting = false;
      btn.disabled = false;
      btn.textContent = "Post to community";
      setHTML(serr, html`${icon("alert")}<div><b>${err.message}</b>${err.hint ? html`<small>${err.hint}</small>` : ""}</div>`);
      serr.hidden = false;
      serr.scrollIntoView({ block: "nearest" });
      const m = /title/i.test(err.message) ? "title" : /body/i.test(err.message) ? "body" : /link|url/i.test(err.message) ? "url" : /tag/i.test(err.message) ? "tags" : null;
      if (m) { const el = dlg.querySelector(`[data-err="${m}"]`); setHTML(el, html`${icon("alert")}<span>${err.message}</span>`); el.hidden = false; (m === "tags" ? tagInput : form[m]).setAttribute("aria-invalid", "true"); }
    }
  });

  const inst = openDialog(dlg, { initialFocus: "#c-title", onClose: () => { composeOpen = null; } });
  composeOpen = inst;
  dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", inst.close));
  paint();
}
