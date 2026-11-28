// Profile: name, handle, theme, single-key shortcuts. One quiet line of stats.
import { html, setHTML, plural } from "../util.js";
import { api, getMode } from "../api.js";
import { errorState, toast, announce } from "../ui.js";
import { setMe, on } from "../store.js";
import { getTheme, setTheme, THEME_LABELS } from "../theme.js";
import { singleKeys } from "../shortcuts.js";

function handleError(h) {
  if (!h) return "Pick a handle.";
  if (/[A-Z]/.test(h)) return "Use lowercase letters only.";
  if (/[^a-z0-9_]/.test(h)) return "Only letters, numbers and underscores.";
  if (h.length < 3) return "Handles need at least 3 characters.";
  if (h.length > 20) return "Handles can be up to 20 characters.";
  return "";
}

export default {
  mount(root) {
    let me = null;
    const offTheme = on("theme", () => paintTheme());
    setHTML(root, html`<div data-profile><div class="sk" style="height:56px;width:56px;border-radius:50%" aria-hidden="true"></div></div>`);
    const host = root.querySelector("[data-profile]");

    function paintTheme() {
      const t = getTheme();
      host.querySelectorAll("[data-theme-opt]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.themeOpt === t)));
    }

    function render() {
      const s = me.stats;
      setHTML(host, html`
        <div class="profile-head">
          <span class="avatar" aria-hidden="true">${me.initials}</span>
          <div>
            <h1 class="page-title" data-name>${me.name}</h1>
            <p class="profile-sub">@${me.handle}. ${plural(s.saved, "saved item")}, ${plural(s.posts, "post")}, ${plural(s.votesReceived, "upvote")} received.</p>
          </div>
        </div>
        <div class="settings">
          <section class="setting" aria-labelledby="set-you">
            <h2 class="sr-only" id="set-you">Name and handle</h2>
            <form class="setting-body" data-form novalidate>
              <div class="form-error" data-server-error hidden role="alert"></div>
              <div class="field">
                <label class="field-label" for="p-name">Name</label>
                <input class="input" id="p-name" name="name" maxlength="60" autocomplete="name" value="${me.name}" aria-describedby="p-name-err">
                <p class="field-error" id="p-name-err" data-err="name" hidden></p>
              </div>
              <div class="field">
                <label class="field-label" for="p-handle">Handle</label>
                <div class="handle-field"><span aria-hidden="true">@</span><input class="input" id="p-handle" name="handle" maxlength="24" autocomplete="username" spellcheck="false" autocapitalize="none" value="${me.handle}" aria-describedby="p-handle-help p-handle-err"></div>
                <p class="field-help" id="p-handle-help">3 to 20 lowercase letters, numbers or underscores.</p>
                <p class="field-error" id="p-handle-err" data-err="handle" hidden></p>
              </div>
              <div class="setting-actions"><button type="submit" class="btn btn--primary" data-save hidden>Save changes</button><button type="button" class="btn btn--plain" data-reset hidden>Discard</button></div>
            </form>
          </section>
          <section class="setting" aria-labelledby="set-look">
            <h2 class="setting-title" id="set-look">Theme</h2>
            <div class="pills" role="radiogroup" aria-labelledby="set-look">
              ${["system", "light", "dark"].map((t) => html`<button type="button" class="pill" role="radio" data-theme-opt="${t}" aria-checked="${getTheme() === t ? "true" : "false"}">${THEME_LABELS[t]}</button>`)}
            </div>
          </section>
          <section class="setting" aria-labelledby="set-keys">
            <h2 class="setting-title" id="set-keys">Keyboard</h2>
            <div class="switch-row">
              <button type="button" class="switch" role="switch" aria-labelledby="single-keys-label" data-single-keys aria-checked="${singleKeys.get() ? "true" : "false"}" aria-describedby="single-keys-help"><span class="switch-knob" aria-hidden="true"></span></button>
              <div><p class="switch-label" id="single-keys-label">Single-key shortcuts</p><p class="field-help" id="single-keys-help">Keys like / and g then n. Turn off if you use speech input. ${navigator.platform.includes("Mac") ? "⌘K" : "Ctrl+K"} always works.</p></div>
            </div>
            <p><button type="button" class="textbtn" data-action="shortcuts">See all shortcuts</button></p>
          </section>
          <section class="setting" aria-labelledby="set-data">
            <h2 class="setting-title" id="set-data">Your data</h2>
            <p class="about">Your library, posts and profile are plain JSON files in <code>data/</code> next to the app.${getMode() === "mock" ? " Right now you're on sample data kept in this browser tab." : ""}</p>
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
        const errs = { name: name ? (name.length > 60 ? "Names can be up to 60 characters." : "") : "Add a name.", handle: handleError(handle) };
        ["name", "handle"].forEach((f) => {
          const el = host.querySelector(`[data-err="${f}"]`);
          const show = touched.has(f) && errs[f];
          el.hidden = !show;
          el.textContent = show ? errs[f] : "";
          show ? form[f].setAttribute("aria-invalid", "true") : form[f].removeAttribute("aria-invalid");
        });
        const dirty = name !== me.name || handle !== me.handle;
        save.hidden = !dirty; reset.hidden = !dirty;
        save.disabled = !!errs.name || !!errs.handle;
        return errs;
      };
      form.addEventListener("input", (e) => { touched.add(e.target.name); check(); });
      reset.addEventListener("click", () => { form.name.value = me.name; form.handle.value = me.handle; touched.clear(); check(); host.querySelector("[data-server-error]").hidden = true; form.name.focus(); });
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        touched.add("name"); touched.add("handle");
        const errs = check();
        if (errs.name || errs.handle) { form[errs.name ? "name" : "handle"].focus(); return; }
        save.disabled = true;
        save.textContent = "Saving…";
        const serr = host.querySelector("[data-server-error]");
        serr.hidden = true;
        try {
          me = await api.updateMe({ name: form.name.value.trim(), handle: form.handle.value.trim() });
          setMe(me);
          render();
          toast("Profile updated", { duration: 2400 });
          announce("Profile updated");
          host.querySelector("#p-name")?.focus();
        } catch (err) {
          save.textContent = "Save changes";
          save.disabled = false;
          setHTML(serr, html`<b>${err.message}</b>${err.hint ? html`<small>${err.hint}</small>` : ""}`);
          serr.hidden = false;
          if (/handle/i.test(err.message)) form.handle.setAttribute("aria-invalid", "true");
        }
      });
    }

    host.addEventListener("click", (e) => {
      const sk = e.target.closest("[data-single-keys]");
      if (sk) {
        const v = sk.getAttribute("aria-checked") !== "true";
        singleKeys.set(v);
        sk.setAttribute("aria-checked", String(v));
        announce(v ? "Single-key shortcuts on" : "Single-key shortcuts off");
        return;
      }
      const t = e.target.closest("[data-theme-opt]");
      if (t) { setTheme(t.dataset.themeOpt); paintTheme(); }
    });

    async function load() {
      try { me = await api.me(); setMe(me); render(); }
      catch (err) {
        setHTML(host, html`<div class="page-head"><h1 class="page-title">Profile</h1></div>${errorState(err)}`);
        host.querySelector("[data-retry]")?.addEventListener("click", load);
      }
    }
    load();
    return { destroy() { offTheme(); } };
  },
};
