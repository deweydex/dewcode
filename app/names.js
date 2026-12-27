// The names the code has made, in the Python panel: a number, a word or
// anything else that is short has its value beside its name. What is longer, a
// list or a table, has a triangle, and opens to show all of what is in it.
//
//   const names = namesView({ whole });
//   names.show(variables);     // after each run, as Engine's onVariables gives them
//
// whole(name)   asks Python for what is in one: { rows, more } and perhaps a
//               head, or { text, more } (python/dewcode_values.py), or null

import { el } from "./ui.js";

const WAIT = 250;   // ms Python may take to say before the reader is told it is busy

function table({ head, rows, more, moreColumns = 0 }) {
  const named = rows.some(([first]) => first);   // what is in a set has no place
  const cells = (row, tag) => row.slice(named ? 0 : 1).map((text, i) => el(named && i === 0 ? "th" : tag, {}, text));
  const left = [more && `${more} more ${more === 1 ? "row" : "rows"}`, moreColumns && `${moreColumns} more ${moreColumns === 1 ? "column" : "columns"}`].filter(Boolean);
  return [
    el("table", {}, head && el("thead", {}, el("tr", {}, ...head.map((text) => el("th", {}, text)))), el("tbody", {}, ...rows.map((row) => el("tr", {}, ...cells(row, "td"))))),
    left.length > 0 && el("p", { class: "panel-note" }, `And ${left.join(", ")}.`),
  ].filter(Boolean);
}

const written = ({ text, more }) => [el("pre", {}, text), more > 0 && el("p", { class: "panel-note" }, `And ${more} more characters.`)].filter(Boolean);

export function namesView({ whole }) {
  const root = el("div", { class: "names" });
  const open = new Set();   // the names that are open, and stay so from run to run
  const inside = new Map(); // name -> where all of it is shown, kept so that nothing jumps while Python is asked again
  let before = null;        // what each was after the last run: name -> type and value

  async function fill(name) {
    const box = inside.get(name);
    const slow = setTimeout(() => { if (!box.childElementCount) box.replaceChildren(el("p", { class: "panel-note" }, "Python is busy. This opens when the code is done.")); }, WAIT);
    const what = await whole(name).catch(() => null);
    clearTimeout(slow);
    if (inside.get(name) !== box) return;
    const { scrollTop, scrollLeft } = box;
    box.replaceChildren(...(!what ? [el("p", { class: "panel-note" }, "Python no longer has this.")] : what.text !== undefined ? written(what) : table(what)));
    Object.assign(box, { scrollTop, scrollLeft });
  }

  function row({ name, type, value, opens }) {
    const changed = before && before.get(name) !== `${type} ${value}`;
    const said = [el("b", { class: "name" }, name), " ", el("span", { class: "value" }, value === type ? "" : value), " ", el("span", { class: "type" }, type), changed && el("span", { class: "visually-hidden" }, " changed")];
    if (!opens) return el("li", { "data-changed": changed ? "" : null }, el("div", { class: "name-line" }, ...said));
    if (!inside.has(name)) inside.set(name, el("div", { class: "whole", tabindex: "0", role: "group", "aria-label": `What is in ${name}` }));
    const details = el("details", { ...(open.has(name) && { open: "" }) }, el("summary", { class: "name-line" }, ...said), inside.get(name));
    details.addEventListener("toggle", () => {
      if (details.open === open.has(name)) return;
      if (details.open) { open.add(name); fill(name); } else open.delete(name);
    });
    return el("li", { "data-changed": changed ? "" : null }, details);
  }

  function show(variables) {
    const longer = new Set(variables.filter(({ opens }) => opens).map(({ name }) => name));
    for (const name of [...inside.keys()]) if (!longer.has(name)) { inside.delete(name); if (variables.length) open.delete(name); }
    const at = root.contains(document.activeElement) && document.activeElement.querySelector(".name")?.textContent;
    root.replaceChildren(variables.length
      ? el("ul", {}, ...variables.map(row))
      : el("p", { class: "panel-note" }, "Names your code makes appear here after it runs."));
    if (at) [...root.querySelectorAll("summary")].find((one) => one.querySelector(".name").textContent === at)?.focus({ preventScroll: true });
    before = variables.length ? new Map(variables.map(({ name, type, value }) => [name, `${type} ${value}`])) : null;
    for (const name of open) if (inside.has(name)) fill(name);
  }
  show([]);
  return { root, show };
}
