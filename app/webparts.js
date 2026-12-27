// A Web cell's three parts, as tabs or side by side, and the page they make. The
// page keeps up with them as they are typed (shownpage.js), and is under them or
// on the canvas: the same page, which goes on from where it is when it is moved.
// What is pressed on it has a tab of its own beside the three, with its lines
// from all of them (behind.js).
//
// Tabs or side by side is a setting, and a button in the cell's corner, by the
// kind, as the choice is about the whole cell. Each tab says how many lines its
// part holds, so a part with code in it is never out of sight. Side by side, each
// part is named over its own box.
//
//   const { root, viewButton, editors, page, show, … } = webParts(cell, acts);
//
// acts: keys, paths and onFocus, as createEditor has them; edited(); here(), who
// looks for a file (missing.js); follow(under, to), a link was pressed on the
// page; place(on), the page is wanted on the canvas, or under the cell again;
// toCell(), the reader wants to go from the page to its cell; and turned(), there
// is a page to see now, or none, as the first letter was typed or the last
// deleted: whoever has it puts it where it belongs, with place() and show().
//
// A page runs once its cell was run, or made here (cell.live). One that came from
// somebody else waits, and what is typed in it waits with it.

import { EditorView } from "../vendor/editor.js";
import { codeBehind } from "./behind.js";
import { createEditor } from "./editor.js";
import { sliders } from "./knobs.js";
import { shownPage } from "./shownpage.js";
import { readCode } from "./pagecode.js";
import { loadSettings, updateSettings } from "./settings.js";
import { el, icon } from "./ui.js";
import { count } from "./words.js";

// The tab, its language, where the cell keeps it, and what an empty one says.
const PARTS = [
  ["HTML", "html", "source", "HTML: what's on the page"],
  ["CSS", "css", "css", "CSS: how it looks"],
  ["JavaScript", "javascript", "js", "JavaScript: what the page does"],
];
const NEAR = "400px";   // how far out of sight a page is begun, as the reader scrolls to it

const button = (name, attrs, ...inside) => el("button", { type: "button", class: name, ...attrs }, ...inside);

