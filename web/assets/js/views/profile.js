// Profile: edit name/handle, stats, theme, shortcuts, about.
import { html, icon, setHTML, avatarTint, isMac } from "../util.js";
import { api, getMode, isPublicMode } from "../api.js";
import { errorState, toast, announce } from "../ui.js";
import { setMe, state, on } from "../store.js";
import { getTheme, setTheme, THEME_LABELS } from "../theme.js";
import { singleKeys } from "../shortcuts.js";


function handleError(h) {
  if (!h) return "Pick a handle.";
  if (/[A-Z]/.test(h)) return "Use lowercase letters only.";
  if (/[^a-z0-9_]/.test(h)) return "Only letters, numbers and underscores.";
  if (h.length < 3) return `Add ${3 - h.length} more character${3 - h.length === 1 ? "" : "s"}. Handles need at least 3.`;
  if (h.length > 20) return "Handles can be up to 20 characters.";
  return "";
}

export default {
  mount(root) {
    let me = null;
    const offTheme = on("theme", () => paintTheme());

    setHTML(root, html`<div data-profile>
      <div class="profile-head" aria-hidden="true"><div class="sk" style="width:72px;height:72px;border-radius:50%"></div><div class="sk-lines" style="flex:1"><div class="sk" style="height:30px;width:220px"></div><div class="sk sk-line" style="width:160px"></div></div></div>
    </div>`);
    const host = root.querySelector("[data-profile]");

    function paintTheme() {
      const t = getTheme();
      host.querySelectorAll("[data-theme-opt]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.themeOpt === t)));
    }

    function render() {
      const joined = new Date(me.joinedAt).toLocaleDateString("en-US", { month: "long", year: "numeric" });
      setHTML(host, html`
        <header class="profile-head">
          <span class="avatar avatar--lg" style="--av:${avatarTint(me.handle)}" aria-hidden="true">${me.initials}</span>
          <div>
            <h1 class="page-title" data-name>${me.name}</h1>
            <p class="profile-sub"><span class="mono">@${me.handle}</span><span class="muted">Joined ${joined}</span></p>
          </div>
        </header>

        <ul class="stats" aria-label="Your activity">
          <li><span class="stat-label">Saved</span><b class="stat-num num">${me.stats.saved}</b>
            ${me.stats.saved ? html`<a class="section-link" href="#/library">Open library ${icon("arrow-right", "i-sm")}</a>` : html`<a class="section-link" href="#/search">Find something to keep ${icon("arrow-right", "i-sm")}</a>`}</li>
          <li><span class="stat-label">Posts</span><b class="stat-num num">${me.stats.posts}</b>
            ${me.stats.posts ? html`<a class="section-link" href="#/community">See community ${icon("arrow-right", "i-sm")}</a>` : html`<button type="button" class="section-link" data-first-post>Share your first find ${icon("arrow-right", "i-sm")}</button>`}</li>
          <li><span class="stat-label">Upvotes received</span><b class="stat-num num">${me.stats.votesReceived}</b>
            <span class="muted stat-note">${me.stats.votesReceived ? "From people who found your posts useful" : "Votes show up once people find your posts useful"}</span></li>
        </ul>

        <div class="settings">
          <section class="setting" aria-labelledby="set-you">
            <div class="setting-intro"><h2 class="setting-title" id="set-you">You</h2><p class="muted">Shown on your community posts.</p></div>
            <form class="setting-body" data-form novalidate>
              <div class="form-error" data-server-error hidden role="alert"></div>
              <div class="field">
                <label class="field-label" for="p-name">Display name</label>
                <input class="input" id="p-name" name="name" maxlength="60" autocomplete="name" value="${me.name}" aria-describedby="p-name-err">
                <p class="field-error" id="p-name-err" data-err="name" hidden></p>
              </div>
              <div class="field">
                <label class="field-label" for="p-handle">Handle</label>
                <div class="input-prefix"><span aria-hidden="true">@</span><input class="input" id="p-handle" name="handle" maxlength="24" autocomplete="username" spellcheck="false" autocapitalize="none" value="${me.handle}" aria-describedby="p-handle-help p-handle-err"></div>
                <p class="field-help" id="p-handle-help">3 to 20 characters: lowercase letters, numbers, underscores.</p>
                <p class="field-error" id="p-handle-err" data-err="handle" hidden></p>
              </div>
              <div class="setting-actions">
                <button type="submit" class="btn btn--ghost btn--quiet" data-save disabled>Save changes</button>
                <button type="button" class="btn btn--ghost" data-reset hidden>Discard</button>
              </div>
            </form>
          </section>

          <section class="setting" aria-labelledby="set-look">
            <div class="setting-intro"><h2 class="setting-title" id="set-look">Appearance</h2><p class="muted">Saved in this browser.</p></div>
            <div class="setting-body">
              <div class="theme-opts" role="radiogroup" aria-labelledby="set-look">
                ${["system", "light", "dark"].map((t) => html`<button type="button" role="radio" class="theme-opt" data-theme-opt="${t}" aria-checked="${getTheme() === t ? "true" : "false"}">
                  <span class="theme-swatch theme-swatch--${t}" aria-hidden="true"><i></i><i></i><i></i></span>
                  <span class="theme-name">${icon(t === "system" ? "monitor" : t === "light" ? "sun" : "moon", "i-sm")}${THEME_LABELS[t]}</span>
                </button>`)}
              </div>
            </div>
          </section>

          <section class="setting" aria-labelledby="set-keys">
            <div class="setting-intro"><h2 class="setting-title" id="set-keys">Keyboard</h2><p class="muted">Get around without the mouse.</p></div>
            <div class="setting-body">
              <p class="key-inline"><kbd>${isMac ? "⌘" : "Ctrl"}</kbd><kbd>K</kbd> opens commands, <kbd>/</kbd> jumps to search, <kbd>G</kbd> then a letter switches pages.</p>
              <div class="switch-row">
                <button type="button" class="switch" role="switch" aria-labelledby="single-keys-label" data-single-keys aria-checked="${singleKeys.get() ? "true" : "false"}" aria-describedby="single-keys-help"><span class="switch-knob" aria-hidden="true"></span></button>
                <div><p class="switch-label" id="single-keys-label">Single-key shortcuts</p><p class="field-help" id="single-keys-help">Turn off if you use speech input or keep hitting keys by accident. <kbd>${isMac ? "⌘" : "Ctrl"}</kbd><kbd>K</kbd> keeps working.</p></div>
              </div>
              <button type="button" class="btn" data-action="shortcuts">${icon("keyboard", "i-sm")}See all shortcuts</button>
            </div>
          </section>

          <section class="setting" aria-labelledby="set-about">
            ${isPublicMode() ? html`
            <div class="setting-intro"><h2 class="setting-title" id="set-about">About your data</h2><p class="muted">Saved in this browser only.</p></div>
            <div class="setting-body about">
              <p data-demo-note>This is a public demo. Your library, profile and posts are saved in this browser only.</p>
              <p class="muted">Clearing this site's data, or using another browser or device, starts you fresh. Connected to the Unprompted server${state.health?.version ? `, version ${state.health.version}` : ""}.</p>
            </div>` : html`
            <div class="setting-intro"><h2 class="setting-title" id="set-about">About your data</h2><p class="muted">Nothing leaves this computer except searches to public sources.</p></div>
            <div class="setting-body about">
              <p>Your library, posts and profile are stored as plain JSON files in <span class="mono">data/</span> next to the app. Open them in any editor.</p>
              <p class="muted">${getMode() === "mock" ? "Right now you're on built-in sample data, kept only for this browser tab." : `Connected to the Unprompted server${state.health?.version ? `, version ${state.health.version}` : ""}.`}</p>
            </div>`}
          </section>
        </div>`);
      bindForm();
    }

    function bindForm() {
      const form = host.querySelector("[data-form]");
      const save = host.querySelector("[data-save]");
      const reset = host.querySelector("[data-reset]");
      const touched = new Set();
      const check = () => {
        const name = form.name.value.trim();
        const handle = form.handle.value.trim();
        const errs = { name: name ? (name.length > 60 ? "Names can be up to 60 characters." : "") : "Add a display name.", handle: handleError(handle) };
        ["name", "handle"].forEach((f) => {
          const el = host.querySelector(`[data-err="${f}"]`);
          const show = touched.has(f) && errs[f];
          el.hidden = !show;
          setHTML(el, show ? html`${icon("alert")}<span>${errs[f]}</span>` : "");
          show ? form[f].setAttribute("aria-invalid", "true") : form[f].removeAttribute("aria-invalid");
        });
        const dirty = name !== me.name || handle !== me.handle;
        save.disabled = !dirty || !!errs.name || !!errs.handle;
        // Ghost until there's something to save, then the primary action.
        save.classList.toggle("btn--primary", dirty);
        save.classList.toggle("btn--ghost", !dirty);
        save.classList.toggle("btn--quiet", !dirty);
        reset.hidden = !dirty;
        return errs;
      };
      form.addEventListener("input", (e) => { touched.add(e.target.name); check(); });
      reset.addEventListener("click", () => { form.name.value = me.name; form.handle.value = me.handle; touched.clear(); check(); host.querySelector("[data-server-error]").hidden = true; });
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        touched.add("name"); touched.add("handle");
        const errs = check();
        if (errs.name || errs.handle) { form[errs.name ? "name" : "handle"].focus(); return; }
        save.disabled = true;
        setHTML(save, html`<span class="spinner"></span>Saving…`);
        const serr = host.querySelector("[data-server-error]");
        serr.hidden = true;
        try {
          me = await api.updateMe({ name: form.name.value.trim(), handle: form.handle.value.trim() });
          setMe(me);
          render();
          toast("Profile updated", { detail: `You're @${me.handle} now.`, duration: 3000 });
          announce("Profile updated");
          host.querySelector("[data-save]")?.focus();
        } catch (err) {
          save.textContent = "Save changes";
          save.disabled = false;
          setHTML(serr, html`${icon("alert")}<div><b>${err.message}</b>${err.hint ? html`<small>${err.hint}</small>` : ""}</div>`);
          serr.hidden = false;
          if (/handle/i.test(err.message)) form.handle.setAttribute("aria-invalid", "true");
        }
      });
    }

    host.addEventListener("click", (e) => {
      const sk = e.target.closest("[data-single-keys]");
      if (sk) {
        const on = sk.getAttribute("aria-checked") !== "true";
        singleKeys.set(on);
        sk.setAttribute("aria-checked", String(on));
        toast(on ? "Single-key shortcuts on" : "Single-key shortcuts off", { kind: "info", duration: 2200 });
        return;
      }
      if (e.target.closest("[data-first-post]")) { import("./community.js").then((m) => { location.hash = "#/community"; setTimeout(() => m.openCompose(), 80); }); return; }
      const t = e.target.closest("[data-theme-opt]");
      if (t) { setTheme(t.dataset.themeOpt); paintTheme(); }
    });

    async function load() {
      try {
        me = await api.me();
        setMe(me);
        render();
      } catch (err) {
        setHTML(host, html`<header class="page-head"><h1 class="page-title">Profile</h1></header>${errorState(err)}`);
        host.querySelector("[data-retry]")?.addEventListener("click", load);
      }
    }
    load();
    return { destroy() { offTheme(); } };
  },
};
