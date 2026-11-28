// Library: a plain list. Collections are text tabs; status is a word you click to cycle;
// everything else (move, note, delete) lives behind one "⋯" menu per item.
import { html, icon, setHTML, storage } from "../util.js";
import { api } from "../api.js";
import { skeletonRows, emptyState, errorState, toast, errorToast, announce, openMenu } from "../ui.js";
import { navigate, hrefFor } from "../router.js";
import { register, metaLine, cleanText } from "../cards.js";
import { setLibrary, markUnsaved, markSaved } from "../store.js";

const STATUSES = [["to-read", "To read"], ["in-progress", "Reading"], ["done", "Done"]];
const LABEL = Object.fromEntries(STATUSES);
const NEXT = { "to-read": "in-progress", "in-progress": "done", done: "to-read" };

export default {
  mount(root, params) {
    let items = [];
    let serverCollections = [];
    let localCollections = storage.get("localCollections", []);
    let coll = params.get("c") || "";
    let status = params.get("status") || "";
    let editingNote = null;
    let naming = null; // null | "new" | <collection being renamed>
    let loaded = false;

    setHTML(root, html`
      <div class="page-head"><h1 class="page-title">Library</h1></div>
      <div class="toolbar coll-tabs" data-tabs-row></div>
      <div data-naming></div>
      <h2 class="sr-only" id="lib-list-title" tabindex="-1">Saved items</h2>
      <div data-list>${skeletonRows(4)}</div>`);
    const tabsRow = root.querySelector("[data-tabs-row]");
    const namingEl = root.querySelector("[data-naming]");
    const list = root.querySelector("[data-list]");
    const listTitle = root.querySelector("#lib-list-title");

    const allCollections = () => {
      const m = new Map([["Inbox", 0]]);
      serverCollections.forEach((c) => m.set(c.name, m.get(c.name) || 0));
      localCollections.forEach((n) => m.set(n, m.get(n) || 0));
      items.forEach((i) => m.set(i.collection, (m.get(i.collection) || 0) + 1));
      const arr = [...m].map(([name, count]) => ({ name, count }));
      return [arr[0], ...arr.slice(1).sort((a, b) => a.name.localeCompare(b.name))];
    };
    const visible = () => items.filter((i) => (!coll || i.collection === coll) && (!status || i.status === status));

    function renderTabs() {
      tabsRow.hidden = loaded && !items.length && !localCollections.length; // nothing to filter yet
      const ae = document.activeElement;
      const refocus = tabsRow.contains(ae) ? (ae.dataset.c != null ? `[data-c="${CSS.escape(coll)}"]` : ae.matches("select") ? "select" : null) : null;
      setHTML(tabsRow, html`
        <nav class="ttabs" aria-label="Collections">
          <a class="ttab" href="${hrefFor("library", { status })}" data-c="" ${!coll ? html`aria-current="page"` : ""}>All<span class="count">${items.length}</span></a>
          ${allCollections().map((c) => html`<a class="ttab" href="${hrefFor("library", { c: c.name, status })}" data-c="${c.name}" ${coll === c.name ? html`aria-current="page"` : ""}>${c.name}<span class="count">${c.count}</span></a>`)}
          <button type="button" class="ttab" data-new-coll>${icon("plus", "i-xs")}New</button>
        </nav>
        <label class="textselect">Show:
          <select data-status-select>
            <option value="" ${!status ? html`selected` : ""}>All</option>
            ${STATUSES.map(([s, l]) => html`<option value="${s}" ${status === s ? html`selected` : ""}>${l}</option>`)}
          </select>
        </label>`);
      if (refocus) tabsRow.querySelector(refocus)?.focus();
    }

    function renderNaming() {
      if (!naming) { setHTML(namingEl, coll && coll !== "Inbox" ? html`<p class="page-note" style="margin-bottom:8px"><button type="button" class="textbtn" data-rename>Rename ${coll}</button></p>` : ""); return; }
      const isNew = naming === "new";
      setHTML(namingEl, html`<form class="coll-new-form" data-name-form>
        <label class="sr-only" for="coll-name">${isNew ? "New collection name" : `Rename ${naming}`}</label>
        <input id="coll-name" class="input" maxlength="40" required value="${isNew ? "" : naming}" placeholder="Collection name">
        <button class="btn btn--sm" type="submit">${isNew ? "Create" : "Rename"}</button>
        <button class="btn btn--plain btn--sm" type="button" data-name-cancel>Cancel</button>
      </form>`);
      const inp = namingEl.querySelector("input"); inp.focus(); inp.select();
    }

    function noteTpl(i) {
      if (editingNote === i.id) {
        return html`<div class="note-edit">
          <label class="sr-only" for="note-${i.id}">Note for ${i.resource.title}</label>
          <textarea id="note-${i.id}" class="textarea" data-note-input="${i.id}" maxlength="2000" rows="3" placeholder="What's useful here?">${i.note}</textarea>
          <div class="note-actions"><span class="muted">${navigator.platform.includes("Mac") ? "⌘" : "Ctrl"}+Enter to save</span>
            <button type="button" class="btn btn--plain btn--sm" data-note-cancel="${i.id}">Cancel</button>
            <button type="button" class="btn btn--primary btn--sm" data-note-save="${i.id}">Save note</button></div>
        </div>`;
      }
      // Notes stay collapsed: only shown when there is one. Add one from the ⋯ menu.
      return i.note ? html`<div class="note-line"><button type="button" class="note-text" data-note-edit="${i.id}" data-fk="n-${i.id}"><span class="sr-only">Edit note: </span>${i.note}</button></div>` : "";
    }

    function rowTpl(i, idx) {
      const r = i.resource;
      register([r]);
      const summary = cleanText(r.summary);
      return html`<article class="story" data-id="${i.id}" data-status="${i.status}" style="--i:${idx}" aria-labelledby="t-${i.id}">
        <div class="story-main">
          <h3 class="story-title" id="t-${i.id}"><a href="${r.url}" target="_blank" rel="noopener noreferrer">${r.title}</a></h3>
          ${summary ? html`<p class="story-sum">${summary}</p>` : ""}
          ${metaLine(r, [html`<button type="button" class="status-word" data-s="${i.status}" data-cycle="${i.id}" data-fk="st-${i.id}" aria-label="Status: ${LABEL[i.status]}. Change to ${LABEL[NEXT[i.status]]}">${LABEL[i.status]}</button>`])}
          ${noteTpl(i)}
        </div>
        <div class="story-actions">
          <button type="button" class="act" data-menu="${i.id}" data-fk="m-${i.id}" aria-haspopup="menu" aria-label="Options for ${r.title}">${icon("more")}</button>
        </div>
      </article>`;
    }

    function renderList() {
      if (!loaded) return;
      const v = visible();
      if (!items.length) {
        setHTML(list, emptyState({
          title: "Nothing saved yet",
          body: "Save anything worth keeping from News or Search. It waits here with your notes.",
          actions: html`<a class="btn btn--primary" href="#/">Browse news</a><a class="btn" href="#/search">Search</a>`,
        }));
        return;
      }
      if (!v.length) {
        setHTML(list, emptyState({
          title: status ? `Nothing marked ${LABEL[status].toLowerCase()}${coll ? ` in ${coll}` : ""}` : `${coll} is empty`,
          body: status ? "" : "Move items here from their ⋯ menu.",
          actions: html`<a class="textbtn" href="#/library">Show everything</a>`,
        }));
        return;
      }
      setHTML(list, html`<div class="feed">${v.map(rowTpl)}</div>`);
      const ta = list.querySelector("[data-note-input]");
      if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }

    function renderAll() {
      const fk = document.activeElement?.closest?.("[data-fk]")?.dataset.fk;
      renderTabs(); renderNaming(); renderList();
      if (fk) root.querySelector(`[data-fk="${CSS.escape(fk)}"]`)?.focus();
    }

    async function load() {
      try {
        const d = await api.library();
        items = d.items;
        serverCollections = d.collections;
        setLibrary(items);
        loaded = true;
        renderAll();
      } catch (err) {
        setHTML(list, errorState(err));
        list.querySelector("[data-retry]")?.addEventListener("click", () => { setHTML(list, skeletonRows(4)); load(); });
      }
    }

    async function patch(i, change, { msg } = {}) {
      const before = { collection: i.collection, note: i.note, status: i.status };
      Object.assign(i, change);
      renderAll();
      if (change.status) announce(`Marked ${LABEL[change.status].toLowerCase()}`);
      try {
        Object.assign(i, await api.updateSaved(i.id, change));
        if (msg) toast(msg, { duration: 2400 });
      } catch (err) {
        Object.assign(i, before);
        renderAll();
        errorToast(err, "Couldn't update that item.");
      }
    }

    async function remove(i) {
      const idx = items.indexOf(i);
      const rowIdx = visible().indexOf(i);
      items.splice(idx, 1);
      markUnsaved(i.resource.url);
      renderAll();
      const rows = [...list.querySelectorAll(".story")];
      ((rows[rowIdx] || rows[rowIdx - 1])?.querySelector(".story-title a") || listTitle).focus();
      try {
        await api.deleteSaved(i.id);
        toast("Deleted", {
          action: {
            label: "Undo",
            fallbackFocus: () => listTitle,
            run: async () => {
              try {
                // Restore exactly: same collection, note, status and original save time.
                let restored = await api.save(i.resource, { collection: i.collection, note: i.note, status: i.status, savedAt: i.savedAt });
                if (restored.status !== i.status) restored = await api.updateSaved(restored.id, { status: i.status });
                items.splice(Math.min(idx, items.length), 0, restored);
                markSaved(i.resource.url, restored.id);
                renderAll();
                root.querySelector(`.story[data-id="${CSS.escape(restored.id)}"] .story-title a`)?.focus();
              } catch (err) { errorToast(err, "Couldn't restore it."); }
            },
          },
        });
      } catch (err) {
        items.splice(idx, 0, i);
        markSaved(i.resource.url, i.id);
        renderAll();
        errorToast(err, "Couldn't delete that.");
      }
    }

    async function renameCollection(from, to) {
      to = to.trim();
      naming = null;
      if (!to || to === from) { renderAll(); return; }
      if (allCollections().some((c) => c.name.toLowerCase() === to.toLowerCase())) { toast(`${to} already exists`, { kind: "info" }); naming = from; renderNaming(); return; }
      const affected = items.filter((i) => i.collection === from);
      localCollections = localCollections.map((n) => (n === from ? to : n));
      serverCollections = serverCollections.map((c) => (c.name === from ? { ...c, name: to } : c));
      if (!affected.length && !localCollections.includes(to)) localCollections.push(to);
      storage.set("localCollections", localCollections);
      affected.forEach((i) => { i.collection = to; });
      coll = to;
      history.replaceState(null, "", hrefFor("library", { c: to, status }));
      renderAll();
      tabsRow.querySelector(`[data-c="${CSS.escape(to)}"]`)?.focus();
      try { await Promise.all(affected.map((i) => api.updateSaved(i.id, { collection: to }))); toast(`Renamed to ${to}`, { duration: 2400 }); }
      catch (err) { affected.forEach((i) => { i.collection = from; }); renderAll(); errorToast(err, "Couldn't rename that collection."); }
    }

    function itemMenu(btn, i) {
      openMenu(btn, [
        { heading: "Status" },
        ...STATUSES.map(([s, l]) => ({ label: l, checked: i.status === s, run: () => { if (i.status !== s) patch(i, { status: s }); } })),
        { sep: true },
        { heading: "Collection" },
        ...allCollections().map((c) => ({ label: c.name, checked: i.collection === c.name, run: () => { if (i.collection !== c.name) patch(i, { collection: c.name }, { msg: `Moved to ${c.name}` }); } })),
        { sep: true },
        { label: i.note ? "Edit note" : "Add note", icon: "pencil", run: () => { editingNote = i.id; renderList(); } },
        { label: "Delete", icon: "trash", run: () => remove(i) },
      ], { label: `Options for ${i.resource.title}` });
    }

    function saveNote(id) {
      const i = items.find((x) => x.id === id);
      const ta = root.querySelector(`[data-note-input="${CSS.escape(id)}"]`);
      if (!i || !ta) return;
      const v = ta.value.trim();
      editingNote = null;
      if (v !== i.note) patch(i, { note: v }, { msg: v ? "Note saved" : "Note removed" }); else renderList();
      requestAnimationFrame(() => (root.querySelector(`[data-fk="n-${CSS.escape(id)}"]`) || root.querySelector(`[data-fk="m-${CSS.escape(id)}"]`))?.focus());
    }

    root.addEventListener("click", (e) => {
      const t = e.target;
      const cy = t.closest("[data-cycle]");
      if (cy) { const i = items.find((x) => x.id === cy.dataset.cycle); if (i) patch(i, { status: NEXT[i.status] }); return; }
      const m = t.closest("[data-menu]");
      if (m) { const i = items.find((x) => x.id === m.dataset.menu); if (i) itemMenu(m, i); return; }
      const ne = t.closest("[data-note-edit]");
      if (ne) { editingNote = ne.dataset.noteEdit; renderList(); return; }
      const nc = t.closest("[data-note-cancel]");
      if (nc) { const id = nc.dataset.noteCancel; editingNote = null; renderList(); (root.querySelector(`[data-fk="n-${CSS.escape(id)}"]`) || root.querySelector(`[data-fk="m-${CSS.escape(id)}"]`))?.focus(); return; }
      const ns = t.closest("[data-note-save]");
      if (ns) { saveNote(ns.dataset.noteSave); return; }
      if (t.closest("[data-new-coll]")) { naming = "new"; renderNaming(); return; }
      if (t.closest("[data-rename]")) { naming = coll; renderNaming(); return; }
      if (t.closest("[data-name-cancel]")) { const was = naming; naming = null; renderNaming(); (was === "new" ? tabsRow.querySelector("[data-new-coll]") : namingEl.querySelector("[data-rename]"))?.focus(); }
    });
    root.addEventListener("keydown", (e) => {
      const ta = e.target.closest("[data-note-input]");
      if (ta && e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveNote(ta.dataset.noteInput); }
      if (ta && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); const id = ta.dataset.noteInput; editingNote = null; renderList(); (root.querySelector(`[data-fk="n-${CSS.escape(id)}"]`) || root.querySelector(`[data-fk="m-${CSS.escape(id)}"]`))?.focus(); }
      if (e.target.closest("[data-name-form]") && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); root.querySelector("[data-name-cancel]")?.click(); }
    });
    root.addEventListener("change", (e) => {
      if (e.target.matches("[data-status-select]")) navigate("library", { c: coll, status: e.target.value }, { replace: true });
    });
    root.addEventListener("submit", (e) => {
      const f = e.target.closest("[data-name-form]");
      if (!f) return;
      e.preventDefault();
      const name = f.querySelector("input").value.trim();
      if (naming !== "new") { renameCollection(naming, name); return; }
      naming = null;
      if (!name) { renderAll(); return; }
      if (!allCollections().some((c) => c.name.toLowerCase() === name.toLowerCase())) {
        localCollections.push(name);
        storage.set("localCollections", localCollections);
        toast(`Created ${name}`, { duration: 2400 });
      }
      navigate("library", { c: name }, { replace: true });
      tabsRow.querySelector(`[data-c="${CSS.escape(name)}"]`)?.focus();
    });

    load();

    return {
      update(p) {
        coll = p.get("c") || "";
        status = p.get("status") || "";
        naming = null;
        renderAll();
        if (loaded) announce(`${visible().length} ${visible().length === 1 ? "item" : "items"}`);
      },
    };
  },
};
