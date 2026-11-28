// Distill: paste a link, get a clean reading page. Title, a source line, key points as a
// short bullet summary, then the text. Outline and links stay out of the way.
import { html, icon, setHTML, isHttpUrl, domainOf, prefersReducedMotion, plural } from "../util.js";
import { api } from "../api.js";
import { errorState, announce } from "../ui.js";
import { navigate } from "../router.js";
import { saveButton, bindCardActions, register, cover, favicon } from "../cards.js";

const STAGES = ["Fetching the page…", "Cleaning it up…", "Pulling out key points…"];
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
    let token = 0;

    setHTML(root, html`<div data-stage></div>`);
    const stage = root.querySelector("[data-stage]");
    bindCardActions(root);

    const HELP = "Paste a link to an article, tutorial or docs page. It starts on its own.";
    function formTpl(value = "") {
      return html`<form class="searchfield" data-form novalidate>
        ${icon("link")}
        <label class="sr-only" for="distill-url">Page link</label>
        <input id="distill-url" name="url" type="url" inputmode="url" autocomplete="off" spellcheck="false" data-page-search
          placeholder="https://" value="${value}" aria-describedby="distill-help">
        <button class="btn btn--primary" type="submit">${icon("arrow-right", "i-sm")}<span class="btn-label">Read</span></button>
      </form>
      <p class="distill-help" id="distill-help" data-help>${HELP}</p>`;
    }

    function bindForm() {
      const form = stage.querySelector("[data-form]");
      if (!form) return;
      const input = form.url;
      const help = stage.querySelector("[data-help]");
      const fail = (msg) => { help.textContent = msg; help.dataset.state = "error"; input.setAttribute("aria-invalid", "true"); input.focus(); };
      const submit = () => {
        const v = input.value.trim();
        if (!v) return fail("Paste a link first. It should start with https://");
        const fixed = /^[\w-]+(\.[\w-]+)+(\/|$)/.test(v) && !/^https?:/i.test(v) ? "https://" + v : v;
        if (!isHttpUrl(fixed)) return fail("That isn't a web address. Paste a full link that starts with https://");
        navigate("distill", { url: fixed });
      };
      form.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
      input.addEventListener("input", () => { input.removeAttribute("aria-invalid"); help.dataset.state = ""; help.textContent = HELP; });
      input.addEventListener("paste", (e) => {
        const text = (e.clipboardData || window.clipboardData)?.getData("text")?.trim();
        if (text && isHttpUrl(text)) setTimeout(() => { input.value = text; submit(); }, 150);
      });
    }

    function renderIdle() {
      setHTML(stage, html`
        <div class="page-head"><h1 class="page-title">Read a clean version</h1></div>
        <p class="distill-intro">The words, the code and the key points of any page, without the clutter.</p>
        ${formTpl()}
        <div class="try distill-try">
          <h2>Try</h2>
          <ul>${EXAMPLES.map(([l, u]) => html`<li><a href="#/distill?url=${encodeURIComponent(u)}">${icon("distill", "i-sm")}${l}</a></li>`)}</ul>
        </div>`);
      bindForm();
    }

    function renderProgress(u, n) {
      setHTML(stage, html`
        <div class="progress" role="status">
          <p class="progress-host">${domainOf(u)}</p>
          <p class="progress-line"><span class="spinner" aria-hidden="true"></span>${STAGES[n]}</p>
          <div class="sk-block" aria-hidden="true">
            <div class="sk" style="height:30px;width:85%"></div><div class="sk sk-line" style="width:30%"></div>
            <div class="sk" style="height:96px;margin-top:16px;border-radius:16px"></div>
            <div class="sk sk-line"></div><div class="sk sk-line"></div><div class="sk sk-line" style="width:70%"></div>
          </div>
        </div>`);
    }

    async function run(u) {
      const my = ++token;
      clearInterval(stageTimer);
      let n = 0;
      renderProgress(u, n);
      stageTimer = setInterval(() => { if (n < STAGES.length - 1) { n++; const l = stage.querySelector(".progress-line"); if (l) l.lastChild.textContent = STAGES[n]; } }, 900);
      try {
        const d = await api.distill(u);
        if (my !== token) return;
        clearInterval(stageTimer);
        renderReader(d);
        announce(`${d.title}. ${d.readingMinutes} minute read.`);
      } catch (err) {
        if (my !== token) return;
        clearInterval(stageTimer);
        setHTML(stage, html`
          <div class="page-head"><h1 class="page-title">Read a clean version</h1></div>
          ${formTpl(u)}
          ${errorState(err)}`);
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
      const site = d.siteName || domainOf(d.url);

      setHTML(stage, html`
        <div class="reader-top">
          <button type="button" class="btn btn--plain btn--sm" data-new>${icon("arrow-left", "i-sm")}Another page</button>
          <div class="actions">
            ${saveButton(res)}
            <a class="act" href="${d.url}" target="_blank" rel="noopener noreferrer" aria-label="Open the original page" title="Open original">${icon("external")}</a>
          </div>
        </div>
        <article class="reader" aria-labelledby="reader-title">
          ${d.image ? cover({ image: d.image, url: d.url, title: d.title, type: "tutorial", meta: {} }, "cover--hero") : ""}
          <p class="reader-meta">${favicon(domainOf(d.url))}<span>${site}</span>${d.author ? html`<span>${d.author}</span>` : ""}<span>${d.readingMinutes} min read</span></p>
          <h1 class="reader-title" id="reader-title">${d.title}</h1>
          ${d.keyPoints?.length ? html`<section class="keypoints" aria-labelledby="kp-title">
            <h2 id="kp-title">${icon("check-circle", "i-sm")}Key points</h2>
            <ul>${d.keyPoints.map((k, n) => html`<li><button type="button" class="kp-item" data-kp="${n}">${k}</button></li>`)}</ul>
          </section>` : ""}
          ${ids.length ? html`<nav class="outline" aria-label="On this page">
            <details>
              <summary>On this page, ${plural(ids.length, "section")} ${icon("chevron-down", "i-xs")}</summary>
              <ol>${ids.map((h) => html`<li class="lvl-${h.level}"><button type="button" data-goto="${h.id}">${h.text}</button></li>`)}</ol>
            </details>
          </nav>` : ""}
          <div class="prose">${body}</div>
          ${d.links?.length ? html`<section class="reader-links" aria-labelledby="links-title">
            <h2 id="links-title">Links on this page</h2>
            <ul>${d.links.map((l) => html`<li><a href="${l.url}" target="_blank" rel="noopener noreferrer">${l.text}<span class="host">${domainOf(l.url)}</span></a></li>`)}</ul>
          </section>` : ""}
        </article>`);

      const scrollTo = (el) => { el?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" }); el?.focus({ preventScroll: true }); };
      stage.querySelector("[data-new]").addEventListener("click", () => navigate("distill"));
      stage.querySelectorAll("[data-kp]").forEach((b) => b.addEventListener("click", () => {
        const src = stage.querySelector("#kp-src-" + b.dataset.kp);
        if (!src) { scrollTo(stage.querySelector(".prose")); return; }
        scrollTo(src);
        src.classList.add("is-flash");
        clearTimeout(src._t); src._t = setTimeout(() => src.classList.remove("is-flash"), 1600);
      }));
      stage.querySelectorAll("[data-goto]").forEach((b) => b.addEventListener("click", () => scrollTo(stage.querySelector("#" + b.dataset.goto))));
      stage.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
        const code = d.blocks[Number(b.dataset.copy)].text;
        try { await navigator.clipboard.writeText(code); }
        catch {
          const ta = document.createElement("textarea"); ta.value = code; document.body.append(ta); ta.select();
          try { document.execCommand("copy"); } catch { /* ignore */ } ta.remove();
        }
        b.querySelector("span").textContent = "Copied";
        setTimeout(() => { b.querySelector("span").textContent = "Copy"; }, 1600);
      }));
    }

    if (url) run(url); else renderIdle();
    if (!url) requestAnimationFrame(() => stage.querySelector("#distill-url")?.focus());

    return {
      update(p) {
        const next = (p.get("url") || "").trim();
        if (next === url) return;
        url = next;
        window.scrollTo({ top: 0 });
        if (url) run(url); else { token++; clearInterval(stageTimer); renderIdle(); stage.querySelector("#distill-url")?.focus(); }
      },
      destroy() { token++; clearInterval(stageTimer); },
    };
  },
};
