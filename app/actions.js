// Every action dewcode offers, in one list: its word, the words students use
// for it instead, whose it is, where it lives and its key. Menus, Find and
// Show me are all drawn from this list, so a word can't drift in one place
// and not another.
//
// A control lives with what it acts on. Every ⋯ keeps one order: show or hide;
// what only this kind of thing does; copy, rename, move; then Delete, last. A
// word that ends in … promises a window. A key is given only where it works.
//
// The list says nothing about how an action is done. A page that can do some
// of them provides handlers for those ids (provide, below): the notebook page
// the bar's, the cells' and Python's; the column its own. An action with no
// handler on the page now isn't offered.
//
// place.menu names the menu an action is an item of, and group the section
// of that menu, so menuFrom can draw the menu with its lines. place.control
// names a control on the page instead, which Show me finds through its page.

const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = MAC ? "⌘" : "Ctrl ";

export const OWNERS = [
  ["notebook", "This notebook"],
  ["file", "This file"],
  ["cell", "This cell"],
  ["python", "Python"],
  ["work", "My work"],
  ["panel", "The panel"],
  ["help", "Help"],
];

const ACTIONS = [
  // This notebook: Run all beside its title, the rest in its ⋯ (there and in its row).
  { id: "run-all", word: "Run all", owner: "notebook", where: "Beside the title", place: { control: "run-all" },
    also: "run everything execute all run all cells runtime" },
  { id: "clear-all", word: "Clear all outputs", owner: "notebook", where: "This notebook's ⋯", place: { menu: "notebook", group: 1 },
    also: "erase outputs remove results clean" },
  { id: "show-hidden", word: "Show all hidden code and output", owner: "notebook", where: "This notebook's ⋯", place: { menu: "notebook", group: 1 },
    also: "unhide reveal expand" },
  { id: "copy-path", word: "Copy path", owner: "notebook", where: "This notebook's ⋯, and every row's", place: { menu: "notebook", group: 2 },
    also: "path where location address folder relative" },
  { id: "copy-full-path", word: "Copy full path", owner: "notebook", where: "This notebook's ⋯, and every row's", place: { menu: "notebook", group: 2 },
    also: "path absolute work location" },
  { id: "rename", word: "Rename", owner: "notebook", where: "This notebook's ⋯, or click its title", place: { menu: "notebook", group: 3 },
    also: "title name call retitle" },
  { id: "duplicate", word: "Duplicate", owner: "notebook", where: "This notebook's ⋯", place: { menu: "notebook", group: 3 },
    also: "copy make a copy clone save as" },
  { id: "move", word: "Move to…", owner: "notebook", where: "This notebook's ⋯", place: { menu: "notebook", group: 3 },
    also: "folder put organise organize" },
  { id: "download", word: "Download or share…", owner: "notebook", where: "This notebook's ⋯, or its row's arrow", place: { menu: "notebook", group: 3 },
    also: "save keep export download submit hand in handin pdf print share link send ipynb py html copy" },
  { id: "delete", word: "Delete", owner: "notebook", where: "This notebook's ⋯", place: { menu: "notebook", group: 4 }, danger: true,
    also: "remove trash bin erase" },

  // This file: one that isn't a notebook. Its row's menu, and the ⋯ beside its name while it is open.
  { id: "back-to-notebook", word: "Back to the notebook", owner: "file", where: "Over the file's name", place: { control: "back-to-notebook" },
    also: "return close file go back notebook" },
  { id: "run-file", word: "Run", owner: "file", where: "Beside the name, and under a .py file", place: { control: "run-file" }, key: "Shift+Enter",
    also: "run file execute script program python py thonny idle" },
  { id: "file-as", word: "Show its text", owner: "file", where: "By the file's name", place: { control: "file-as" },
    also: "table text view source picture page switch" },
  { id: "point-and-change", word: "Point and change", owner: "file", where: "The Canvas of a web page", place: { control: "point-and-change" },
    also: "inspect inspector select element pick edit page visual website html css" },
  { id: "download-site", word: "Download", owner: "file", where: "Beside a web page's name", place: { control: "download-site" },
    also: "save keep export send website one file zip html publish host" },
  { id: "file-path", word: "Copy path", owner: "file", where: "This file's ⋯, and every row's", place: { menu: "file", group: 1 },
    also: "path where location address folder relative" },
  { id: "file-full-path", word: "Copy full path", owner: "file", where: "This file's ⋯, and every row's", place: { menu: "file", group: 1 },
    also: "path absolute work location" },
  { id: "file-as-notebook", word: "Open as a notebook", owner: "file", where: "A .py file's ⋯", place: { menu: "file", group: 2 },
    also: "cells convert py script percent" },
  { id: "file-rename", word: "Rename", owner: "file", where: "This file's ⋯, or click its title", place: { menu: "file", group: 2 },
    also: "title name call retitle ending" },
  { id: "file-move", word: "Move to…", owner: "file", where: "This file's ⋯", place: { menu: "file", group: 2 },
    also: "folder put organise organize" },
  { id: "file-download", word: "Download", owner: "file", where: "This file's ⋯", place: { menu: "file", group: 2 },
    also: "save keep export send" },
  { id: "file-delete", word: "Delete", owner: "file", where: "This file's ⋯", place: { menu: "file", group: 3 }, danger: true,
    also: "remove trash bin erase" },

  // Python: Stop in place of Run all while code runs, the rest in the panel.
  { id: "stop", word: "Stop", owner: "python", where: "Beside the title, while code runs", place: { control: "stop" },
    also: "interrupt halt cancel break kill" },
  { id: "restart", word: "Restart Python", owner: "python", where: "Python, at the top right", place: { control: "restart" },
    also: "restart kernel reset frozen stuck hang reboot start again forget" },
  { id: "restart-run-all", word: "Restart and run all", owner: "python", where: "Python, at the top right", place: { control: "restart-run-all" },
    also: "kernel run all fresh start again" },

  // This cell: the one being worked on. Run and its ▾ at its foot, the rest in its ⋯.
  { id: "run-cell", word: "Run", owner: "cell", where: "This cell's foot", place: { control: "run-cell" }, key: "Shift+Enter",
    also: "execute run cell go" },
  { id: "run-above", word: "Run this and all above", owner: "cell", where: "The ▾ beside Run", place: { menu: "run", group: 1 },
    also: "run before execute above" },
  { id: "run-below", word: "Run this and all below", owner: "cell", where: "The ▾ beside Run", place: { menu: "run", group: 1 },
    also: "run after execute below rest" },
  { id: "step-through", word: "Step through", owner: "cell", where: "This cell's foot, once it has run", place: { control: "step-through" },
    also: "debug debugger trace line by line slow motion walk through one step at a time python tutor thonny bug watch variables" },
  { id: "clear", word: "Clear", owner: "cell", where: "This cell's foot, when it has output", place: { control: "clear" },
    also: "clear output erase result" },
  { id: "hide-code", word: "Hide code", owner: "cell", where: "This cell's ⋯", place: { menu: "cell", group: 1 },
    also: "collapse fold show code input" },
  { id: "hide-output", word: "Hide output", owner: "cell", where: "This cell's ⋯", place: { menu: "cell", group: 1 },
    also: "collapse fold show output result" },
  { id: "output-place", word: "Show output on the Canvas", owner: "cell", where: "A Python or SQL cell's ⋯", place: { menu: "cell", group: 1 },
    also: "canvas panel side beside right move text table scroll long under" },
  { id: "open-page", word: "Open the page in a new tab", owner: "cell", where: "A Web cell's ⋯", place: { menu: "cell", group: 2 },
    also: "preview website html browser window" },
  { id: "make-project", word: "Make a project of it", owner: "cell", where: "A Web cell's ⋯", place: { menu: "cell", group: 2 },
    also: "website files folder html css js" },
  { id: "download-page", word: "Download the page…", owner: "cell", where: "A Web cell's ⋯", place: { menu: "cell", group: 2 },
    also: "save web page html css js zip website index" },
  { id: "copy-code", word: "Copy the code", owner: "cell", where: "This cell's ⋯", place: { menu: "cell", group: 3 },
    also: "clipboard copy" },
  { id: "add-below", word: "Add a cell below…", owner: "cell", where: "This cell's ⋯, or the line between cells", place: { menu: "cell", group: 3 },
    also: "insert code cell new cell markdown text add" },
  { id: "duplicate-cell", word: "Duplicate", owner: "cell", where: "This cell's ⋯", place: { menu: "cell", group: 3 },
    also: "copy cell clone" },
  { id: "move-up", word: "Move up", owner: "cell", where: "This cell's ⋯, or its grip", place: { menu: "cell", group: 3 },
    also: "reorder raise" },
  { id: "move-down", word: "Move down", owner: "cell", where: "This cell's ⋯, or its grip", place: { menu: "cell", group: 3 },
    also: "reorder lower" },
  { id: "delete-cell", word: "Delete", owner: "cell", where: "This cell's ⋯", place: { menu: "cell", group: 4 }, danger: true,
    also: "remove cell trash erase" },

  // My work: the + by its heading. What makes something new, then what brings
  // something in.
  { id: "new-notebook", word: "New notebook", owner: "work", where: "The + by My work", place: { menu: "add", group: 1 },
    also: "create new file blank start" },
  { id: "new-file", word: "New file…", owner: "work", where: "The + by My work", place: { menu: "add", group: 1 },
    also: "create text python module py csv html css js json txt blank" },
  { id: "new-website", word: "New website", owner: "work", where: "The + by My work", place: { menu: "add", group: 1 },
    also: "create web page site html css javascript js index style script project" },
  { id: "new-folder", word: "New folder", owner: "work", where: "The + by My work", place: { menu: "add", group: 1 },
    also: "create directory organise organize" },
  { id: "example", word: "Start from an example…", owner: "work", where: "The + by My work", place: { menu: "add", group: 1 },
    also: "examples example template sample demo new notebook ideas" },
  { id: "add-files", word: "Add files…", owner: "work", where: "The + by My work", place: { menu: "add", group: 2 },
    also: "upload import open a file notebook ipynb jupyter colab py python zip unzip extract handout example teacher moodle data csv image picture" },
  { id: "add-folder", word: "Add a folder…", owner: "work", where: "The + by My work", place: { menu: "add", group: 2 },
    also: "upload import directory folder from computer copy in" },
  { id: "keep-folder", word: "Keep in a folder…", owner: "work", where: "The foot of the column", place: { control: "keep-folder" },
    also: "onedrive google drive dropbox documents computer disk real folder save files reconnect another computer sync" },
  { id: "download-all", word: "Download all", owner: "work", where: "The foot of the column", place: { control: "download-all" },
    also: "backup back up everything save all keep zip export my work wiped lab computer" },

  // The panel on the right, opened from the buttons above it.
  { id: "canvas", word: "Canvas", owner: "panel", where: "The top right", place: { control: "canvas" },
    also: "turtle draw drawing picture graphics shapes art animation zoom squares grid" },
  { id: "python", word: "Python", owner: "panel", where: "The top right", place: { control: "python" },
    also: "variables names values inspector status ready" },
  { id: "shell", word: "Shell", owner: "panel", where: "Python, at the top right, and under a .py file", place: { control: "shell" },
    also: "repl console prompt terminal interactive try a line of python thonny idle" },
  { id: "reference", word: "Reference", owner: "panel", where: "The top right", place: { control: "reference" },
    also: "docs documentation help syntax examples cheat sheet" },
  { id: "settings", word: "Settings", owner: "panel", where: "The top right", place: { control: "settings" },
    also: "preferences options appearance theme dark font size look" },

  // Help: a small menu at the column's foot, and dewcode's own rows beside it.
  { id: "tour", word: "Tour", owner: "help", where: "Help, at the foot of the column", place: { menu: "help", group: 1 },
    also: "help tutorial guide how start learn" },
  { id: "keys", word: "Keys", owner: "help", where: "Help, at the foot of the column", place: { menu: "help", group: 1 },
    also: "shortcuts keyboard hotkeys keys" },
  { id: "find", word: "Find", owner: "help", where: "Beside the title", place: { menu: "help", group: 1 }, key: `${MOD}K`,
    also: "search look for command palette" },
  { id: "feedback", word: "Give feedback", owner: "help", where: "The foot of the column", place: { control: "feedback" },
    also: "bug report problem suggest github issue" },
  { id: "teach", word: "Teach with dewcode", owner: "help", where: "Help, at the foot of the column", place: { menu: "help", group: 2 },
    also: "teacher school class network allow firewall hand in shared computers it department" },
  { id: "about", word: "About dewcode", owner: "help", where: "Help, at the foot of the column", place: { menu: "help", group: 2 },
    also: "about what is dewcode credits licence license privacy offline" },
  { id: "start", word: "The welcome page", owner: "help", where: "The mark at the top left", place: { control: "start" },
    also: "home start front page welcome intro first cell menu logo" },
];

