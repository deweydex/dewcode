// The column left of the notebook: the notebooks open in this browser tab,
// the current one unfolded to its headings. On a narrower window it becomes a
// strip of names at the top of the toolbar, shown only when there is more than one.
//
// main.js makes it for each notebook page; notebook.js fills in the headings,
// says which one is being read, and is told when one is chosen.

import { el, icon } from "./ui.js";
import { openTabs } from "./tabs.js";

const WIDE = "(min-width: 64rem)";
const FOLDED = "dewcode:rail";

export function railView({ route, onClose }) {
  const list = el("ul", { class: "rail-tabs" });
  const outline = el("ol", { class: "rail-outline" });
  const fold = el("button", { type: "button", class: "quiet rail-fold", "aria-expanded": "true", "aria-controls": "rail-body",
    "aria-label": "Hide the open notebooks", "data-tip": "Hide this list", onclick: () => setFolded(!folded()) }, icon("rail"));
  const body = el("div", { class: "rail-body", id: "rail-body" },
    el("h2", { class: "rail-title" }, "Open notebooks"), list,
    el("a", { class: "rail-new", href: "#/new" }, icon("new"), "New notebook"));
  const root = el("nav", { class: "rail", "aria-label": "Open notebooks" }, fold, body);
  const wide = matchMedia(WIDE);
  let headings = [];
  let marked = -1;
  let name = "";
  let hosts = null;

  const folded = () => localStorage.getItem(FOLDED) === "folded";
  function setFolded(on) {
    try { if (on) localStorage.setItem(FOLDED, "folded"); else localStorage.removeItem(FOLDED); } catch { /* kept for this page only */ }
    showFolded();
    (on ? fold : list.querySelector("[aria-current]") || fold).focus();
  }
  function showFolded() {
    const on = folded() && wide.matches;
    root.classList.toggle("folded", on);
    body.hidden = on;
    fold.setAttribute("aria-expanded", String(!on));
    fold.setAttribute("aria-label", on ? "Show the open notebooks" : "Hide the open notebooks");
    fold.dataset.tip = on ? "Show the open notebooks" : "Hide this list";
  }

  function render() {
    const tabs = openTabs();
    root.dataset.count = String(tabs.length);
    list.replaceChildren(...tabs.map((tab) => {
      const here = tab.route === route;
      const label = here && name ? name : tab.name;
      const item = el("li", { class: here ? "rail-tab current" : "rail-tab" },
        el("div", { class: "rail-row" },
          el("a", { href: tab.route, "aria-current": here ? "page" : undefined }, label || "Untitled notebook"),
          el("button", { type: "button", class: "quiet rail-close", "aria-label": `Close ${label}`, "data-tip": "Close",
            onclick: () => onClose(tab.route) }, icon("close"))));
      if (here && headings.length) item.append(outline);
      return item;
    }));
  }

  function renderOutline() {
    outline.setAttribute("aria-label", `Headings in ${name}`);
    outline.replaceChildren(...headings.map((h, i) => el("li", { class: `level-${h.level}` },
      el("button", { type: "button", "aria-current": i === marked ? "location" : undefined, onclick: () => rail.onHeading?.(i) }, h.text))));
    render();
  }

  // Beside the notebook when there is room, otherwise along its top.
  function place() {
    if (!hosts) return;
    const [workbench, toolbar] = hosts;
    if (wide.matches) workbench.prepend(root); else toolbar.prepend(root);
    root.classList.toggle("strip", !wide.matches);
    showFolded();
  }
  wide.addEventListener("change", place);

  const rail = {
    root,
    onHeading: null,
    put(workbench, toolbar) { hosts = [workbench, toolbar]; place(); },
    setName(text) { name = text; outline.setAttribute("aria-label", `Headings in ${name}`); render(); },
    setHeadings(list) {
      const same = list.length === headings.length && list.every((h, i) => h.level === headings[i].level && h.text === headings[i].text);
      if (same) return;
      headings = list;
      if (marked >= headings.length) marked = -1;
      renderOutline();
    },
    mark(i) {
      if (i === marked) return;
      marked = i;
      outline.querySelectorAll("button").forEach((b, j) => {
        if (j === i) b.setAttribute("aria-current", "location"); else b.removeAttribute("aria-current");
      });
    },
    refresh: () => render(),
    dispose() { wide.removeEventListener("change", place); root.remove(); },
  };
  render();
  return rail;
}

// The headings in a text cell's Markdown, outside code blocks: # to ###, as
// plain text without the * and ` marks.
export function headingsIn(source) {
  const found = [];
  let fence = null;
  for (const line of source.split("\n")) {
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; continue; }
    if (fence) continue;
    const m = line.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/);
    if (m) found.push({ level: m[1].length, text: plain(m[2]) });
  }
  return found;
}

function plain(text) {
  return text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`~]/g, "").replace(/\$/g, "").trim();
}
