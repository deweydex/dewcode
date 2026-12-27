// The Canvas of a website (sitepage.js): the page as a browser shows it, beside
// the code that makes it. There is no button to bring it up to date. What can be
// changed in the page while it runs is changed at once, as it is typed: its CSS,
// its words, its pictures. Where that can't be done, since a script changed or
// there is another box on the page, it starts again after a pause in the typing,
// scrolled to where it was.
//
//   const canvas = siteCanvas(site);
//   box.append(canvas.root);
//   canvas.update("typed");       // the site's files are different now
//
// It is closed off in a sandboxed frame, as a Web cell's page is (webframe.js),
// so its script can't reach dewcode or the student's work. It never goes
// anywhere itself: it says which link was pressed, and the site opens that page.
// A page that came from someone else waits for Run the first time.
//
// site, which sitepage.js gives:
//   page()                  the id of the page on show
//   files()                 what it is made of, itself first: { id, name, text, read }, read by readCode
//   textOf(id)              what a file holds, if it is open to be changed; or null
//   waits(), run()          it came from elsewhere, and Run was pressed
//   chosen()                what is chosen on it, for when it starts again: { n, steps }, or null
//   goTo(id)                a link to another page was pressed
//   show(id, from)          the code at that place is asked for
//   put(id, from, to, words)  a change to the code
//   make(folder, name)      a file that isn't there is to be made
//   back                    the button that goes back to the page before this one
//   heard                   what happens on the page: { chosen, under, still, gone, writing, wrote,
//                           written, notItsWords, escape, undo }. Each is given what inpage.js says of a
//                           thing, its rules and asks as where they are: { file, from, to } and { file, spans }

import { pathIn } from "./addresses.js";
import { beside } from "./inpage.js";
import { changesBetween, pictureOf } from "./livepage.js";
import { appendOutput } from "./outputs.js";
import { STAMP, betweenQuotes, looseNames, readCode, stamped } from "./pagecode.js";
import { base64, filledIn } from "./pagefiles.js";
import { gliding } from "./settings.js";
import { isPage, pagesIn } from "./site.js";
import { stuckWords, watchPage } from "./stuck.js";
import { isLive } from "./tree.js";
import { el, icon } from "./ui.js";
import { leftOut, sayLink, sayMissing, webLink } from "./webframe.js";
import { framePage } from "./webpage.js";
import * as work from "./work.js";

// How long a pause in the typing is, in ms, before the page starts again. Code
// with a bracket still open is waited for longer, and then its error is said.
const PAUSE = 500;
const UNFINISHED = 2500;
const TO_SAY = 900;       // and before what is wrong with a name is said
const FEW = 4;            // how many such names are said at once
const SCREENS = [["fit", null, "As wide as the Canvas"], ["phone", 390, "Phone"], ["tablet", 768, "Tablet"], ["laptop", 1280, "Laptop"]];   // icon, width in pixels, name