export const action = (id) => ACTIONS.find((a) => a.id === id);
export const wordOf = (id) => action(id)?.word ?? id;

// ---------------------------------------------------------------- what can be done here

const sources = new Map();

// A page says which actions it can do now: handlers() gives each id it
// handles { run, when?, disabled?, word?, label?, key? }, asked afresh each
// time (key: a key that works only where that menu is, as F2 in the tree);
// openMenu(name) opens one of its menus where it lives and says whether it
// could; control(name) gives the element a place names.
export function provide(name, source) {
  sources.set(name, source);
  return () => { if (sources.get(name) === source) sources.delete(name); };
}

function found(id) {
  for (const source of sources.values()) {
    const handler = source.handlers()[id];
    if (handler) return { source, handler };
  }
  return null;
}

// The actions that apply now, each with the word it has now (Hide code reads
// Show code when the code is hidden).
export function available() {
  const out = [];
  for (const a of ACTIONS) {
    const hit = found(a.id);
    if (!hit || (hit.handler.when && !hit.handler.when())) continue;
    out.push({ ...a, word: hit.handler.word?.() || a.word, disabled: !!hit.handler.disabled?.() });
  }
  return out;
}

export function perform(id) {
  const hit = found(id);
  if (!hit || hit.handler.disabled?.()) return false;
  hit.handler.run();
  return true;
}

