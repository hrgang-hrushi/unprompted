// Community: top/new, tag filter, optimistic upvotes, compose dialog with live validation.
import { html, icon, setHTML, relTime, fullDate, isHttpUrl, domainOf } from "../util.js";
import { chip, hueOf } from "../cards.js";
import { api } from "../api.js";
import { loader, emptyState, skeletonRows, makeDialog, openDialog, toast, errorToast, announce } from "../ui.js";
import { navigate } from "../router.js";

const KINDS = {
  resource: { label: "Resource", desc: "A human-written link worth reading", icon: "link" },
  discovery: { label: "Discovery", desc: "Something you learned the hard way", icon: "beaker" },
  improvement: { label: "Improvement", desc: "How you fixed or rewrote AI code", icon: "pencil" },
};
const RULES = { title: [4, 120], body: [10, 2000], tags: 5 };

let refreshFeed = null;
let composeOpen = null;

const KIND_HUE = { resource: "blue", discovery: "teal", improvement: "violet" };

function postTpl(p, i) {
  const k = KINDS[p.kind] || KINDS.resource;
  return html`<article class="card card--post" id="${p.id}" style="--i:${i}" aria-labelledby="pt-${p.id}">
    <div class="card-body">
      <p class="src"><span class="avatar-sm" style="--h:${hueOf(p.author.handle)}" aria-hidden="true">${p.author.initials}</span><span class="src-name">${p.author.name}</span><span class="src-handle">@${p.author.handle}</span><span class="src-time"><time datetime="${p.createdAt}" title="${fullDate(p.createdAt)}">${relTime(p.createdAt)}</time></span></p>
      <h3 class="card-title" id="pt-${p.id}">${p.url ? html`<a href="${p.url}" target="_blank" rel="noopener noreferrer">${p.title}</a>` : p.title}</h3>
      <p class="card-sum">${p.body}</p>
      <div class="card-foot">
        ${chip(k.label, KIND_HUE[p.kind] || "blue")}
        <span class="facts">${p.tags.slice(0, 3).map((t) => html`<span>#${t}</span>`)}${p.url ? html`<span class="fact">${icon("link", "i-xs")}${domainOf(p.url)}</span>` : ""}</span>
        <span class="card-actions"><button type="button" class="vote" data-vote="${p.id}" aria-pressed="${p.votedByMe ? "true" : "false"}" aria-label="${p.votedByMe ? "Remove your upvote" : "Upvote"}: ${p.title}, ${p.votes} ${p.votes === 1 ? "vote" : "votes"}">${icon("vote")}<span data-count="${p.id}" aria-hidden="true">${p.votes}</span></button></span>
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
      <div class="page-head">
        <h1 class="page-title">Community</h1>
        <button type="button" class="btn btn--primary btn--sm" data-compose>${icon("plus", "i-sm")}Share</button>
      </div>
      <div class="comm-tools">
        <div class="ttabs" role="radiogroup" aria-label="Sort posts">
          <button type="button" class="ttab" role="radio" data-sort="top" aria-checked="${sort === "top" ? "true" : "false"}">Top</button>
          <button type="button" class="ttab" role="radio" data-sort="new" aria-checked="${sort === "new" ? "true" : "false"}">New</button>
        </div>
        <label class="textselect">Tag: <select data-tag-select></select></label>
      </div>
      <h2 class="sr-only" id="posts-title">Posts</h2>
      <div data-feed></div>`);
    const feed = root.querySelector("[data-feed]");
    const tagSel = root.querySelector("[data-tag-select]");
    bindVotes();

    const renderTags = () => setHTML(tagSel, html`<option value="" ${!tag ? html`selected` : ""}>All</option>${tags.map((t) => html`<option value="${t.name}" ${t.name === tag ? html`selected` : ""}>${t.name} (${t.count})</option>`)}`);

    const run = loader(feed, {
      skeleton: skeletonRows(5, { thumb: false }),
      fetch: () => api.community({ sort, tag }),
      isEmpty: (d) => { tags = d.tags; renderTags(); return !d.posts.length; },
      announceEmpty: "No posts",
      empty: () => emptyState({
        title: tag ? `No posts tagged ${tag} yet` : "No posts yet",
        body: "Share one thing you learned from a person, not a prompt.",
        actions: html`<button type="button" class="btn btn--primary btn--sm" data-compose>Share</button>${tag ? html`<button type="button" class="textbtn" data-clear-tag>Show all tags</button>` : ""}`,
      }),
      render: (d) => {
        posts = d.posts;
        setHTML(feed, html`<div class="feed">${posts.map(postTpl)}</div>`);
        announce(`${sort === "new" ? "Newest first" : "Top posts"}${tag ? `, tagged ${tag}` : ""}. ${posts.length} ${posts.length === 1 ? "post" : "posts"}.`);
      },
    });
    refreshFeed = run;

    function bindVotes() {
      root.addEventListener("click", (e) => {
        const v = e.target.closest("[data-vote]");
        if (v) { vote(v.dataset.vote, v); return; }
        const s = e.target.closest("[data-sort]");
        if (s) { navigate("community", { sort: s.dataset.sort === "top" ? "" : s.dataset.sort, tag }, { replace: true }); return; }
        if (e.target.closest("[data-clear-tag]")) { navigate("community", { sort: sort === "top" ? "" : sort }, { replace: true }); return; }
        if (e.target.closest("[data-compose]")) openCompose();
      });
      root.addEventListener("change", (e) => {
        if (e.target.matches("[data-tag-select]")) navigate("community", { sort: sort === "top" ? "" : sort, tag: e.target.value }, { replace: true });
      });
    }

    async function vote(id, btn) {
      const p = posts.find((x) => x.id === id);
      if (!p) return;
      const before = { votes: p.votes, votedByMe: p.votedByMe };
      p.votedByMe = !p.votedByMe;
      p.votes += p.votedByMe ? 1 : -1;
      paint(p, btn);
      announce(p.votedByMe ? `Upvoted. ${p.votes} votes.` : `Upvote removed. ${p.votes} votes.`);
      try {
        const r = await api.vote(id);
        p.votes = r.votes; p.votedByMe = r.votedByMe;
        paint(p, btn);
      } catch (err) {
        Object.assign(p, before);
        paint(p, btn);
        errorToast(err, "Your vote didn't go through.");
      }
    }
    function paint(p, btn) {
      btn.setAttribute("aria-pressed", String(p.votedByMe));
      btn.setAttribute("aria-label", `${p.votedByMe ? "Remove your upvote" : "Upvote"}: ${p.title}, ${p.votes} ${p.votes === 1 ? "vote" : "votes"}`);
      const c = btn.querySelector("[data-count]");
      if (c) c.textContent = p.votes;
    }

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
          <h2 class="dialog-title" id="compose-title">Share with the community</h2>
          <p class="dialog-sub">Something a person made or that you learned by hand.</p>
        </div>
        <button type="button" class="close-btn" data-close aria-label="Close">${icon("x")}</button>
      </div>
      <div class="dialog-body">
        <div class="form-error" data-server-error hidden role="alert"></div>
        <fieldset class="field" style="border:0;padding:0;margin:0">
          <legend class="field-label">Type</legend>
          <div class="pills kind-pills">
            ${Object.entries(KINDS).map(([k, v], i) => html`<label class="pill kind-pill"><input class="sr-only" type="radio" name="kind" value="${k}" ${i === 0 ? html`checked` : ""}>${v.label}</label>`)}
          </div>
          <p class="field-help" data-kind-help>${KINDS.resource.desc}</p>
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
        <button type="button" class="btn btn--plain" data-close>Cancel</button>
        <button type="submit" class="btn btn--primary" data-submit>Post</button>
      </div>
    </form>`, "compose-title");

  const form = dlg.querySelector("[data-form]");
  const tagBox = dlg.querySelector("[data-taginput]");
  const tagInput = dlg.querySelector("#c-tags");
  const tags = [];
  const touched = new Set();
  let submitting = false;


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
      setHTML(el, show ? e[f] : "");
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
  form.addEventListener("change", (e) => {
    if (e.target.name === "kind") dlg.querySelector("[data-kind-help]").textContent = KINDS[e.target.value].desc;
    if (e.target.name === "kind" && form.url.value) touched.add("url");
    paint();
  });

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
      toast("Posted", { detail: post.title, action: { label: "View", run: () => navigate("community", { sort: "new" }) } });
      if (location.hash.startsWith("#/community")) {
        if (/sort=new/.test(location.hash)) refreshFeed?.();
        else navigate("community", { sort: "new" }, { replace: true });
      }
    } catch (err) {
      submitting = false;
      btn.disabled = false;
      btn.textContent = "Post";
      setHTML(serr, html`<b>${err.message}</b>${err.hint ? html`<small>${err.hint}</small>` : ""}`);
      serr.hidden = false;
      serr.scrollIntoView({ block: "nearest" });
      const m = /title/i.test(err.message) ? "title" : /body/i.test(err.message) ? "body" : /link|url/i.test(err.message) ? "url" : /tag/i.test(err.message) ? "tags" : null;
      if (m) { const el = dlg.querySelector(`[data-err="${m}"]`); setHTML(el, err.message); el.hidden = false; (m === "tags" ? tagInput : form[m]).setAttribute("aria-invalid", "true"); }
    }
  });

  const inst = openDialog(dlg, { initialFocus: "#c-title", onClose: () => { composeOpen = null; } });
  composeOpen = inst;
  dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", inst.close));
  paint();
}
