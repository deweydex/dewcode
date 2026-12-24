// Dragging: a row of the column onto a folder, which moves it there, and files
// from the computer onto the column or anywhere on the page, which adds them.

import { dropped } from "./bringin.js";
import { ROW } from "./editor.js";
import * as work from "./work.js";

// tree: My work's tree. top: its heading, which stands for My work itself.
// here(): the folder of what is on show. move(id, folder): moves a row.
// add(files, folder, apart): adds what bringin.js's dropped() gives.
export function dropPlaces({ tree, top, here, move, add }) {
  // The folder a drop on this place goes in: the folder it is on, or the one
  // the row it is on is in. null is My work itself, undefined nowhere.
  function folderAt(place) {
    if (top.contains(place)) return null;
    const row = place.closest("[role=treeitem]");
    if (!row) return null;
    const { kind, id } = row.dataset;
    if (kind === "folder") return id;
    if (kind === "heading") return here();
    return kind === "notebook" || kind === "file" ? work.tree.get(id)?.parent ?? null : undefined;
  }

  function mark(folder) {
    for (const row of [top, ...tree.querySelectorAll(".drop-target")]) row.classList.remove("drop-target");
    if (folder === null) top.classList.add("drop-target");
    else if (folder) tree.querySelector(`[role=treeitem][data-id="${CSS.escape(folder)}"] > .tree-row`)?.classList.add("drop-target");
  }

  // ---------------------------------------------------------------- on the column

  tree.addEventListener("dragstart", (e) => {
    const row = e.target.closest?.("[role=treeitem]");
    if (!row || !["folder", "notebook", "file"].includes(row.dataset.kind)) return;
    e.dataTransfer.setData(ROW, row.dataset.id);
    e.dataTransfer.effectAllowed = "copyMove";  // moved in the column, copied as a path into code
  });
  tree.addEventListener("dragend", () => mark());
  for (const zone of [tree, top]) {
    zone.addEventListener("dragover", (e) => {
      const { types } = e.dataTransfer;
      const isRow = types.includes(ROW);
      if (!isRow && !types.includes("Files")) return;
      const folder = folderAt(e.target);
      if (folder === undefined && isRow) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = folder === undefined ? "none" : isRow ? "move" : "copy";
      mark(folder);
    });
    zone.addEventListener("dragleave", (e) => { if (!zone.contains(e.relatedTarget)) mark(); });
    zone.addEventListener("drop", (e) => {
      const folder = folderAt(e.target);
      mark();
      if (folder === undefined) return;
      e.preventDefault();
      const id = e.dataTransfer.getData(ROW);
      if (id) move(id, folder);
      // On a folder, everything goes in that folder, a .zip's own folder too.
      else if (e.dataTransfer.files.length) add(dropped(e.dataTransfer), folder, folder);
    });
  }

  // ---------------------------------------------------------------- anywhere else

  // Files go where Add files… in the + puts them. Left alone, the browser
  // would leave dewcode to show the file, and a cell would take its text as
  // code. A picture dropped on the words of a text cell is that cell's
  // (editor.js). Something dragged from the page itself, such as a plot, isn't
  // from the computer.
  let ours = false;
  document.addEventListener("dragstart", () => { ours = true; }, true);
  document.addEventListener("dragend", () => { ours = false; }, true);
  const isAsking = () => !!document.querySelector("dialog[open]");
  const elsewhere = (e) => {
    if (ours || !e.dataTransfer?.types.includes("Files") || tree.contains(e.target) || top.contains(e.target)) return false;
    const picture = [...e.dataTransfer.items].some((i) => i.type.startsWith("image/"));
    return !(picture && e.target.closest?.(".cell[data-kind=text] .cm-editor"));
  };
  document.addEventListener("dragover", (e) => {
    if (!elsewhere(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = isAsking() ? "none" : "copy";
    if (!isAsking()) mark(here());
  }, true);
  document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) mark(); });
  document.addEventListener("drop", (e) => {
    if (!elsewhere(e)) return;
    e.preventDefault();
    e.stopPropagation();
    mark();
    if (!isAsking()) add(dropped(e.dataTransfer), here(), null);
  }, true);
}
