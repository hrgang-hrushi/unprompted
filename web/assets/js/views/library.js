// Library: collections sidebar (create/rename inline), status filter, inline notes,
// move between collections, delete with undo.
import { html, icon, setHTML, relTime, fullDate, storage, debounce } from "../util.js";
import { api } from "../api.js";
import { skeletonRows, emptyState, errorState, toast, errorToast, announce } from "../ui.js";
import { navigate, hrefFor } from "../router.js";
import { resourceCard, register } from "../cards.js";
import { setLibrary, markUnsaved, markSaved } from "../store.js";

const STATUSES = [["to-read", "To read"], ["in-progress", "In progress"], ["done", "Done"]];
const STATUS_LABEL = Object.fromEntries(STATUSES);

export default {
  mount(root, params) {
    let items = [];
    let serverCollections = [];
    let localCollections = storage.get("localCollections", []);
    let coll = params.get("c") || "";
    let status = params.get("status") || "";
    let filter = "";
    let editingNote = null;
    let renaming = null;
    let creating = false;
    let loaded = false;

    setHTML(root, html`
      <header class="page-head">
        <div>
          <h1 class="page-title">Library</h1>
          <p class="page-lede">Everything you kept, with your own notes. Reading it is still up to you.</p>
        </div>
      </header>
      <div class="lib" data-lib>
        <nav class="lib-side" aria-label="Collections" data-side></nav>
        <section class="lib-main" aria-label="Saved items">
          <div class="lib-tools" data-tools></div>
          <div data-list aria-live="polite">${skeletonRows(4)}</div>
        </section>
      </div>`);
    const side = root.querySelector("[data-side]");
    const tools = root.querySelector("[data-tools]");
    const list = root.querySelector("[data-list]");

    const allCollections = () => {
      const m = new Map();
      serverCollections.forEach((c) => m.set(c.name, 0));
      localCollections.forEach((n) => m.set(n, 0));
      if (!m.has("Inbox")) m.set("Inbox", 0);
      items.forEach((i) => m.set(i.collection, (m.get(i.collection) || 0) + 1));
      const arr = [...m].map(([name, count]) => ({ name, count }));
      return [arr.find((c) => c.name === "Inbox"), ...arr.filter((c) => c.name !== "Inbox").sort((a, b) => a.name.localeCompare(b.name))];
    };
    const inColl = (i) => !coll || i.collection === coll;
    const matchesText = (i) => {
      if (!filter) return true;
      const f = filter.toLowerCase();
      return [i.resource.title, i.resource.summary, i.note, i.resource.source, ...(i.resource.tags || [])].join(" ").toLowerCase().includes(f);
    };
    const visible = () => items.filter((i) => inColl(i) && matchesText(i) && (!status || i.status === status));

    function withFocus(fn) {
      const fk = document.activeElement?.closest?.("[data-fk]")?.dataset.fk;
      fn();
      if (fk) root.querySelector(`[data-fk="${CSS.escape(fk)}"]`)?.focus();
    }

    function renderSide() {
      const cols = allCollections();
      setHTML(side, html`
        <p class="lib-side-title">Collections</p>
        <ul class="coll-list">
          <li><a class="coll" href="${hrefFor("library", { status })}" data-fk="c-all" ${!coll ? html`aria-current="page"` : ""}>${icon("library", "i-sm")}<span class="coll-name">All items</span><span class="coll-count">${items.length}</span></a></li>
          ${cols.map((c) => renaming === c.name ? html`<li><form class="coll-edit" data-rename-form="${c.name}">
              <label class="sr-only" for="rename-input">Rename ${c.name}</label>
              <input id="rename-input" class="input" value="${c.name}" maxlength="40" required>
            </form></li>` : html`<li class="coll-row">
              <a class="coll" href="${hrefFor("library", { c: c.name, status })}" data-fk="c-${c.name}" ${coll === c.name ? html`aria-current="page"` : ""}>
                ${icon(c.name === "Inbox" ? "inbox" : "folder", "i-sm")}<span class="coll-name">${c.name}</span><span class="coll-count">${c.count}</span></a>
              ${c.name !== "Inbox" ? html`<button type="button" class="coll-rename" data-rename="${c.name}" aria-label="Rename ${c.name}">${icon("pencil", "i-xs")}</button>` : ""}
            </li>`)}
        </ul>
        ${creating ? html`<form class="coll-edit" data-create-form>
            <label class="sr-only" for="new-coll">New collection name</label>
            <input id="new-coll" class="input" placeholder="Name it, then press Enter" maxlength="40" required>
          </form>` : html`<button type="button" class="coll-new" data-create data-fk="c-new">${icon("plus", "i-sm")}New collection</button>`}`);
      const r = side.querySelector("[data-rename-form] input") || side.querySelector("[data-create-form] input");
      if (r) { r.focus(); r.select(); }
    }

    function renderTools() {
      const base = items.filter((i) => inColl(i) && matchesText(i));
      const n = (s) => base.filter((i) => i.status === s).length;
      setHTML(tools, html`
        <div class="lib-filter">
          ${icon("search", "i-sm")}
          <label class="sr-only" for="lib-filter">Filter your library</label>
          <input id="lib-filter" type="search" placeholder="Filter by title, note or tag" value="${filter}" data-fk="filter" autocomplete="off">
        </div>
        <div class="seg" role="radiogroup" aria-label="Status">
          <button type="button" role="radio" data-status="" data-fk="s-all" aria-checked="${!status ? "true" : "false"}">All <span class="seg-count">${base.length}</span></button>
          ${STATUSES.map(([s, l]) => html`<button type="button" role="radio" data-status="${s}" data-fk="s-${s}" aria-checked="${status === s ? "true" : "false"}">${l} <span class="seg-count">${n(s)}</span></button>`)}
        </div>`);
      tools.querySelector("#lib-filter").addEventListener("input", debounce((e) => { filter = e.target.value.trim(); withFocus(() => { renderTools(); renderList(); }); }, 120));
    }

    function noteTpl(i) {
      if (editingNote === i.id) {
        return html`<div class="note note--editing">
          <label class="sr-only" for="note-${i.id}">Note for ${i.resource.title}</label>
          <textarea id="note-${i.id}" class="textarea note-input" data-note-input="${i.id}" maxlength="2000" rows="3" placeholder="What's useful here? What did you try?">${i.note}</textarea>
          <div class="note-actions"><span class="muted">${navigator.platform.includes("Mac") ? "⌘" : "Ctrl"}+Enter to save, Esc to cancel</span>
            <button type="button" class="btn btn--sm btn--ghost" data-note-cancel="${i.id}">Cancel</button>
            <button type="button" class="btn btn--sm btn--primary" data-note-save="${i.id}">Save note</button></div>
        </div>`;
      }
      return i.note
        ? html`<button type="button" class="note note--view" data-note-edit="${i.id}" data-fk="n-${i.id}" aria-label="Edit note">${icon("pencil", "i-xs")}<span>${i.note}</span></button>`
        : html`<button type="button" class="note-add" data-note-edit="${i.id}" data-fk="n-${i.id}">${icon("plus", "i-xs")}Add a note</button>`;
    }

    function rowTpl(i, idx) {
      const cols = allCollections();
      return html`<li class="saved" data-id="${i.id}" data-status="${i.status}">
        ${resourceCard(i.resource, idx, { actions: false })}
        <div class="saved-tools">
          <div class="seg seg--sm status-seg" role="radiogroup" aria-label="Reading status for ${i.resource.title}">
            ${STATUSES.map(([s, l]) => html`<button type="button" role="radio" data-set-status="${s}" data-item="${i.id}" data-fk="st-${i.id}-${s}" aria-checked="${i.status === s ? "true" : "false"}">${s === "done" ? icon("check", "i-xs") : ""}${l}</button>`)}
          </div>
          <label class="move">
            <span class="sr-only">Move ${i.resource.title} to collection</span>
            ${icon("folder", "i-xs")}
            <select class="select select--sm" data-move="${i.id}" data-fk="mv-${i.id}">
              ${cols.map((c) => html`<option value="${c.name}" ${c.name === i.collection ? html`selected` : ""}>${c.name}</option>`)}
            </select>
          </label>
          <span class="saved-when muted">Saved <time datetime="${i.savedAt}" title="${fullDate(i.savedAt)}">${relTime(i.savedAt)}</time></span>
          <button type="button" class="act act--danger" data-delete="${i.id}" data-fk="del-${i.id}" aria-label="Delete ${i.resource.title} from library">${icon("trash")}</button>
        </div>
        ${noteTpl(i)}
      </li>`;
    }

    function renderList() {
      if (!loaded) return;
      const v = visible();
      if (!items.length) {
        setHTML(list, emptyState({
          icon: "bookmark", title: "Your library is empty",
          body: "Save anything worth keeping from Search, AI News or a distilled page. It'll wait here with your notes until you're ready.",
          actions: html`<a class="btn btn--primary" href="#/search">${icon("search", "i-sm")}Find something to read</a><a class="btn" href="#/news">Browse AI News</a>`,
        }));
        return;
      }
      if (!v.length) {
        const why = filter ? `Nothing matches “${filter}”` : status && coll ? `Nothing ${STATUS_LABEL[status].toLowerCase()} in ${coll}` : status ? `Nothing marked ${STATUS_LABEL[status].toLowerCase()}` : `${coll} is empty`;
        setHTML(list, emptyState({
          icon: coll && !status && !filter ? "folder" : "search", title: why,
          body: coll && !status && !filter ? "Move saved items here with the folder menu on any item." : "Clear the filters to see everything you've saved.",
          actions: html`<button type="button" class="btn" data-clear>Show all items</button>`,
        }));
        return;
      }
      setHTML(list, html`<ul class="saved-list">${v.map(rowTpl)}</ul>`);
      const ta = list.querySelector("[data-note-input]");
      if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }

    const renderAll = () => withFocus(() => { renderSide(); renderTools(); renderList(); });

    async function load() {
      try {
        const d = await api.library();
        items = d.items;
        serverCollections = d.collections;
        register(items.map((i) => i.resource));
        setLibrary(items);
        loaded = true;
        renderAll();
      } catch (err) {
        setHTML(list, errorState(err));
        list.querySelector("[data-retry]")?.addEventListener("click", () => { setHTML(list, skeletonRows(4)); load(); });
      }
    }

    async function patch(i, change, { successMsg } = {}) {
      const before = { collection: i.collection, note: i.note, status: i.status };
      Object.assign(i, change);
      renderAll();
      try {
        const updated = await api.updateSaved(i.id, change);
        Object.assign(i, updated);
        if (successMsg) toast(successMsg, { kind: "success", duration: 2600 });
      } catch (err) {
        Object.assign(i, before);
        renderAll();
        errorToast(err, "Couldn't update that item.");
      }
    }

    async function remove(i) {
      const idx = items.indexOf(i);
      items.splice(idx, 1);
      markUnsaved(i.resource.url);
      renderAll();
      announce(`Deleted ${i.resource.title}`);
      try {
        await api.deleteSaved(i.id);
        toast("Deleted from your library", {
          detail: i.resource.title,
          duration: 6000,
          action: {
            label: "Undo",
            run: async () => {
              try {
                let restored = await api.save(i.resource, { collection: i.collection, note: i.note });
                if (i.status !== "to-read") restored = await api.updateSaved(restored.id, { status: i.status });
                items.splice(Math.min(idx, items.length), 0, { ...restored, savedAt: i.savedAt });
                markSaved(i.resource.url, restored.id);
                renderAll();
                toast("Restored", { kind: "info", duration: 2000 });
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
      renaming = null;
      if (!to || to === from) { renderAll(); return; }
      if (allCollections().some((c) => c.name.toLowerCase() === to.toLowerCase())) {
        toast(`You already have a collection called ${to}`, { kind: "error", detail: "Pick a different name." });
        renaming = from; renderAll(); return;
      }
      const affected = items.filter((i) => i.collection === from);
      localCollections = localCollections.map((n) => (n === from ? to : n));
      serverCollections = serverCollections.map((c) => (c.name === from ? { ...c, name: to } : c));
      if (!affected.length && !localCollections.includes(to)) localCollections.push(to);
      storage.set("localCollections", localCollections);
      affected.forEach((i) => { i.collection = to; });
      if (coll === from) { coll = to; history.replaceState(null, "", hrefFor("library", { c: to, status })); }
      renderAll();
      try {
        await Promise.all(affected.map((i) => api.updateSaved(i.id, { collection: to })));
        toast(`Renamed to ${to}`, { duration: 2400 });
      } catch (err) {
        affected.forEach((i) => { i.collection = from; });
        renderAll();
        errorToast(err, "Couldn't rename that collection.");
      }
    }

    // ---- events
    root.addEventListener("click", (e) => {
      const t = e.target;
      const st = t.closest("[data-status]");
      if (st && tools.contains(st)) { navigate("library", { c: coll, status: st.dataset.status }, { replace: true }); return; }
      const ss = t.closest("[data-set-status]");
      if (ss) { const i = items.find((x) => x.id === ss.dataset.item); if (i && i.status !== ss.dataset.setStatus) patch(i, { status: ss.dataset.setStatus }); return; }
      const del = t.closest("[data-delete]");
      if (del) { const i = items.find((x) => x.id === del.dataset.delete); if (i) remove(i); return; }
      const ne = t.closest("[data-note-edit]");
      if (ne) { editingNote = ne.dataset.noteEdit; renderList(); return; }
      const nc = t.closest("[data-note-cancel]");
      if (nc) { editingNote = null; renderList(); root.querySelector(`[data-fk="n-${CSS.escape(nc.dataset.noteCancel)}"]`)?.focus(); return; }
      const ns = t.closest("[data-note-save]");
      if (ns) { saveNote(ns.dataset.noteSave); return; }
      if (t.closest("[data-rename]")) { renaming = t.closest("[data-rename]").dataset.rename; creating = false; renderSide(); return; }
      if (t.closest("[data-create]")) { creating = true; renaming = null; renderSide(); return; }
      if (t.closest("[data-clear]")) { filter = ""; navigate("library", {}, { replace: true }); renderAll(); }
    });

    function saveNote(id) {
      const i = items.find((x) => x.id === id);
      const ta = root.querySelector(`[data-note-input="${CSS.escape(id)}"]`);
      if (!i || !ta) return;
      const v = ta.value.trim();
      editingNote = null;
      if (v === i.note) { renderList(); return; }
      patch(i, { note: v }, { successMsg: v ? "Note saved" : "Note removed" });
      requestAnimationFrame(() => root.querySelector(`[data-fk="n-${CSS.escape(id)}"]`)?.focus());
    }

    root.addEventListener("keydown", (e) => {
      const ta = e.target.closest("[data-note-input]");
      if (ta) {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveNote(ta.dataset.noteInput); }
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); const id = ta.dataset.noteInput; editingNote = null; renderList(); root.querySelector(`[data-fk="n-${CSS.escape(id)}"]`)?.focus(); }
      }
      const edit = e.target.closest(".coll-edit input");
      if (edit && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); renaming = null; creating = false; renderSide(); }
    });
    root.addEventListener("change", (e) => {
      const mv = e.target.closest("[data-move]");
      if (mv) { const i = items.find((x) => x.id === mv.dataset.move); if (i) patch(i, { collection: mv.value }, { successMsg: `Moved to ${mv.value}` }); }
    });
    root.addEventListener("submit", (e) => {
      e.preventDefault();
      const rf = e.target.closest("[data-rename-form]");
      if (rf) { renameCollection(rf.dataset.renameForm, rf.querySelector("input").value); return; }
      const cf = e.target.closest("[data-create-form]");
      if (cf) {
        const name = cf.querySelector("input").value.trim();
        creating = false;
        if (!name) { renderSide(); return; }
        if (allCollections().some((c) => c.name.toLowerCase() === name.toLowerCase())) {
          toast(`${name} already exists`, { kind: "info", duration: 2400 });
        } else {
          localCollections.push(name);
          storage.set("localCollections", localCollections);
          toast(`Created ${name}`, { detail: "Move items into it with the folder menu.", duration: 3200 });
        }
        navigate("library", { c: name }, { replace: true });
        renderAll();
      }
    });
    side.addEventListener("focusout", (e) => {
      const f = e.target.closest(".coll-edit");
      if (!f) return;
      setTimeout(() => {
        if (side.contains(document.activeElement)) return;
        if (f.matches("[data-rename-form]")) renameCollection(f.dataset.renameForm, f.querySelector("input").value);
        else if (creating) { creating = false; renderSide(); }
      }, 0);
    });

    load();

    return {
      update(p) {
        coll = p.get("c") || "";
        status = p.get("status") || "";
        renderAll();
      },
    };
  },
};