// A menu, drawn from the list: the actions placed in it that its handlers
// do, in the list's order, a line between groups.
export function menuFrom(name, handlers) {
  const items = [];
  let group = null;
  for (const a of ACTIONS) {
    if (a.place.menu !== name) continue;
    const h = handlers[a.id];
    if (!h || (h.when && !h.when())) continue;
    if (group !== null && a.place.group !== group) items.push(null);
    group = a.place.group;
    items.push({ id: a.id, label: h.label?.() || h.word?.() || a.word, run: h.run, disabled: !!h.disabled?.(), danger: a.danger, key: h.key ?? a.key });
  }
  return items;
}

// ---------------------------------------------------------------- Show me

// Show where an action lives: open the menu it is in, or bring its control
// into view, and put focus on it with a brief outline, so the student finds
// it there next time. Returns whether it could.
export async function showMe(id) {
  const a = action(id);
  const hit = found(id);
  if (!a || !hit) return false;
  let target = null;
  if (a.place.menu) {
    if (!(await hit.source.openMenu?.(a.place.menu))) return false;
    target = document.querySelector(`.menu [data-action="${id}"]`);
  } else {
    target = await hit.source.control?.(a.place.control);
  }
  if (!target) return false;
  target.scrollIntoView({ block: "nearest" });
  target.focus({ preventScroll: true });
  outline(target);
  return true;
}

function outline(target) {
  target.classList.remove("shown-here");
  void target.offsetWidth;  // starts the outline again if it was already showing
  target.classList.add("shown-here");
  setTimeout(() => target.classList.remove("shown-here"), 2400);
}
