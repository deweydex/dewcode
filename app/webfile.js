// The page an .html file makes, drawn under its text (filepage.js), with the
// stylesheets, scripts and pictures it names in it (pagefiles.js). It runs
// closed off in a sandboxed frame, as a Web cell's page does, so its script
// can't reach dewcode or the student's work.
//
// A link to another page in My work shows that page in the same place. The
// frame never goes anywhere itself: it says which link was pressed, and
// dewcode draws that file in a frame of its own, so a page gets nothing it
// couldn't be given by its own name.
//
// A page that came from someone else waits for Run the first time, as a
// notebook's cells do. A link pressed in a page that runs is followed at once.
//
// Not called pageview.js, because blockers of trackers stop any file of that
// name, and dewcode doesn't start without all of its files (tests/test_site.py).

import { isLive } from "./tree.js";
import * as work from "./work.js";
import { getContent } from "./store.js";
import { framePage } from "./webpage.js";
import { filledIn } from "./pagefiles.js";
import { webFrame, sayLink, webLink } from "./webframe.js";
import { pathIn } from "./addresses.js";
import { readWords, endingOf } from "./files.js";
import { el, icon } from "./ui.js";

export const isPage = (name) => /^html?$/.test(endingOf(name));

// id: the file on show. text(): its text as the student has it now.
export function pageView({ id, text }) {
  let at = id;           // the page drawn: the file's own, or one a link went to
  let trail = [];        // the pages on the way there
  let drawn = null;      // what is in the frame, so an unchanged page is left as it is
  let turn = 0;          // the last to start drawing is the one that shows
  let timer = null;
  let disposed = false;

  const back = el("button", { type: "button", class: "quiet small", onclick: () => { at = trail.pop(); draw(); } });
  const where = el("span", { class: "page-where" });
  const change = el("a", { class: "page-change" });
  const said = el("div", { class: "output" });   // what it prints, and what it couldn't be given
  const node = el("section", { class: "file-made", "aria-label": "The page it makes" },
    el("div", { class: "page-head" }, back, where, change), said);

  const folder = () => work.tree.get(at)?.parent ?? null;
  const nameOf = (which) => work.tree.relativePath(which, work.tree.get(id)?.parent ?? null);
  const here = () => { const { name } = work.tree.get(at); return { name, page: name, folder: folder() }; };
  const frame = webFrame(said, { here, onLink: follow });

  function sayWhere() {
    back.hidden = !trail.length;
    if (trail.length) back.textContent = `\u2039 ${nameOf(trail[trail.length - 1])}`;
    where.replaceChildren(...(at === id ? ["The page it makes"] : [el("code", {}, nameOf(at))]));
    change.hidden = at === id;
    change.href = `#/f/${at}`;
    change.textContent = `Change ${work.tree.get(at)?.name}`;
  }

  const run = () => work.run({ patches: [{ id, arrived: false }] });   // the change draws it
  const waiting = el("div", { class: "page-waits" },
    el("button", { type: "button", class: "run-button", "data-tip": "Run this page", onclick: run }, icon("run"), "Run"),
    el("span", {}, "This page came from outside dewcode, so nothing in it runs until you press Run."));

  async function draw() {
    const mine = ++turn;
    clearTimeout(timer);
    if (work.tree.get(id)?.arrived) { said.replaceChildren(waiting); return; }
    waiting.remove();
    if (at !== id && !isLive(work.tree.get(at))) { at = id; trail = []; }
    await work.settled();
    const html = at === id ? text() : readWords(await getContent(at).catch(() => null) || new Uint8Array())?.text ?? "";
    const page = html.trim() ? await filledIn({ source: html }, folder(), { blank: true }) : null;
    if (disposed || mine !== turn) return;
    sayWhere();
    const made = page && framePage(page);
    if (made === drawn?.made && at === drawn?.at) return;
    drawn = { made, at };
    if (page) frame.show(page, `${work.tree.get(at).name}, the page`);
    else { frame.clear(); said.append(el("p", { class: "note" }, "There is nothing in this page yet.")); }
  }

  function follow(to) {
    const path = pathIn(to);
    if (path === null) { sayLink(said, webLink(to), ", outside My work. It can't be shown here."); return; }
    // A folder's address is its index.html, as on a website.
    const there = work.tree.resolve(path, folder());
    const item = there?.kind === "folder" ? work.tree.resolve("index.html", there.id) : there;
    if (item?.kind === "file" && isPage(item.name)) {
      if (item.id === at) return;
      trail.push(at);
      at = item.id;
      draw().then(() => { if (!disposed && !back.hidden && document.activeElement?.tagName === "IFRAME") back.focus(); });
    } else if (item?.kind === "file") {
      sayLink(said, el("a", { href: `#/f/${item.id}` }, path), ", which isn't a web page.");
    } else sayLink(said, el("code", {}, path), ", and there is no page there in My work.");
  }

  // A stylesheet, a picture or another page changed: drawn again if this page
  // is any different for it.
  const offWork = work.onChange(() => { clearTimeout(timer); timer = setTimeout(draw, 200); });
  sayWhere();
  draw();

  return {
    node, draw,
    dispose() {
      disposed = true;
      clearTimeout(timer);
      offWork();
      frame.dispose();
    },
  };
}
