// Distill: paste a URL → staged progress → clean reader view with key points, outline,
// code blocks with copy, links, and save to library.
import { html, icon, setHTML, isHttpUrl, domainOf, relTime, fullDate, prefersReducedMotion, plural } from "../util.js";
import { api } from "../api.js";
import { errorState, announce } from "../ui.js";
import { navigate } from "../router.js";
import { saveButton, bindCardActions, register } from "../cards.js";

const STAGES = ["Fetching the page", "Cleaning it up", "Pulling out key points"];
const EXAMPLES = [
  ["React Server Components, explained", "https://dev.to/ellie/rsc-without-the-hype"],
  ["Evaluating a RAG pipeline", "https://eugeneyan.com/writing/rag-confident-nonsense/"],
];

function guessLang(code) {
  if (/<\/?[A-Za-z][^>]*>/.test(code) && /(return|=>|import)/.test(code)) return "JSX";
  if (/^\s*(def |from \S+ import|print\()/m.test(code) || (/^\s*import \w+\s*$/m.test(code) && !/;/.test(code))) return "Python";
  if (/\b(public|private) (static )?(class|void)\b/.test(code)) return "Java";
  if (/\b(const|let|function|=>|import)\b/.test(code)) return "JavaScript";
  if (/^\s*[$#] /m.test(code)) return "Shell";
  return "Code";
}

function toResource(d) {
  return {
    id: "distill-" + btoa(unescape(encodeURIComponent(d.url))).replace(/[^a-z0-9]/gi, "").slice(-16),
    type: "tutorial", typeLabel: "Tutorial", title: d.title, url: d.url, source: d.siteName || domainOf(d.url),
    summary: d.description || d.keyPoints?.[0] || "", author: d.author || "", publishedAt: null, tags: [], score: 0,
    meta: { readingMinutes: d.readingMinutes || 1, level: "Intermediate" },
  };
}

export default {
  mount(root, params) {
    let url = (params.get("url") || "").trim();
    let stageTimer = null;
    let spy = null;
    let token = 0;

    setHTML(root, html`<div data-stage></div>`);
    const stage = root.querySelector("[data-stage]");
    bindCardActions(root);

    function formTpl(value = "") {
      return html`<form class="bigfield distill-form" data-form novalidate>
        ${icon("link")}
        <label class="sr-only" for="distill-url">Page link</label>
        <input id="distill-url" name="url" type="url" inputmode="url" autocomplete="off" spellcheck="false" data-page-search
          placeholder="Paste a link to an article, tutorial or docs page" value="${value}" aria-describedby="distill-help">
        <button class="btn btn--primary" type="submit">${icon("distill", "i-sm")}<span class="btn-label">Distill</span></button>
      </form>
      <p class="distill-help" id="distill-help" data-help>Paste a link and it starts on its own. Works best on articles, tutorials and docs.</p>`;
    }

    function bindForm() {
      const form = stage.querySelector("[data-form]");
      if (!form) return;
      const input = form.url;
      const help = stage.querySelector("[data-help]");
      const submit = () => {
        const v = input.value.trim();
        if (!v) { input.focus(); help.textContent = "Paste a link first. It should start with https://"; help.dataset.state = "error"; return; }
        const fixed = /^[\w-]+(\.[\w-]+)+(\/|$)/.test(v) && !/^https?:/i.test(v) ? "https://" + v : v;
        if (!isHttpUrl(fixed)) { help.textContent = "That doesn't look like a web address. Paste a full link that starts with https://"; help.dataset.state = "error"; input.setAttribute("aria-invalid", "true"); input.focus(); return; }
        navigate("distill", { url: fixed });
      };
      form.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
      input.addEventListener("input", () => { input.removeAttribute("aria-invalid"); help.dataset.state = ""; help.textContent = "Paste a link and it starts on its own. Works best on articles, tutorials and docs."; });
      input.addEventListener("paste", (e) => {
        const text = (e.clipboardData || window.clipboardData)?.getData("text")?.trim();
        if (text && isHttpUrl(text)) {
          help.textContent = `Link detected. Distilling ${domainOf(text)}…`;
          help.dataset.state = "ok";
          setTimeout(() => { input.value = text; submit(); }, 250);
        }
      });
    }

    function renderIdle() {
      setHTML(stage, html`
        <header class="page-head distill-head">
          <div>
            <h1 class="page-title">Distill</h1>
            <p class="page-lede">Turn any article into a clean page you can actually read: the words, the code and the key points, minus the popups and sidebars.</p>
          </div>
        </header>
        ${formTpl()}
        <div class="distill-how">
          <ol class="how-steps">
            <li><b>We fetch the page</b><span>Straight from the site, like your browser would. Nothing is sent to an AI.</span></li>
            <li><b>Strip the clutter</b><span>Scripts, nav bars, footers and ads go. Headings, paragraphs, lists and code stay.</span></li>
            <li><b>Pull out the gist</b><span>The first sentences of the strongest paragraphs become key points. You decide if they're right.</span></li>
          </ol>
          <div class="how-try">
            <p class="muted">Try one</p>
            <ul>${EXAMPLES.map(([l, u]) => html`<li><button type="button" class="try-link" data-try="${u}">${icon("distill", "i-sm")}<span><b>${l}</b><span class="domain">${domainOf(u)}</span></span></button></li>`)}</ul>
          </div>
        </div>`);
      bindForm();
      stage.querySelectorAll("[data-try]").forEach((b) => b.addEventListener("click", () => navigate("distill", { url: b.dataset.try })));
    }

    function renderProgress(u, n) {
      setHTML(stage, html`
        <div class="distill-progress" role="status" aria-live="polite">
          <p class="muted progress-url"><span class="domain">${domainOf(u)}</span></p>
          <h1 class="progress-title">${STAGES[n]}…</h1>
          <ol class="progress-steps">
            ${STAGES.map((s, i) => html`<li data-state="${i < n ? "done" : i === n ? "active" : "todo"}">
              <span class="ps-mark">${i < n ? icon("check", "i-xs") : i === n ? html`<span class="spinner"></span>` : ""}</span>${s}</li>`)}
          </ol>
          <div class="progress-ghost" aria-hidden="true">
            <div class="sk" style="height:40px;width:80%"></div><div class="sk sk-line" style="width:40%"></div>
            <div class="sk" style="height:110px;margin-top:12px;border-radius:10px"></div>
            <div class="sk sk-line"></div><div class="sk sk-line"></div><div class="sk sk-line" style="width:70%"></div>
          </div>
        </div>`);
    }

    async function run(u) {
      const my = ++token;
      clearInterval(stageTimer);
      spy?.disconnect();
      let n = 0;
      renderProgress(u, n);
      stageTimer = setInterval(() => { if (n < STAGES.length - 1) { n++; renderProgress(u, n); } }, 850);
      try {
        const d = await api.distill(u);
        if (my !== token) return;
        clearInterval(stageTimer);
        renderReader(d);
        announce(`Distilled ${d.title}. ${d.readingMinutes} minute read.`);
      } catch (err) {
        if (my !== token) return;
        clearInterval(stageTimer);
        setHTML(stage, html`
          <header class="page-head distill-head"><div><h1 class="page-title">Distill</h1></div></header>
          ${formTpl(u)}
          <div class="distill-error">${errorState(err)}</div>`);
        bindForm();
        stage.querySelector("[data-retry]")?.addEventListener("click", () => run(u));
      }
    }

    function renderReader(d) {
      const res = toResource(d);
      register([res]);
      let hIndex = 0;
      const ids = [];
      const body = d.blocks.map((b, i, arr) => {
        if (b.kind === "h2" || b.kind === "h3") { const id = "sec-" + hIndex++; ids.push({ id, text: b.text, level: b.kind }); return html`<${b.kind === "h2" ? "h2" : "h3"} id="${id}" tabindex="-1">${b.text}</${b.kind === "h2" ? "h2" : "h3"}>`; }
        if (b.kind === "p") {
          const k = (d.keyPoints || []).findIndex((kp) => kp && b.text.includes(kp));
          if (k < 0) return html`<p>${b.text}</p>`;
          const at = b.text.indexOf(d.keyPoints[k]);
          const end = at + d.keyPoints[k].length;
          return html`<p>${b.text.slice(0, at)}<span class="kp-src" id="kp-src-${k}" tabindex="-1">${b.text.slice(at, end)}</span>${b.text.slice(end)}</p>`;
        }
        if (b.kind === "quote") return html`<blockquote><p>${b.text}</p></blockquote>`;
        if (b.kind === "code") return html`<figure class="code"><figcaption><span>${guessLang(b.text)}</span><button type="button" class="code-copy" data-copy="${i}" aria-label="Copy code">${icon("copy", "i-sm")}<span>Copy</span></button></figcaption><pre tabindex="0" aria-label="${guessLang(b.text)} code"><code>${b.text}</code></pre></figure>`;
        if (b.kind === "li") {
          const prev = arr[i - 1]?.kind === "li", next = arr[i + 1]?.kind === "li";
          return html`${prev ? "" : html`<ul>`}<li>${b.text}</li>${next ? "" : html`</ul>`}`;
        }
        return html`<p>${b.text}</p>`;
      });

      setHTML(stage, html`
        <div class="reader-bar">
          <button type="button" class="btn btn--ghost btn--sm" data-new>${icon("arrow-left", "i-sm")}Distill another page</button>
          <div class="reader-actions">
            ${saveButton(res)}
            <a class="act" href="${d.url}" target="_blank" rel="noopener noreferrer" aria-label="Open the original page">${icon("external")}<span class="act-label" aria-hidden="true">Original</span></a>
          </div>
        </div>
        <article class="reader" aria-labelledby="reader-title">
          <header class="reader-head">
            <p class="reader-site"><span class="reader-favicon" aria-hidden="true">${(d.siteName || domainOf(d.url)).slice(0, 1).toUpperCase()}</span>${d.siteName || domainOf(d.url)}<span class="domain muted">${domainOf(d.url)}</span></p>
            <h1 class="reader-title" id="reader-title">${d.title}</h1>
            ${d.description ? html`<p class="reader-dek">${d.description}</p>` : ""}
            <p class="reader-meta">
              ${d.author ? html`<span>By <b>${d.author}</b></span>` : ""}
              <span class="metric">${icon("clock", "i-sm")}${d.readingMinutes} min read</span>
              <span>${(d.wordCount || 0).toLocaleString()} words</span>
              <span>Distilled <time datetime="${d.fetchedAt}" title="${fullDate(d.fetchedAt)}">${relTime(d.fetchedAt)}</time></span>
            </p>
          </header>

            <nav class="outline" aria-label="On this page">
              <details class="outline-details" open>
                <summary>On this page<span class="muted">${plural(ids.length, "section")}</span></summary>
                <ol>${ids.map((h) => html`<li class="lvl-${h.level}"><button type="button" data-goto="${h.id}">${h.text}</button></li>`)}</ol>
              </details>
            </nav>
            <div class="reader-main">
              ${d.keyPoints?.length ? html`<aside class="keypoints" aria-labelledby="kp-title">
                <h2 class="kp-title" id="kp-title">Key points</h2>
                <ul>${d.keyPoints.map((k, n) => html`<li style="--n:${n}"><button type="button" class="kp-item" data-kp="${n}" ><span class="kp-text">${k}</span></button></li>`)}</ul>
                <p class="kp-note">Pulled from the page's own sentences. Select one to see it in context.</p>
              </aside>` : ""}
              <div class="prose">${body}</div>
              ${d.links?.length ? html`<section class="reader-links" aria-labelledby="links-title">
                <h2 id="links-title">Links from this page</h2>
                <ul>${d.links.map((l) => html`<li><a href="${l.url}" target="_blank" rel="noopener noreferrer">${icon("external", "i-sm")}<span><b>${l.text}</b><span class="domain">${domainOf(l.url)}</span></span></a></li>`)}</ul>
              </section>` : ""}
            </div>
        </article>`);

      stage.querySelector("[data-new]").addEventListener("click", () => navigate("distill"));
      // Signature moment: key points get highlighted in turn as the reader appears.
      requestAnimationFrame(() => stage.querySelector(".keypoints")?.classList.add("is-marked"));
      stage.querySelectorAll("[data-kp]").forEach((b) => b.addEventListener("click", () => {
        const src = stage.querySelector("#kp-src-" + b.dataset.kp);
        if (!src) { stage.querySelector(".prose")?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" }); return; }
        src.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
        src.focus({ preventScroll: true });
        src.classList.remove("is-flash"); void src.offsetWidth; src.classList.add("is-flash");
        clearTimeout(src._flashT); src._flashT = setTimeout(() => src.classList.remove("is-flash"), 2000);
      }));
      stage.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
        const code = d.blocks[Number(b.dataset.copy)].text;
        try { await navigator.clipboard.writeText(code); }
        catch {
          const ta = document.createElement("textarea"); ta.value = code; document.body.append(ta); ta.select();
          try { document.execCommand("copy"); } catch { /* ignore */ } ta.remove();
        }
        b.classList.add("is-copied");
        b.querySelector("span").textContent = "Copied";
        b.querySelector("use").setAttribute("href", "#i-check");
        setTimeout(() => { b.classList.remove("is-copied"); b.querySelector("span").textContent = "Copy"; b.querySelector("use").setAttribute("href", "#i-copy"); }, 1600);
      }));
      stage.querySelectorAll("[data-goto]").forEach((b) => b.addEventListener("click", () => {
        const t = stage.querySelector("#" + b.dataset.goto);
        t?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
        t?.focus({ preventScroll: true });
      }));
      if (window.matchMedia("(max-width: 960px)").matches) stage.querySelector(".outline-details")?.removeAttribute("open");

      // scroll-spy
      const links = new Map([...stage.querySelectorAll("[data-goto]")].map((b) => [b.dataset.goto, b]));
      const setActive = (id) => links.forEach((b, k) => (k === id ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
      if (ids[0]) setActive(ids[0].id);
      const heads = ids.map((h) => stage.querySelector("#" + h.id)).filter(Boolean);
      let ticking = false;
      const onScroll = () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          ticking = false;
          const line = 140;
          let cur = heads[0];
          for (const h of heads) { if (h.getBoundingClientRect().top <= line) cur = h; else break; }
          if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = heads[heads.length - 1];
          if (cur) setActive(cur.id);
        });
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      spy = { disconnect: () => window.removeEventListener("scroll", onScroll) };
    }

    if (url) run(url); else renderIdle();
    if (!url) requestAnimationFrame(() => stage.querySelector("#distill-url")?.focus());

    return {
      update(p) {
        const next = (p.get("url") || "").trim();
        if (next === url) return;
        url = next;
        window.scrollTo({ top: 0 });
        if (url) run(url); else { token++; clearInterval(stageTimer); spy?.disconnect(); renderIdle(); stage.querySelector("#distill-url")?.focus(); }
      },
      destroy() { token++; clearInterval(stageTimer); spy?.disconnect(); },
    };
  },
};
