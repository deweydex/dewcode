// My work as a tree on the page: a row for each folder, notebook and file, at
// any depth, and one for Recently deleted. The notebook or file on show
// unfolds to its headings, and the heading being read is marked.
//
// It is a tree for the keyboard too: arrows move, open and close, Enter opens,
// F2 renames, Delete deletes, and typing a name's first letters goes to it.
// Right-click, or the menu key, opens a row's menu.

import { canUseFolder, inUse } from "./folder.js";
import { openGuide } from "./folderwindow.js";
import { el, icon } from "./ui.js";
import { count, sizeWords } from "./words.js";
import * as work from "./work.js";

const OPENED = "dewcode:folders-open";

// page: what is on show, as the column keeps it (column.js).
// acts: what a row asks for: menu(id, button), rename(id, name), remove(id),
// putBack(id), download(), heading(i), and tip(id), said under a file's name.
export function treeView(page, acts) {
  const tree = el("ul", { class: "work-tree", role: "tree", "aria-labelledby": "work-title" });
  const shownTree = el("ul", { class: "work-tree shown-tree", role: "tree", "aria-label": "On show", hidden: "" });
  const opened = new Set(read());   // the folders that are open, and "trash" for Recently deleted
  let headings = [];       // of what is on show: [{ level, text }]
  let marked = -1;         // the one being read
  let headingsFolded = false;
  let reveal = false;      // open the folders what is on show is in, once it is known
  let focusId = null;      // the row Tab comes back to
  let renaming = false;    // the tree waits to redraw while a name is typed in it

  function write() { try { localStorage.setItem(OPENED, JSON.stringify([...opened])); } catch { /* kept for this visit only */ } }
  const openMenu = (row) => acts.menu(row.dataset.id, row.querySelector(".column-more") || row);

  // ---------------------------------------------------------------- drawing

  function draw() {
    if (renaming) return;
    const focused = document.activeElement?.closest?.("[role=treeitem]");
    const refocus = focused && (tree.contains(focused) || shownTree.contains(focused)) ? focused.dataset.id : null;
    drawShown();
    drawTree();
    if (refocus) focusRow(refocus);
  }

  // The Tour or a shared notebook, while it is on show: a tree of one, so its
  // headings unfold as a notebook's in the tree do.
  function drawShown() {
    const tour = page.route === "#/tour";
    shownTree.hidden = !tour && !page.shared;
    const row = { id: "shown", name: tour ? "Tour" : page.name || page.shared?.name, href: page.route, note: tour ? null : "shared with you", tour };
    shownTree.replaceChildren(...(shownTree.hidden ? [] : [notebookRow(row, 1, true)]));
    roving(shownTree);
  }

  function drawTree() {
    // The folders the page on show is in open when it opens; after that
    // they stay as the student leaves them.
    const item = reveal && work.tree.get(page.id);
    if (item) {
      reveal = false;
      for (const folder of work.tree.wayTo(item.parent)) opened.add(folder.id);
      write();
    }
    const rows = rowsOf(null, 1);
    const trash = work.tree.recentlyDeleted();
    if (trash.length) rows.push(trashRow(trash));
    tree.setAttribute("role", rows.length ? "tree" : "list");  // with no rows it is no tree
    if (!rows.length) rows.push(el("li", { class: "column-empty" }, "Nothing here yet. Make a notebook with +",
      canUseFolder() && !inUse() ? [", or ", el("button", { type: "button", class: "link-button", onclick: () => openGuide() }, "open a folder you already have"), "."] : "."));
    tree.replaceChildren(...rows);
    roving(tree);
  }

  function rowsOf(parent, level) {
    return work.tree.childrenOf(parent).map((item) => {
      if (item.kind === "folder") return folderRow(item, level);
      if (item.kind === "notebook") return notebookRow(item, level, item.id === page.id);
      return fileRow(item, level);
    });
  }

  // A row: the treeitem, holding its line and, when open, its group.
  function rowItem(item, level, kind, line, extra = {}) {
    const li = el("li", { role: "treeitem", class: `tree-item kind-${kind}`, "data-id": item.id, "data-kind": kind, "aria-level": String(level), tabindex: "-1", ...extra }, line);
    line.style.setProperty("--level", String(level - 1));
    return li;
  }

  function moreButton(item, label) {
    const more = el("button", { type: "button", class: "quiet column-more", tabindex: "-1", "aria-label": `More for ${label}`, "aria-haspopup": "menu", "data-tip": "Rename, move, download or delete" }, icon("more"));
    more.addEventListener("click", (e) => { e.stopPropagation(); acts.menu(item.id, more); });
    return more;
  }

  function nameSpan(item, text) { return el("span", { class: "tree-name", id: `name-${item.id}` }, text); }

  function folderRow(item, level) {
    const open = opened.has(item.id);
    const line = el("div", { class: "tree-row", draggable: "true" },
      el("span", { class: "twisty", "aria-hidden": "true" }, icon("chevron")),
      icon("folder"), nameSpan(item, item.name), moreButton(item, item.name));
    const li = rowItem(item, level, "folder", line, { "aria-expanded": String(open), "aria-labelledby": `name-${item.id}` });
    if (open) {
      const kids = rowsOf(item.id, level + 1);
      if (kids.length) li.append(el("ul", { role: "group" }, ...kids));
      else li.append(el("p", { class: "tree-empty", style: `--level: ${level}` }, "Nothing here yet"));
    }
    return li;
  }

  function notebookRow(item, level, isCurrent) {
    const label = (isCurrent && page.name) || item.name;
    const href = item.href || `#/n/${item.id}`;
    const line = el("div", { class: "tree-row", draggable: item.href ? undefined : "true" },
      el("span", { class: "twisty", "aria-hidden": "true" }, isCurrent && headings.length ? icon("chevron") : null),
      item.tour ? icon("tour") : icon("notebook"),
      el("a", { href, tabindex: "-1", class: "tree-name", id: `name-${item.id}` }, label));
    if (item.note) line.append(el("span", { class: "column-sub" }, item.note));
    // The notebook on show keeps a copy from here: .ipynb, .py, a link, .html or print.
    if (isCurrent) {
      line.append(el("button", { type: "button", class: "quiet column-download", tabindex: "-1", "aria-label": "Download or share", "data-tip": "Download or share: a file, a link or print",
        "aria-haspopup": "dialog", onclick: (e) => { e.stopPropagation(); acts.download(); } }, icon("download")));
    }
    if (!item.href) line.append(moreButton(item, label));
    const extra = { "aria-labelledby": `name-${item.id}` };
    if (isCurrent) extra["aria-current"] = "page";
    if (isCurrent && headings.length) extra["aria-expanded"] = String(!headingsFolded);
    const li = rowItem(item, level, "notebook", line, extra);
    if (isCurrent) li.classList.add("current");
    if (isCurrent && headings.length && !headingsFolded) li.append(outlineOf(level + 1, label));
    return li;
  }

  function outlineOf(level, label) {
    return el("ul", { role: "group", class: "tree-headings", style: `--level: ${level - 2}`, "aria-label": `Headings in ${label || "this page"}` },
      ...headings.map((h, i) => el("li", { role: "treeitem", class: `tree-item kind-heading level-${h.level}`, "data-id": `heading-${i}`, "data-kind": "heading", "data-index": String(i),
        "aria-level": String(level), tabindex: "-1", "aria-current": i === marked ? "location" : undefined }, el("span", { class: "heading-text" }, h.text))));
  }

  function fileRow(item, level) {
    const isCurrent = item.id === page.id;
    const unfolds = isCurrent && headings.length > 0;
    const line = el("div", { class: "tree-row", draggable: "true" },
      el("span", { class: "twisty", "aria-hidden": "true" }, unfolds ? icon("chevron") : null), icon("file"),
      el("a", { href: `#/f/${item.id}`, tabindex: "-1", class: "tree-name", id: `name-${item.id}`, "data-tip": acts.tip(item.id) }, item.name),
      el("span", { class: "column-sub file-size" }, sizeWords(item.size || 0)), moreButton(item, item.name));
    const li = rowItem(item, level, "file", line, { "aria-labelledby": `name-${item.id}`, "aria-current": isCurrent ? "page" : undefined, "aria-expanded": unfolds ? String(!headingsFolded) : undefined });
    if (isCurrent) li.classList.add("current");
    if (unfolds && !headingsFolded) li.append(outlineOf(level + 1, item.name));
    return li;
  }

  function trashRow(trash) {
    const open = opened.has("trash");
    const line = el("div", { class: "tree-row", "data-tip": "Kept here for 30 days, then deleted for good" },
      el("span", { class: "twisty", "aria-hidden": "true" }, icon("chevron")), icon("delete"),
      el("span", { class: "tree-name", id: "name-trash" }, "Recently deleted"), el("span", { class: "column-sub" }, String(trash.length)));
    const li = rowItem({ id: "trash" }, 1, "trash", line, { "aria-expanded": String(open), "aria-labelledby": "name-trash" });
    if (open) {
      li.append(el("ul", { role: "group" }, ...trash.map(({ item, count: inside }) => {
        const label = item.name;
        const row = el("div", { class: "tree-row" },
          el("span", { class: "twisty", "aria-hidden": "true" }), icon(item.kind === "folder" ? "folder" : item.kind),
          nameSpan(item, label), inside ? el("span", { class: "column-sub" }, `+${inside}`) : null,
          el("button", { type: "button", class: "quiet column-put-back", tabindex: "-1", "aria-label": `Put back ${label}`, "data-tip": `Put back in ${work.tree.folderName(item.parent)}`,
            onclick: (e) => { e.stopPropagation(); acts.putBack(item.id); } }, icon("put-back")),
          moreButton(item, label));
        return rowItem(item, 2, "deleted", row, { "aria-labelledby": `name-${item.id}`, "aria-description": inside ? `with ${count(inside, "thing")} inside` : undefined });
      })));
    }
    return li;
  }

  // ---------------------------------------------------------------- the keyboard

  // One row of each tree is in the Tab order: the one last used, or the
  // notebook on show, or the first.
  function roving(treeEl) {
    const rows = rowsIn(treeEl);
    const pick = rows.find((r) => r.dataset.id === focusId) || rows.find((r) => r.classList.contains("current")) || rows[0];
    for (const r of rows) r.tabIndex = r === pick ? 0 : -1;
  }

  function focusRow(id = focusId || page.id) {
    const row = rowsIn(tree).concat(rowsIn(shownTree)).find((one) => one.dataset.id === id);
    if (!row) return;
    focusId = id;
    for (const treeEl of [tree, shownTree]) roving(treeEl);
    row.focus();
  }

  const rowsIn = (treeEl) => [...treeEl.querySelectorAll("[role=treeitem]")];
  let typed = "";
  let typedTimer = null;

  function onTreeKey(e) {
    const row = e.target.closest?.("[role=treeitem]");
    if (!row || e.target !== row) return;
    const treeEl = row.closest("[role=tree]");
    const rows = rowsIn(treeEl);
    const i = rows.indexOf(row);
    const kind = row.dataset.kind;
    const isMine = ["folder", "notebook", "file"].includes(kind) && row.dataset.id !== "shown";
    const expandable = row.hasAttribute("aria-expanded");
    const isOpen = row.getAttribute("aria-expanded") === "true";
    const go = (r) => { if (r) { e.preventDefault(); focusRow(r.dataset.id); } };
    if (e.key === "ArrowDown") go(rows[i + 1]);
    else if (e.key === "ArrowUp") go(rows[i - 1]);
    else if (e.key === "Home") go(rows[0]);
    else if (e.key === "End") go(rows[rows.length - 1]);
    else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (expandable && !isOpen) setOpen(row, true); else if (isOpen) go(row.querySelector("[role=treeitem]"));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (isOpen) setOpen(row, false); else go(row.parentElement.closest("[role=treeitem]"));
    } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(row, e); }
    else if (e.key === "F2" && isMine) { e.preventDefault(); startRename(row.dataset.id); }
    else if ((e.key === "Delete" || (e.key === "Backspace" && (e.metaKey || e.ctrlKey))) && isMine) { e.preventDefault(); acts.remove(row.dataset.id); }
    else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) { e.preventDefault(); openMenu(row); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== " ") {
      // Type-ahead: the next row whose name starts with what was typed.
      clearTimeout(typedTimer);
      typed += e.key.toLowerCase();
      typedTimer = setTimeout(() => { typed = ""; }, 600);
      const order = [...rows.slice(i + (typed.length === 1 ? 1 : 0)), ...rows.slice(0, i + 1)];
      go(order.find((r) => (r.querySelector(".tree-name, .heading-text")?.textContent || "").toLowerCase().startsWith(typed)));
    }
  }
  tree.addEventListener("keydown", onTreeKey);
  shownTree.addEventListener("keydown", onTreeKey);

  function setOpen(row, open) {
    const id = row.dataset.id;
    if (row.dataset.kind === "notebook" || row.dataset.kind === "file") headingsFolded = !open;
    else { if (open) opened.add(id); else opened.delete(id); write(); }
    draw();
    focusRow(id);
  }

  // Opens folders (null is My work itself), so what was put in them shows.
  function openRows(...folders) {
    for (const id of folders) if (id) opened.add(id);
    write();
    draw();
  }

  function activate(row, e) {
    const kind = row.dataset.kind;
    if (kind === "folder" || kind === "trash") setOpen(row, row.getAttribute("aria-expanded") !== "true");
    else if (kind === "notebook" || kind === "file") {
      const href = row.querySelector("a")?.getAttribute("href");
      if (href && location.hash !== href) location.hash = href;
      else if (e?.type === "click" && row.hasAttribute("aria-expanded") && e.target.closest(".twisty")) setOpen(row, row.getAttribute("aria-expanded") !== "true");
    } else if (kind === "heading") acts.heading(Number(row.dataset.index));
    else if (kind === "deleted") openMenu(row);
  }

  // A click anywhere on a row does what Enter does; a link inside it is left
  // to the browser, so a notebook or a file can open in a new tab.
  function onTreeClick(e) {
    const row = e.target.closest("[role=treeitem]");
    if (!row || e.target.closest("button") || e.target.closest(".tree-rename")) return;
    if (row.querySelector(":scope > .tree-row") && !row.querySelector(":scope > .tree-row").contains(e.target)) return;
    const link = e.target.closest("a[href]");
    focusId = row.dataset.id;
    if (link) { if (location.hash === link.getAttribute("href") && e.target.closest(".twisty")) e.preventDefault(); else return; }
    activate(row, e);
  }
  tree.addEventListener("click", onTreeClick);
  shownTree.addEventListener("click", onTreeClick);
  tree.addEventListener("contextmenu", (e) => {
    const row = e.target.closest("[role=treeitem]");
    if (!row || !["folder", "notebook", "file", "deleted"].includes(row.dataset.kind) || e.target.closest(".tree-rename")) return;
    e.preventDefault();
    focusRow(row.dataset.id);
    openMenu(row);
  });

  // ---------------------------------------------------------------- renaming, in place

  function startRename(id) {
    const row = tree.querySelector(`[role=treeitem][data-id="${CSS.escape(id)}"]`);
    const item = work.tree.get(id);
    if (!row || !item) return;
    const label = row.querySelector(":scope > .tree-row .tree-name");
    renaming = true;
    const input = el("input", { class: "tree-rename", id: label.id, value: item.name, spellcheck: "false", "aria-label": `New name for the ${item.kind} ${item.name}` });
    const note = el("p", { class: "tree-error", role: "alert", style: `--level: ${Number(row.getAttribute("aria-level"))}` });
    label.replaceWith(input);
    row.querySelector(":scope > .tree-row").after(note);
    input.focus();
    // A file's name is chosen without its ending, which is usually kept.
    const dot = item.kind === "file" ? item.name.lastIndexOf(".") : -1;
    input.setSelectionRange(0, dot > 0 ? dot : item.name.length);
    let settled = false;
    const end = () => { settled = true; renaming = false; draw(); focusRow(id); };
    const settle = async (save) => {
      if (settled) return;
      const value = input.value.trim();
      if (!save || value === item.name) { end(); return; }
      const problem = work.tree.nameProblem(value, item.kind, item.parent, id);
      if (problem) {
        note.textContent = problem;
        input.setAttribute("aria-invalid", "true");
        return;
      }
      end();
      await acts.rename(id, value);
    };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); settle(true); }
      else if (e.key === "Escape") { e.preventDefault(); settle(false); }
    });
    input.addEventListener("input", () => { note.textContent = ""; input.removeAttribute("aria-invalid"); });
    // Leaving the box keeps a good name and lets a bad one go.
    input.addEventListener("blur", () => setTimeout(() => {
      if (settled || document.activeElement === input) return;
      if (work.tree.nameProblem(input.value, item.kind, item.parent, id)) settle(false); else settle(true);
    }, 0));
  }

  return {
    tree, shownTree, draw, focusRow, openRows, startRename,
    // Another page is on show, and has no headings until it says.
    newPage() { [headings, marked, headingsFolded, reveal, focusId] = [[], -1, false, true, null]; },
    // The row the keyboard goes to when this one goes: the next that is not in
    // it, or the one before, or Recently deleted.
    besides(id) {
      const rows = rowsIn(tree);
      const at = rows.findIndex((row) => row.dataset.id === id);
      return (rows.slice(at + 1).find((row) => !rows[at].contains(row)) || rows[at - 1])?.dataset.id ?? "trash";
    },
    setHeadings(next) {
      if (JSON.stringify(next) === JSON.stringify(headings)) return;
      headings = next;
      if (marked >= headings.length) marked = -1;
      draw();
    },
    mark(i) {
      if (i === marked) return;
      marked = i;
      for (const row of [tree, shownTree].flatMap(rowsIn)) {
        if (row.dataset.kind !== "heading") continue;
        if (Number(row.dataset.index) === i) row.setAttribute("aria-current", "location"); else row.removeAttribute("aria-current");
      }
    },
  };
}

function read() { try { return JSON.parse(localStorage.getItem(OPENED) || "[]"); } catch { return []; } }
