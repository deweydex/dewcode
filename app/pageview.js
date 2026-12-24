// The page an .html file makes, drawn under its text (filepage.js), with the
// stylesheets, scripts and pictures it names in it (pagefiles.js). It runs
// closed off in a sandboxed frame, as a Web cell's page does, so its script
// can't reach dewcode or the student's work.
//
// A link to another page in My work shows that page in the same place. The
// frame never goes anywhere itself: it says which link was pressed, and
// dewcode draws that file in a frame of its own, so a page gets nothing it
// couldn't be given by its own name.

import { isLive, joinPath } from "./tree.js";
import * as work from "./work.js";
import { getContent } from "./store.js";
import { framePage } from "./webpage.js";
import { filledIn, PAGE_MOST } from "./pagefiles.js";
import { pathIn } from "./addresses.js";
import { readWords, endingOf } from "./textfile.js";
import { el } from "./ui.js";

export const isPage = (name) => /^html?$/.test(endingOf(name));

// id: the file on show. text(): its text as the student has it now.
export function pageView({ id, text }) {
  let at = id;           // the page drawn: the file's own, or one a link went to
  let trail = [];        // the pages on the way there
  let frame = null;
  let drawn = null;      // what is in the frame, so an unchanged page is left as it is
  let turn = 0;          // the last to start drawing is the one that shows
  let timer = null;
  let tooBig = [];
  let disposed = false;

  const back = el("button", { type: "button", class: "quiet small", onclick: () => { at = trail.pop(); draw(); } });
  const where = el("span", { class: "page-where" });
  const change = el("a", { class: "page-change" });
  const said = el("div", { class: "output" });   // what it prints, and what it couldn't be given
  const node = el("section", { class: "file-made", "aria-label": "The page it makes" },
    el("div", { class: "page-head" }, back, where, change), said);

  const folder = () => work.tree.get(at)?.parent ?? null;
  const nameOf = (which) => work.tree.relativePath(which, work.tree.get(id)?.parent ?? null);

  function sayWhere() {
    back.hidden = !trail.length;
    if (trail.length) back.textContent = `\u2039 ${nameOf(trail[trail.length - 1])}`;
    where.replaceChildren(...(at === id ? ["The page it makes"] : [el("code", {}, nameOf(at))]));
    change.hidden = at === id;
    change.href = `#/f/${at}`;
    change.textContent = `Change ${work.tree.get(at)?.name}`;
  }

  async function draw() {
    const mine = ++turn;
    clearTimeout(timer);
    if (at !== id && !isLive(work.tree.get(at))) { at = id; trail = []; }
    await work.settled();
    const html = at === id ? text() : readWords(await getContent(at).catch(() => null) || new Uint8Array())?.text ?? "";
    const page = html.trim() ? await filledIn({ source: html }, folder(), { blank: true }) : null;
    if (disposed || mine !== turn) return;
    sayWhere();
    const made = page && framePage(page);
    if (made === drawn?.made && at === drawn?.at) return;
    drawn = { made, at };
    if (!page) { frame = null; said.replaceChildren(el("p", { class: "note" }, "There is nothing in this page yet.")); return; }
    // So the page below stays still until the new one says how tall it is.
    said.style.minHeight = frame ? `${said.offsetHeight}px` : "";
    tooBig = page.tooBig;
    frame = el("iframe", { class: "web-frame", sandbox: "allow-scripts allow-modals", title: `${work.tree.get(at).name}, the page` });
    frame.srcdoc = made;
    said.replaceChildren(frame, ...page.missing.map(missing), ...(tooBig.length
      ? [el("p", { class: "note" }, `Left out: ${tooBig.map((i) => i.name).join(", ")}. A page shown here can carry ${PAGE_MOST / 1024 / 1024} MB of files.`)] : []));
  }

  // A file the page names that isn't where it says: where it was looked for,
  // and the path to it if My work has it somewhere else.
  function missing({ path, folder: base, from = null, line = null }) {
    const code = (words) => el("code", {}, words);
    const cut = path.lastIndexOf("/") + 1;
    const found = work.tree.named(path.slice(cut)).filter((i) => i.kind === "file");
    const who = from || work.tree.get(at);
    const there = work.tree.resolve(path, base);
    const said = el("p", {}, `${who.name} looked for `, code(path.slice(cut)), " in ", code(joinPath(work.tree.pathOf(base), path.slice(0, cut))));
    if (there?.kind === "file") said.append(". It is there, but its name was put together as the JavaScript ran, and a page here is given only the files named in full in its code: write the whole name in quotes somewhere in it.");
    else if (found.length) said.append(`, and it isn't there. From ${who.name}, its path is `, code(`"${work.tree.relativePath(found[0].id, base)}"`), ".");
    else said.append(`, and there is nothing called ${path.slice(cut)} in My work. Add it with + at the top of the column.`);
    if (line) said.append(` It is named on line ${line}.`);
    return el("div", { class: "error", role: "alert", "data-path": path }, el("div", { class: "missing" }, said));
  }

  function say(note) {
    const last = said.querySelector(".link-note");
    if (last) last.replaceWith(note); else said.append(note);
  }

  function follow(to) {
    const path = pathIn(to);
    if (path === null) {
      const web = /^(https?:)?\/\//i.test(to);
      say(el("p", { class: "note link-note" }, "That link goes to ", web ? el("a", { href: to, target: "_blank", rel: "noopener" }, to) : to, ", outside My work. It can't be shown here."));
      return;
    }
    // A folder's address is its index.html, as on a website.
    const there = work.tree.resolve(path, folder());
    const item = there?.kind === "folder" ? work.tree.resolve("index.html", there.id) : there;
    if (item?.kind === "file" && isPage(item.name)) {
      if (item.id === at) return;
      trail.push(at);
      at = item.id;
      draw().then(() => { if (!disposed && !back.hidden && document.activeElement?.tagName === "IFRAME") back.focus(); });
    } else if (item?.kind === "file") {
      say(el("p", { class: "note link-note" }, "That link goes to ", el("a", { href: `#/f/${item.id}` }, path), ", which isn't a web page."));
    } else say(el("p", { class: "note link-note" }, "That link goes to ", el("code", {}, path), `, and there is no page there in My work.`));
  }

  function print(name, text) {
    const last = said.lastElementChild;
    if (last?.classList.contains("stream") && last.dataset.name === name) last.textContent += text;
    else said.append(el("pre", { class: "stream", "data-name": name }, text));
  }

  function onMessage(e) {
    const data = e.data;
    if (!frame || e.source !== frame.contentWindow || data?.dcweb !== 1) return;
    if (data.kind === "size") {
      frame.style.height = `${Math.min(Math.max(Number(data.h) || 0, 80), 900)}px`;
      said.style.minHeight = "";
    }
    else if (data.kind === "log") print(data.name === "stderr" ? "stderr" : "stdout", String(data.text));
    else if (data.kind === "error") said.append(el("div", { class: "error", role: "alert" }, el("pre", {}, String(data.text))));
    else if (data.kind === "missing" && typeof data.path === "string") {
      if (tooBig.includes(work.tree.resolve(data.path, folder()))) return;
      if (![...said.querySelectorAll("[data-path]")].some((box) => box.dataset.path === data.path)) said.append(missing({ path: data.path, folder: folder() }));
    } else if (data.kind === "link" && typeof data.to === "string") follow(data.to);
  }
  window.addEventListener("message", onMessage);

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
      window.removeEventListener("message", onMessage);
    },
  };
}
