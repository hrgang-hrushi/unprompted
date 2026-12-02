// Library: collections sidebar (create/rename inline), status filter, inline notes,
// move between collections, delete with undo. Row controls appear on hover/focus on
// desktop and live behind a "⋯" sheet on narrow screens.
import { html, icon, setHTML, relTime, fullDate, storage, debounce } from "../util.js";
import { api, isPublicMode } from "../api.js";
import { skeletonRows, emptyState, errorState, toast, errorToast, announce, makeDialog, openDialog } from "../ui.js";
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
    let sheet = null;

    setHTML(root, html`
      <header class="page-head">
        <div>
          <h1 class="page-title">Library</h1>
          <p class="page-lede">Everything you kept, with your own notes. Reading it is still up to you.</p>
        </div>
      </header>
      <div class="lib" data-lib>
        <nav class="lib-side" aria-label="Collections" data-side>
          <div class="side-skel" aria-hidden="true">${[70, 55, 62, 48].map((w) => html`<div class="sk sk-line" style="width:${w}%"></div>`)}</div>
        </nav>
        <section class="lib-main" aria-labelledby="lib-list-title">
          <h2 class="sr-only" id="lib-list-title" tabindex="-1">Saved items</h2>
          <div class="lib-tools" data-tools></div>
          <div data-list>${skeletonRows(4)}</div>
        </section>
      </div>`);
    const side = root.querySelector("[data-side]");
    const tools = root.querySelector("[data-tools]");
    const list = root.querySelector("[data-list]");
    const listTitle = root.querySelector("#lib-list-title");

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
              ${c.name !== "Inbox" ? html`<button type="button" class="coll-rename" data-rename="${c.name}" data-fk="r-${c.name}" aria-label="Rename ${c.name}">${icon("pencil", "i-xs")}</button>` : ""}
            </li>`)}
        </ul>
        ${creating ? html`<form class="coll-edit" data-create-form>
            <label class="sr-only" for="new-coll">New collection name</label>
            <input id="new-coll" class="input" placeholder="Name it, then press Enter" maxlength="40" required>
          </form>` : html`<button type="button" class="coll-new" data-create data-fk="c-new">${icon("plus", "i-sm")}<span class="coll-new-label">New collection</span></button>`}`);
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
        <div class="seg" role="radiogroup" aria-label="Show status">
          <button type="button" role="radio" data-status="" data-fk="s-all" aria-checked="${!status ? "true" : "false"}">All <span class="seg-count">${base.length}</span></button>
          ${STATUSES.map(([s, l]) => html`<button type="button" role="radio" data-status="${s}" data-fk="s-${s}" aria-checked="${status === s ? "true" : "false"}">${l} <span class="seg-count">${n(s)}</span></button>`)}
        </div>`);
      tools.querySelector("#lib-filter").addEventListener("input", debounce((e) => {
        filter = e.target.value.trim();
        withFocus(() => { renderTools(); renderList(); });
        announce(`${visible().length} ${visible().length === 1 ? "item" : "items"} shown`);
      }, 200));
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
        ? html`<button type="button" class="note note--view" data-note-edit="${i.id}" data-fk="n-${i.id}"><span class="sr-only">Edit note: </span><span class="note-text">${i.note}</span>${icon("pencil", "i-xs note-pencil")}</button>`
        : html`<button type="button" class="note-add" data-note-edit="${i.id}" data-fk="n-${i.id}">${icon("plus", "i-xs")}Add a note</button>`;
    }

    function rowTpl(i, idx) {
      const cols = allCollections();
      return html`<li class="saved" data-id="${i.id}" data-status="${i.status}">
        ${resourceCard(i.resource, idx, { actions: false, thumbs: "all" })}
        <div class="saved-foot">
          <span class="status-pill" data-s="${i.status}"><i aria-hidden="true"></i>${STATUS_LABEL[i.status]}</span>
          <span class="saved-where">${icon("folder", "i-xs")}${i.collection}</span>
          <span class="saved-when">Saved <time datetime="${i.savedAt}" title="${fullDate(i.savedAt)}">${relTime(i.savedAt)}</time></span>
          <div class="saved-tools">
            <div class="seg seg--sm status-seg" role="radiogroup" aria-label="Reading status for ${i.resource.title}">
              ${STATUSES.map(([s, l]) => html`<button type="button" role="radio" data-set-status="${s}" data-item="${i.id}" data-fk="st-${i.id}-${s}" aria-checked="${i.status === s ? "true" : "false"}">${l}</button>`)}
            </div>
            <label class="move">
              <span class="sr-only">Move ${i.resource.title} to collection</span>
              <select class="select select--sm" data-move="${i.id}" data-fk="mv-${i.id}">
                ${cols.map((c) => html`<option value="${c.name}" ${c.name === i.collection ? html`selected` : ""}>${c.name}</option>`)}
              </select>
            </label>
            <button type="button" class="act act--danger" data-delete="${i.id}" data-fk="del-${i.id}" aria-label="Delete ${i.resource.title} from library">${icon("trash")}</button>
          </div>
          <button type="button" class="act saved-more" data-more="${i.id}" data-fk="more-${i.id}" aria-haspopup="dialog" aria-label="Options for ${i.resource.title}">${icon("more")}</button>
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
          body: html`Save anything worth keeping from Search, AI News or a distilled page. It'll wait here with your notes until you're ready.${isPublicMode() ? html`<br><span data-demo-note>This is a public demo. Your library, profile and posts are saved in this browser only.</span>` : ""}`,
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
        announce(`${items.length} saved ${items.length === 1 ? "item" : "items"}`);
      } catch (err) {
        setHTML(side, "");
        setHTML(list, errorState(err));
        list.querySelector("[data-retry]")?.addEventListener("click", () => { setHTML(list, skeletonRows(4)); load(); });
      }
    }

    async function patch(i, change, { successMsg } = {}) {
      const before = { collection: i.collection, note: i.note, status: i.status };
      Object.assign(i, change);
      renderAll();
      if (change.status) announce(`Marked ${STATUS_LABEL[change.status].toLowerCase()}`);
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

    function focusAfterRemoval(idx) {
      const rows = [...list.querySelectorAll(".saved")];
      const target = rows[idx] || rows[idx - 1];
      const link = target?.querySelector(".res-title a");
      (link || listTitle).focus();
    }

    async function remove(i) {
      const idx = items.indexOf(i);
      const rowIdx = visible().indexOf(i);
      items.splice(idx, 1);
      markUnsaved(i.resource.url);
      renderAll();
      focusAfterRemoval(rowIdx);
      try {
        await api.deleteSaved(i.id);
        toast("Deleted from your library", {
          detail: i.resource.title,
          fallbackFocus: () => listTitle,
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
                root.querySelector(`.saved[data-id="${CSS.escape(restored.id)}"] .res-title a`)?.focus();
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
      if (!to || to === from) { renderAll(); root.querySelector(`[data-fk="c-${CSS.escape(from)}"]`)?.focus(); return; }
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
      root.querySelector(`[data-fk="c-${CSS.escape(to)}"]`)?.focus();
      try {
        await Promise.all(affected.map((i) => api.updateSaved(i.id, { collection: to })));
        toast(`Renamed to ${to}`, { duration: 2400 });
      } catch (err) {
        affected.forEach((i) => { i.collection = from; });
        renderAll();
        errorToast(err, "Couldn't rename that collection.");
      }
    }

    // ---- mobile options sheet
    function openSheet(id) {
      const i = items.find((x) => x.id === id);
      if (!i) return;
      const tpl = () => html`
        <div class="dialog-head">
          <div><h2 class="dialog-title" id="sheet-title">Item options</h2><p class="dialog-sub">${i.resource.title}</p></div>
          <button type="button" class="btn btn--ghost btn--icon" data-close aria-label="Close">${icon("x")}</button>
        </div>
        <div class="dialog-body">
          <div class="field"><span class="field-label" id="sheet-status">Reading status</span>
            <div class="seg sheet-seg" role="radiogroup" aria-labelledby="sheet-status">
              ${STATUSES.map(([s, l]) => html`<button type="button" role="radio" data-sheet-status="${s}" aria-checked="${i.status === s ? "true" : "false"}">${l}</button>`)}
            </div></div>
          <div class="field"><label class="field-label" for="sheet-move">Collection</label>
            <select class="select" id="sheet-move">${allCollections().map((c) => html`<option value="${c.name}" ${c.name === i.collection ? html`selected` : ""}>${c.name}</option>`)}</select></div>
          <button type="button" class="btn btn--danger" data-sheet-delete>${icon("trash", "i-sm")}Delete from library</button>
        </div>`;
      const dlg = makeDialog("dialog sheet", tpl(), "sheet-title");
      sheet = openDialog(dlg, { initialFocus: '[aria-checked="true"]', onClose: () => { sheet = null; } });
      dlg.addEventListener("click", (e) => {
        if (e.target.closest("[data-close]")) sheet.close();
        const st = e.target.closest("[data-sheet-status]");
        if (st && i.status !== st.dataset.sheetStatus) {
          patch(i, { status: st.dataset.sheetStatus });
          dlg.querySelectorAll("[data-sheet-status]").forEach((b) => b.setAttribute("aria-checked", String(b === st)));
        }
        if (e.target.closest("[data-sheet-delete]")) { sheet.close({ restore: false }); remove(i); }
      });
      dlg.querySelector("#sheet-move").addEventListener("change", (e) => patch(i, { collection: e.target.value }, { successMsg: `Moved to ${e.target.value}` }));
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
      const more = t.closest("[data-more]");
      if (more) { openSheet(more.dataset.more); return; }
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
      if (v === i.note) { renderList(); root.querySelector(`[data-fk="n-${CSS.escape(id)}"]`)?.focus(); return; }
      patch(i, { note: v }, { successMsg: v ? "Note saved" : "Note removed" });
      requestAnimationFrame(() => root.querySelector(`[data-fk="n-${CSS.escape(id)}"]`)?.focus());
    }

    root.addEventListener("keydown", (e) => {
      const ta = e.target.closest("[data-note-input]");
      if (ta) {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveNote(ta.dataset.noteInput); }
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); const id = ta.dataset.noteInput; editingNote = null; renderList(); root.querySelector(`[data-fk="n-${CSS.escape(id)}"]`)?.focus(); }
      }
      const edit = e.target.closest(".coll-edit");
      if (edit && e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        const name = edit.dataset.renameForm;
        renaming = null; creating = false; renderSide();
        root.querySelector(name ? `[data-fk="c-${CSS.escape(name)}"]` : '[data-fk="c-new"]')?.focus();
      }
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
        root.querySelector(`[data-fk="c-${CSS.escape(name)}"]`)?.focus();
      }
    });
    side.addEventListener("focusout", (e) => {
      const f = e.target.closest(".coll-edit");
      if (!f) return;
      setTimeout(() => {
        if (!f.isConnected || side.contains(document.activeElement)) return;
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
        if (loaded) announce(`${visible().length} ${visible().length === 1 ? "item" : "items"} shown`);
      },
      destroy() { sheet?.close({ restore: false }); },
    };
  },
};