export function siteCanvas(site) {
  let current = null;      // the page on show: { frame, out, picture, lists, tags }
  let coming = null;       // the one that takes its place once it has loaded
  let next = null;         // what the next is to be made of
  let timer = null;        // until it starts
  let sayTimer = null;
  let wanted = null;       // why the next look at the files is wanted
  let busy = false;
  let disposed = false;
  let pointing = false;
  let screen = null;       // a width to show the page at, or null for the Canvas's own
  let typing = null;       // words being typed on the page: { string, on }, as write() has it
  let y = 0;               // how far down the page is,
  let yOf = null;          // and which page that is of
  let shape = null;        // { width, on }: how wide it is, and which @media lines are on

  // ---------------------------------------------------------------- its parts

  const mode = (on, words, tip) => el("button", { type: "button", "aria-pressed": String(on === pointing), "data-tip": tip, onclick: () => point(on) }, words);
  const use = mode(false, "Use the page", "Buttons and links on the page do what they do");
  const pick = mode(true, "Point and change", "Press anything on the page to see the code behind it");
  const screens = SCREENS.map(([sign, wide, name]) => {
    const words = wide ? `${name}, ${wide} pixels wide` : name;
    return el("button", { type: "button", "aria-label": words, "data-tip": words, "aria-pressed": String(wide === screen), onclick: () => showAt(wide) }, icon(sign));
  });
  const again = el("button", { type: "button", class: "quiet", "aria-label": "Start the page again", "data-tip": "Start the page again", onclick: () => update("again") }, icon("restart"));
  const tools = el("div", { class: "site-tools" }, site.back, el("div", { class: "segmented", role: "group", "aria-label": "What a press on the page does" }, use, pick),
    el("div", { class: "segmented", role: "group", "aria-label": "Screen" }, ...screens), again);

  const waiting = el("div", { class: "site-note" },
    el("p", {}, "This page came from outside dewcode, so nothing in it runs until you press Run."),
    el("button", { type: "button", class: "run-button", "data-tip": "Run this page", onclick: () => site.run() }, icon("run"), "Run"));
  // For a page with nothing in it, with something to start from.
  const empty = () => el("div", { class: "site-note" },
    el("p", {}, `There is nothing in this page yet. Write some HTML in ${here().name}, or start from:`),
    el("div", { class: "site-starts" }, ...site.starts().map(({ words, run }) => el("button", { type: "button", onclick: run }, words))));
  const stage = el("div", { class: "site-stage" });
  const width = el("p", { class: "site-width" });
  const lacks = el("div", { class: "output" });      // the files it names and couldn't be given
  const loose = el("div", { class: "output" });      // the names in its code that nothing has
  const said = el("div", { class: "site-says", role: "region", "aria-label": "What the page says", tabindex: "0" }, lacks, loose);
  const root = el("section", { class: "site-canvas", "aria-label": "The page it makes" }, tools, stage, width, said);

  const folder = () => work.tree.get(site.page())?.parent ?? null;
  const here = () => { const { name } = work.tree.get(site.page()); return { name, page: name, folder: folder() }; };
  const placeOf = (id, from) => { const { name, text } = site.files().find((file) => file.id === id) || { name: "", text: "" }; return { name, line: text.slice(0, from).split("\n").length }; };
  const toCode = (words, id, from) => el("button", { type: "button", class: "link-button", onclick: () => site.show(id, from) }, words);

  // ---------------------------------------------------------------- what the files hold

  const inStore = new Map();   // id -> { written, bytes, packed }, so a picture isn't read again at each letter
  const isKept = (id) => inStore.get(id)?.written === work.tree.get(id)?.written;
  async function bytesFor(ids) {
    const other = ids.filter((id) => site.textOf(id) === null && !isKept(id));
    if (other.length) for (const [id, bytes] of await work.bytesFor(other)) inStore.set(id, { written: work.tree.get(id)?.written, bytes });
    return new Map(ids.map((id) => [id, site.textOf(id) === null ? inStore.get(id)?.bytes : new TextEncoder().encode(site.textOf(id))]).filter(([, bytes]) => bytes));
  }
  async function pack(items) {
    const bytes = await bytesFor(items.map((item) => item.id));
    return new Map(await Promise.all(items.map(async ({ id }) => {
      if (site.textOf(id) !== null) return [id, await base64(bytes.get(id))];
      const kept = inStore.get(id);
      kept.packed ??= await base64(kept.bytes);
      return [id, kept.packed];
    })));
  }

  // The rules, the names asked for and the @media lines of all its files, each
  // with the file it is in: the page on the screen has them by their numbers.
  function listsOf(files) {
    const all = (what) => files.flatMap(({ id, read }) => read[what].map((one) => ({ ...one, file: id })));
    return { rules: all("rules"), asks: all("asks"), media: all("media") };
  }
  const forPage = ({ rules, asks, media }) => ({ rules: rules.map(({ selector, when }) => ({ selector, when })), asks: asks.map(({ selector }) => selector), media: media.map(({ when }) => when) });
  function whereabouts({ rules, asks, ...about }) {
    const { lists } = current;
    return { ...about, rules: rules.flatMap(({ i, on }) => (lists.rules[i] ? [{ ...lists.rules[i], on }] : [])), asks: asks.flatMap((i) => lists.asks[i] || []) };
  }

  // ---------------------------------------------------------------- up to date

  // why: "typed", for a change to what is open here; "other", for a file that
  // was changed elsewhere, or another page; "again", to start it from the
  // beginning. What is asked for while it is looking is done after that, once.
  const WHY = ["typed", "other", "again"];
  async function update(why) {
    if (!wanted || WHY.indexOf(why) > WHY.indexOf(wanted)) wanted = why;
    if (busy) return;
    busy = true;
    try {
      while (wanted && !disposed) {
        const now = wanted;
        wanted = null;
        await look(now);
      }
    } finally { busy = false; }
  }

  async function look(why) {
    const at = site.page();
    if (!isLive(work.tree.get(at))) return;
    if (site.waits()) { stop(waiting); return; }
    if (why !== "typed") await work.settled();
    const files = site.files();
    const [html] = files;
    if (!html.text.trim()) {
      // Emptied, perhaps for something else to be pasted in its place.
      clearTimeout(timer);
      timer = setTimeout(() => stop(empty()), why === "typed" ? PAUSE : 0);
      return;
    }
    const source = stamped(html.text, html.read.things);
    const page = await filledIn({ source }, folder(), { blank: true, bytesFor, pack });
    if (disposed || at !== site.page()) return;
    next = { page, picture: pictureOf(at, source, page), lists: listsOf(files), tags: html.read.things.map(({ tag }) => tag).join(), why, first: !current };
    saySoon(why === "typed" ? TO_SAY : 0);
    if (why !== "again" && coming) {
      // It has the files as they were, and hears of a change once it has loaded.
      if (changesBetween(coming.picture, next.picture)) return;
    } else if (why !== "again" && current && goOn()) { clearTimeout(timer); return; }
    clearTimeout(timer);
    // Taking a link out of the words is a change to what is on the page: it
    // starts again once the typing there is done.
    if (typing && why !== "again") return;
    timer = setTimeout(begin, why !== "typed" ? 0 : files.every(({ read }) => read.whole) ? PAUSE : UNFINISHED);
  }

  // Changes the page as it runs, and says whether it could.
  function goOn() {
    const changes = changesBetween(current.picture, next.picture);
    // It will start again, but what its rules and names are now is of use before that.
    Object.assign(current, changes ? next : { lists: next.lists });
    send({ kind: "now", changes: changes || [], ...forPage(next.lists) });
    if (changes) sayWidth();
    return !!changes;
  }

  function begin() {
    coming?.frame.remove();
    const { page, picture, lists, tags, why, first } = next;
    const { id, name } = work.tree.get(site.page());
    if (yOf !== id) [yOf, y] = [id, 0];
    const frame = el("iframe", { class: "web-frame coming", sandbox: "allow-scripts allow-modals", title: `${name}, the page` });
    frame.srcdoc = framePage(page, "", { name, first: beside({ stamp: STAMP, ...forPage(lists), pointing, chosen: site.chosen(), y, quiet: why === "typed" || (why === "other" && !first) }) });
    const mine = { frame, out: el("div", { class: "output" }), page, picture, lists, tags };
    coming = mine;
    if (![...stage.children].some((shown) => shown.localName === "iframe")) stage.replaceChildren();
    stage.append(frame);
    fit();
    watchPage(frame, {
      stopped(alone) {
        if (coming !== mine && current !== mine) return;
        stop(null);
        const out = el("div", { class: "output" });
        appendOutput(out, stuckWords(alone, true));
        said.append(out);
      },
      redraw() { if (coming === mine || (current === mine && !coming)) { stop(null); update("other"); } },
    });
  }

  function arrived(chosen) {
    const hadKeyboard = current && document.activeElement === current.frame;
    current?.frame.remove();
    current?.out.remove();
    current = coming;
    coming = typing = null;
    current.frame.classList.remove("coming");
    // It stays on the page, where Ctrl+Z takes back what was typed there.
    if (hadKeyboard) current.frame.focus({ preventScroll: true });
    for (const shown of [...stage.children]) if (shown !== current.frame) shown.remove();
    for (const old of [...said.children]) if (old !== lacks && old !== loose) old.remove();
    said.append(current.out);
    sayWidth();
    if (chosen) site.heard.still(whereabouts(chosen)); else site.heard.gone();
    if (next && next.picture !== current.picture) update("typed");
  }

  // Takes the page away, with note in its place.
  function stop(note) {
    clearTimeout(timer);
    clearTimeout(sayTimer);
    for (const one of [current, coming]) { one?.frame.remove(); one?.out.remove(); }
    current = coming = next = typing = null;
    stage.replaceChildren(...[note].filter(Boolean));
    for (const box of [...said.children]) if (box !== lacks && box !== loose) box.remove();
    for (const box of [lacks, loose, width]) box.replaceChildren();
    site.heard.gone();
  }

  const send = (message) => current?.frame.contentWindow?.postMessage({ dewcode: 1, ...message }, "*");

  // ---------------------------------------------------------------- what it says

  function onMessage(e) {
    const { data } = e;
    const from = [coming, current].find((one) => one && e.source === one.frame.contentWindow);
    if (!from || data?.dcweb !== 1) return;
    const { out } = from;
    if (data.kind === "log") say(out, { type: "stream", name: data.name === "stderr" ? "stderr" : "stdout", text: String(data.text) });
    else if (data.kind === "error") sayError(out, String(data.text));
    else if (data.kind === "missing") sayMissing(out, data.path, from.page, here());
    else if (data.kind === "box") out.append(el("p", { class: "note" }, `The page opens a box as it starts, with ${data.name}(). It waits while you type. `, el("button", { type: "button", class: "link-button", onclick: () => update("again") }, "Start the page again")));
    else if (data.kind === "ready" && from === coming) arrived(data.chosen);
    if (from !== current) return;
    if (data.kind === "link" && typeof data.to === "string") follow(data.to);
    else if (data.kind === "scroll") y = Number(data.y) || 0;
    else if (data.kind === "wide") { shape = data; sayWidth(); }
    else if (data.kind === "escape" || data.kind === "undo") site.heard[data.kind]();
    else if (data.kind === "wrote") {
      if (typing?.string) putString(typing.string, String(data.now[0] ?? "")); else if (typing?.on) site.heard.wrote(data.n, data.now);
    } else if (data.kind === "written") {
      typing = null;
      site.heard.written(whereabouts(data));
      if (next && next.picture !== current.picture) update("typed");
    } else if (["chosen", "under", "still", "writing", "not-its-words", "write"].includes(data.kind) && sameThings()) {
      const about = data.chain ? whereabouts(data) : null;
      if (data.kind === "write") write(about);
      else if (data.kind === "writing") { if (typing) typing.on = true; site.heard.writing(data.n); }
      else if (data.kind === "not-its-words") { typing = null; site.heard.notItsWords(about); }
      else site.heard[data.kind](about);
    }
  }
  // While the page is about to start again with other things in it, a number
  // means one thing there and another in the file.
  const sameThings = () => !next || current.tags === next.tags;
  window.addEventListener("message", onMessage);

  function say(out, output, more) {
    const atEnd = said.scrollTop + said.clientHeight >= said.scrollHeight - 20;
    appendOutput(out, output, more);
    if (atEnd) said.scrollTop = said.scrollHeight;
  }
  // An error, with the way to the line it is about.
  function sayError(out, text) {
    if (text.includes("dewcode is holding this page's box back")) return;
    const [, name, line] = /\((.+), line (\d+)\)$/.exec(text) || [];
    const item = name && work.tree.resolve(pathIn(name) ?? "", folder());
    const file = item && site.files().find(({ id }) => id === item.id);
    const from = file ? file.text.split("\n").slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0) : 0;
    say(out, { type: "error", text }, { under: () => (file ? [toCode(`Go to line ${line}`, file.id, from)] : []) });
  }

  function saySoon(wait) {
    clearTimeout(sayTimer);
    sayTimer = setTimeout(async () => {
      if (!next || disposed) return;
      lacks.replaceChildren(...leftOut(next.page, here()).map((box, i) => { if (next.page.missing[i]) box.append(...makeIt(next.page.missing[i])); return box; }), ...site.unused().map(sayUnused));
      loose.replaceChildren(...(await lost()).map(sayLoose));
    }, wait);
  }
  // A stylesheet, a script or a page that isn't there can be made.
  function makeIt({ path, folder: from }) {
    const cut = path.lastIndexOf("/") + 1;
    const [into, name] = [work.tree.folderAt(path.slice(0, cut), from), path.slice(cut)];
    if (into === undefined || !/.\.(css|js|html?)$/i.test(name) || work.tree.nameProblem(name, "file", into)) return [];
    return [el("button", { type: "button", class: "small", onclick: () => site.make(into, name) }, `Make ${name}`)];
  }
  function sayUnused({ id, name }) {
    return el("p", { class: "note" }, `${here().name} has no line for `, toCode(name, id, 0), `, so nothing in ${name} is on the page yet. `,
      el("button", { type: "button", class: "small", onclick: () => site.join(id) }, "Add the line"));
  }
  // The names in its code that nothing on the page has. One in a stylesheet may
  // be for another page beside this one, which is read only then.
  async function lost() {
    const files = site.files();
    const found = looseNames([files[0].read], files);
    const others = found.length ? pagesIn(work.tree, folder()).filter((page) => page.id !== site.page()) : [];
    if (!others.length) return found.slice(0, FEW);
    const bytes = await bytesFor(others.map((page) => page.id));
    const reads = [...bytes.values()].map((one) => readCode("html", new TextDecoder().decode(one)));
    return looseNames([files[0].read, ...reads], files).slice(0, FEW);
  }
  function sayLoose({ file, mark, name, from, to, near }) {
    const place = placeOf(file, from);
    return el("p", { class: "note loose" }, toCode(`${place.name}, line ${place.line}`, file, from), `, looks for ${mark}${name}, and nothing on the page has that name.${near ? ` Is it ${mark}${near}?` : ""} `,
      near && el("button", { type: "button", class: "small", onclick: () => site.put(file, from, to, near) }, `Change to ${mark}${near}`));
  }

  function follow(to) {
    const path = pathIn(to);
    if (path === null) { sayLink(current.out, webLink(to), ", outside My work. It can't be shown here."); return; }
    // A folder's address is its index.html, as on a website.
    const there = work.tree.resolve(path, folder());
    const item = there?.kind === "folder" ? work.tree.resolve("index.html", there.id) : there;
    if (item?.kind === "file" && isPage(item.name)) { if (item.id !== site.page()) site.goTo(item.id); }
    else if (item?.kind === "file") sayLink(current.out, el("a", { href: `#/f/${item.id}` }, path), ", which isn't a web page.");
    else sayLink(current.out, el("code", {}, path), ", and there is no page there in My work.");
  }

  // ---------------------------------------------------------------- how wide it is

  function fit() {
    const [w, h] = [stage.clientWidth, stage.clientHeight];
    if (!w) return;
    const wide = screen ?? w;
    const scale = Math.min(1, w / wide);
    for (const one of [current, coming]) {
      if (one) Object.assign(one.frame.style, { width: `${wide}px`, height: `${h / scale}px`, left: `${Math.max(0, (w - wide) / 2)}px`, transform: scale < 1 ? `scale(${scale})` : "" });
    }
    sayWidth();
  }
  function showAt(wide) {
    screen = wide;
    screens.forEach((button, i) => button.setAttribute("aria-pressed", String(SCREENS[i][1] === wide)));
    fit();
  }
  const resized = new ResizeObserver(() => requestAnimationFrame(fit));
  resized.observe(stage);

  function sayWidth() {
    if (!current || !shape || !stage.clientWidth) { width.replaceChildren(); return; }
    const scale = Math.min(1, stage.clientWidth / (screen ?? stage.clientWidth));
    const on = current.lists.media.filter((one, i) => one.widths.length && shape.on[i]);
    const lines = on.map(({ file, from, to }) => {
      const [start, end] = [placeOf(file, from), placeOf(file, to)];
      return [" ", toCode(`Lines ${start.line} to ${end.line} of ${start.name}`, file, from), " are on at this width."];
    });
    // The widths in its own CSS, each to be pressed to see the page there.
    const widths = [...new Set(current.lists.media.flatMap((one) => one.widths))].sort((a, b) => a - b);
    const numbers = widths.flatMap((wide, i) => [i ? (i < widths.length - 1 ? ", " : " and ") : "",
      el("button", { type: "button", class: "link-button", "aria-label": `${wide} pixels`, "data-tip": `See the page ${wide} pixels wide`, "aria-pressed": String(wide === screen), "data-wide": wide, onclick: () => showAt(wide) }, String(wide))]);
    const held = width.contains(document.activeElement) ? document.activeElement.dataset.wide : null;
    width.replaceChildren(`${shape.width} pixels wide${scale < 0.995 ? `, shown at ${Math.round(scale * 100)}%` : ""}.`, ...lines.flat(), ...(widths.length ? [" The CSS changes at ", ...numbers, "."] : []));
    if (held) width.querySelector(`[data-wide="${held}"]`)?.focus();
  }

  // ---------------------------------------------------------------- what is done to it

  function point(on) {
    pointing = on;
    use.setAttribute("aria-pressed", String(!on));
    pick.setAttribute("aria-pressed", String(on));
    send({ kind: "point", on });
    site.heard.under(null);
  }

  // Where the words of what was pressed come from, about being what inpage.js
  // told of it. Null for no words, or for none that are written anywhere:
  //   { here: true }                    the HTML has them, to be typed over
  //   { here: true, file, from, to }    one string in a script has them, all of them
  //   { here: false, file, from }       a script puts them together, this being its longest piece
  function wordsOf({ n, steps, words, inside }) {
    if (!words?.trim() || !current) return null;
    const thing = steps.length ? null : site.files()[0].read.things[n];
    const there = thing && current.picture.doc.querySelector(`[${STAMP}="${n}"]`);
    if (there?.textContent === words && there.querySelectorAll("*").length === inside) return thing.words ? { here: true } : null;
    if (inside) return null;
    const strings = site.files().flatMap(({ id, read }) => read.quoted.map((one) => ({ ...one, file: id })));
    const whole = strings.filter((one) => one.whole && one.words === words);
    if (whole.length === 1) return { here: true, ...whole[0] };
    const [piece] = strings.filter((one) => /\p{L}{2}/u.test(one.words) && words.includes(one.words.trim())).sort((one, other) => other.words.length - one.words.length);
    return piece ? { ...piece, here: false } : null;
  }
  function write(about) {
    const place = wordsOf(about);
    if (!place) return;
    if (!place.here) { site.heard.notItsWords(about); return; }
    typing = { string: place.file ? place : null };
    current.frame.focus();
    send({ kind: "write", n: about.n, steps: about.steps, words: about.words, inside: about.inside, once: !!place.file });
  }
  // Into the script that had them, which starts the page again.
  function putString({ file, from, to, written }, now) {
    const text = site.textOf(file);
    if (text.slice(from, to) === written) site.put(file, from, to, betweenQuotes(now, text[to]));
  }

  return {
    root, update, wordsOf, write, point, bytesFor,
    get pointing() { return pointing; },
    choose: (n) => send({ kind: "choose", n, see: true, gliding: gliding() }),
    glow: (what) => send({ kind: "glow", ...what }),
    // While a size is changed: whose, and which. Nothing, once it is done.
    measure: (what) => send({ kind: "measure", ...what }),
    // The keyboard goes to the switch between using the page and pointing at it.
    control: () => (pointing ? use : pick),
    dispose() {
      disposed = true;
      clearTimeout(timer);
      clearTimeout(sayTimer);
      resized.disconnect();
      window.removeEventListener("message", onMessage);
    },
  };
}