export function webParts(cell, { keys, paths, onFocus, edited, here, follow, place, toCell, turned }) {
  const tabs = el("div", { class: "web-tabs", role: "tablist", "aria-label": "The page's parts" });
  const panes = el("div", { class: "web-panes" });
  const root = el("div", { class: "web-editors" }, el("div", { class: "web-bar" }, tabs), panes);
  let last = 0;      // the part whose tab was turned to last
  let tab = 0;       // the tab on show: that part's, or "thing"
  let onCanvas = false;
  let waits = false;   // there is a page to begin, once it is in sight

  const files = PARTS.map(([name, language, id, hint]) => ({ id, name, language, hint, read: null, view: null, slide: null, mine: 0,
    host: el("div", { class: "cell-editor" }), heading: el("h2", {}), none: el("p", { class: "file-none", hidden: "" }), lines: el("span", { class: "web-lines" }),
    get text() { return cell[id] || ""; } }));
  const readAgain = (file) => { file.read = readCode(file.language, file.text); };
  files.forEach(readAgain);
  const isEmpty = () => files.every(({ text }) => !text.trim());
  const at = (id) => files.findIndex((file) => file.id === id);

  // ---------------------------------------------------------------- the page

  const behind = codeBehind({
    canvas: () => page, files: () => files, html: () => files[0], nameOf: ({ name }) => name, shown: (file) => file,
    together: () => tab === "thing",
    show: (key) => stillThere(() => turn(key ?? last)),
    turnTo: (id) => turn(at(id)), drawTabs,
  });
  const toCanvas = button("link-button", { onclick: () => place(true) }, "Show on the Canvas");
  const toItsCell = button("link-button", { hidden: "", onclick: () => toCell() }, "Go to its cell");
  const page = shownPage({
    page: () => cell.id, here, title: () => "Web cell page",
    isThere: () => true, isEmpty,
    files: () => files, parts: () => ({ css: cell.css || "", js: cell.js || "" }),
    textOf: (id) => files[at(id)]?.text ?? null,
    idOf: (name) => files.find((file) => file.name === name)?.id,
    waits: () => false, quietly: true,
    chosen: behind.pressed, follow,
    show(id, from) { turn(at(id)); behind.goTo(files[at(id)], from); },
    put: (id, from, to, insert) => files[at(id)].view.dispatch({ changes: { from, to, insert }, userEvent: "input" }),
    emptied: () => turned(),
    tools: [toCanvas], foot: [toItsCell], heard: behind.heard,
  });
  page.root.addEventListener("focusin", onFocus);
  page.place(true);

  const isOn = () => !!cell.live && !isEmpty();
  // Begins the page once it can be seen: a notebook may have a great many.
  const sight = new IntersectionObserver((seen) => {
    if (!waits || !seen.at(-1).isIntersecting) return;
    waits = false;
    page.update("other");
  }, { rootMargin: NEAR });
  function beginInSight() {
    waits = true;
    sight.unobserve(page.root);
    sight.observe(page.root);   // it says at once whether it is in sight
  }
  // There is a page to see now, or none: the cell was made, run or cleared.
  function showPage() {
    page.root.hidden = !isOn();
    if (!isOn()) { waits = false; page.stop(); } else if (!page.runs) beginInSight();
  }

  // With the page on the canvas, its code is to be in sight beside it.
  function seeCode() {
    const { top } = root.getBoundingClientRect();
    const bar = document.querySelector(".bar").getBoundingClientRect().bottom;
    if (top < bar || top > innerHeight * 0.7) window.scrollBy(0, top - bar - 12);
  }
  // A press on the page under the code changes how much code is over it. The page
  // stays where it is on the screen, under the hand.
  function stillThere(change) {
    if (onCanvas || page.root.hidden) { change(); if (onCanvas) seeCode(); return; }
    const top = () => page.root.getBoundingClientRect().top;
    const was = top();
    const back = () => { if (Math.abs(top() - was) > 1) window.scrollBy(0, top() - was); };
    change();
    back();
    requestAnimationFrame(back);
  }

  // ---------------------------------------------------------------- the tabs

  const thing = tabButton("thing");
  function tabButton(key, ...inside) {
    return button(undefined, { role: "tab", "data-tab": key, onclick: () => { turn(key); if (key !== "thing") files[key].view.focus(); } }, ...inside);
  }
  tabs.addEventListener("keydown", (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const all = [...tabs.children];
    const next = all[(all.findIndex((one) => one.getAttribute("aria-selected") === "true") + by + all.length) % all.length];
    turn(next === thing ? "thing" : Number(next.dataset.tab));
    next.focus();
  });

  // How many lines each part has, or how many of them are what is pointed at.
  function drawTabs() {
    const what = behind.under || behind.chosen;
    const mine = what && behind.linesOf(what).mine;
    for (const { id, text, lines } of files) {
      const code = text.trimEnd();
      const n = mine ? mine.get(id).size : code ? code.split("\n").length : 0;
      lines.textContent = n || "";
      lines.dataset.tip = n ? count(n, "line") : "";
      lines.classList.toggle("mine", !!mine);
    }
    if (behind.chosen) { thing.textContent = behind.chosen.name; if (!thing.isConnected) tabs.prepend(thing); } else thing.remove();
    for (const one of tabs.children) {
      const on = one.dataset.tab === String(tab);
      one.setAttribute("aria-selected", String(on));
      one.tabIndex = on ? 0 : -1;
    }
  }

  // key: which part, counted from 0, or "thing".
  function turn(key) {
    if (tab !== key) for (const { view, slide } of files) if (view) slide?.close(view);
    if (key !== "thing") last = key;
    tab = key === "thing" && !behind.chosen ? last : key;
    panes.classList.toggle("together", tab === "thing");
    [...panes.children].forEach((pane, i) => pane.classList.toggle("active", tab === "thing" || i === tab));
    drawTabs();
    behind.drawAbout();
    behind.mark();
    return files[last].view;
  }

  files.forEach((file, i) => {
    const { id, name, language, hint, host, heading, none, lines } = file;
    file.slide = language === "javascript" ? null : sliders({ language, measure: (what) => page.measure(what) });
    const [tabId, paneId] = [`tab-${cell.id}-${language}`, `pane-${cell.id}-${language}`];
    const one = tabButton(i, name, lines);
    one.id = tabId;
    one.setAttribute("aria-controls", paneId);
    tabs.append(one);
    panes.append(el("div", { class: "web-pane", id: paneId, role: "tabpanel", "aria-labelledby": tabId }, el("div", { class: "web-pane-label", "aria-hidden": "true" }, name), heading, none, host));
    file.view = createEditor({ parent: host, doc: file.text, language, keys, paths, hint,
      onFocus: () => { onFocus(); if (tab !== "thing" && tab !== i) turn(i); },
      more: [behind.extensions(file), EditorView.updateListener.of((update) => { if (update.docChanged) changed(file, id, update); })] });
  });

  function changed(file, id, update) {
    cell[id] = update.state.doc.toString();
    readAgain(file);
    behind.changed(file, update);
    drawTabs();
    if (cell.live) {
      if (page.root.hidden && !isEmpty()) turned();
      if (page.runs || page.root.checkVisibility()) page.update("typed"); else if (!isEmpty()) beginInSight();
    }
    edited();
  }

  // ---------------------------------------------------------------- tabs, or side by side

  const isSplit = () => loadSettings().webView === "split";
  const viewButton = button("web-view", { onclick: () => updateSettings({ webView: isSplit() ? "tabs" : "split" }) });
  function showSettings() {
    viewButton.replaceChildren(icon(isSplit() ? "tabs" : "split"));
    viewButton.setAttribute("aria-label", isSplit() ? "Show as tabs" : "Side by side");
    viewButton.dataset.tip = isSplit() ? "Show as tabs, one part at a time" : "Side by side: all three parts at once";
  }
  showSettings();
  panes.before(behind.about);
  turn(0);

  return {
    root,
    editors: files.map(({ view }) => view), viewButton, show: turn, showSettings,
    page: {
      root: page.root, isOn, show: showPage,
      // From its beginning, as Run does it.
      async run() {
        cell.live = true;
        page.root.hidden = !isOn();
        if (page.root.checkVisibility()) await page.run(); else if (isOn()) beginInSight();
      },
      // A file it uses may be different now.
      look() { if (page.runs) page.update("other"); },
      // The page has been put on the canvas, or under its code.
      place(there) {
        onCanvas = there;
        toCanvas.hidden = there;
        toItsCell.hidden = !there;
        page.place(!there);
      },
      // The keyboard, once it was put somewhere else by a button that has gone.
      takeFocus() {
        (onCanvas ? toItsCell : toCanvas).focus({ preventScroll: true });
        if (onCanvas) seeCode(); else page.root.scrollIntoView({ block: "nearest" });
      },
    },
    dispose() {
      sight.disconnect();
      page.dispose();
      for (const { view } of files) view.destroy();
    },
  };
}
