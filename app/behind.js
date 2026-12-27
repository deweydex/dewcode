// The code behind a page on show (shownpage.js): what was pressed on the page,
// or is pointed at there, and the lines it comes from in each of the files that
// make it. They are marked in the editors, or shown together with the rest
// folded away (gathering.js). It works from the code to the page too: a line
// under the mouse lights up what it is about, and words typed on the page go
// into the HTML. A website's files have it (sitepage.js), and so do the three
// parts of a Web cell (webparts.js), which draw their own tabs.
//
//   const behind = codeBehind({ canvas, files, html, nameOf, shown, together, show, turnTo, drawTabs, noneOf, roof });
//   canvas = shownPage({ …, chosen: behind.pressed, heard: behind.heard });
//
// canvas()       the page
// files()        what makes it, in the order of their tabs: { id, name, language,
//                text, read, view, slide, host, heading, none }. read is what
//                readCode says of the text, view its editor, once it has one, in
//                host. heading and none are for words over it and in its place
// html()         the one of them that is its HTML
// nameOf(file)   what to call it
// shown(file)    the same file, once it has an editor
// together()     whether the lines of what was pressed are on show by themselves
// show(key)      turns to a file's tab, by its id, or to "thing", for what was
//                pressed; turnTo(id) is the same for a file somebody asked for
// drawTabs()     something else is pointed at or pressed, or nothing
// noneOf(file)   why a file has no line of it, if there is more to say than that
// roof()         how much of the top of the window is covered

import { EditorView, historyKeymap, keymap } from "../vendor/editor.js";
import { differenceOf } from "./files.js";
import { gatherLines, gathering } from "./gathering.js";
import { rewritten, thingAt } from "./pagecode.js";
import { el } from "./ui.js";
import { count } from "./words.js";

const A_FEW = 8;             // lines: a thing with more in it has only its first and last gathered
const ONE_STEP = 500;        // ms: changes closer together than this are undone together, as in an editor

const NONE = {
  html: "Nothing here is this on the page: a script made it as the page ran.",
  css: "No rule here is for this. Its colours and letters come from what is around it.",
  javascript: "Nothing here asks for this.",
};

const undo = historyKeymap.find(({ key }) => key === "Mod-z").run;

export function codeBehind({ canvas, files, html, nameOf, shown, together, show, turnTo, drawTabs, noneOf = () => null, roof = () => 0 }) {
  let chosen = null;             // what was pressed on the page, as inpage.js tells of it
  let chosenAt = null;           // where it starts in the HTML
  let under = null;              // what is pointed at
  let typed = null;              // the HTML as it was when typing on the page began
  let steps = [];                // which file each change was to, for undoing from the page
  let stepped = 0;
  const about = el("div", { class: "site-about" });
  const fileOf = (id) => files().find((file) => file.id === id);

  // ---------------------------------------------------------------- its lines

  const lineAt = (file, at) => file.text.slice(0, at).split("\n").length;

  // How many lines of each file what is pointed at, or was pressed, comes from.
  function linesOf(what) {
    const mine = new Map(files().map(({ id }) => [id, new Set()]));
    const off = new Set();
    if (!what) return { mine, off };
    const add = (id, start, end, on = true) => {
      const file = fileOf(id);
      if (!file) return;
      for (let n = lineAt(file, start); n <= lineAt(file, end); n++) { mine.get(id).add(n); if (!on) off.add(`${id} ${n}`); }
    };
    const thing = html().read.things[what.n];
    if (thing) {
      if (lineAt(html(), thing.to) - lineAt(html(), thing.from) < A_FEW) add(html().id, thing.from, thing.to);
      else { add(html().id, thing.from, thing.head); add(html().id, thing.to, thing.to); }
    }
    for (const { file, from, to, on } of what.rules) add(file, from, to, on);
    for (const { file, spans } of what.asks) for (const span of spans) add(file, span.from, span.to);
    const words = canvas().wordsOf(what);
    if (words?.file) add(words.file, words.from, words.from);
    return { mine, off };
  }

  function drawHeading(file, mine = null) {
    if (mine !== null) file.mine = mine;
    file.heading.replaceChildren(nameOf(file), el("span", {}, file.mine && file.view ? ` ${count(file.mine, "line")} of ${file.view.state.doc.lines}` : ""));
  }

  let marked = "";
  // Marks the lines of what is pointed at or was pressed, and with those alone on
  // show folds the rest. keep: what is folded stays so if it is the same thing, so
  // that a fold opened by hand stays open as the code is changed.
  function mark(keep = false) {
    const alone = together();
    const what = alone ? chosen : under || chosen;
    const { mine, off } = linesOf(what);
    const now = JSON.stringify([alone, what?.n ?? null, what?.steps, what?.rules.map(({ file, selector, on }) => [file, selector, on]), what?.asks.map(({ file, selector }) => [file, selector])]);
    const same = keep && now === marked;
    marked = now;
    for (const file of files()) {
      if (!file.view) continue;
      const own = mine.get(file.id);
      const none = alone && !own.size;
      file.host.hidden = none;
      file.none.hidden = !none;
      if (none) file.none.textContent = noneOf(file) || NONE[file.language];
      drawHeading(file, own.size);
      gatherLines(file.view, { mine: own, off: new Set([...own].filter((n) => off.has(`${file.id} ${n}`))), folded: same ? null : alone && !none });
      file.view.requestMeasure();
    }
  }

  // Goes to a place in a file, a little under what covers the top of the window.
  // A line far off is only roughly measured until it is on the page, so it is
  // placed again once it is.
  function goTo(file, at, focus = true) {
    const { view } = file;
    if (!view) return;
    const place = () => {
      if (!file.view) return;
      const top = document.querySelector(".bar").getBoundingClientRect().bottom + roof();
      const line = view.documentTop + view.lineBlockAt(at).top;
      if (focus || line < top || line > innerHeight - 60) window.scrollBy(0, line - top - 40);
    };
    if (focus) { view.dispatch({ selection: { anchor: Math.min(at, view.state.doc.length) } }); view.focus(); }
    place();
    requestAnimationFrame(() => requestAnimationFrame(place));
  }

  // ---------------------------------------------------------------- what was pressed

  function choose(now) {
    chosen = now;
    under = null;
    chosenAt = html().read.things[now.n]?.from ?? null;
  }
  function letGo(tell = false) {
    const was = together();
    chosen = under = null;
    if (tell) canvas().choose(null);
    if (was) show(null); else { drawTabs(); drawAbout(); mark(); }
  }
  // From the code, with the keyboard: the thing its cursor is in is pressed.
  function pointFrom(file, at) {
    const thing = file.id === html().id && thingAt(file.read.things, at);
    if (!thing) return false;
    if (!canvas().pointing) canvas().point(true);
    canvas().choose(thing.n);
    return true;
  }

  // Where it is on the page, from the outside in, and what can be done with it.
  function drawAbout(words = null) {
    if (!chosen || !together()) { about.replaceChildren(); return; }
    const { chain } = chosen;
    const names = chain.flatMap(({ n: number, name }, i) => [i ? el("span", { "aria-hidden": "true" }, "\u203a") : null,
      i === chain.length - 1 ? el("strong", {}, name) : number === null ? el("span", {}, name) : el("button", { type: "button", class: "link-button", onclick: () => canvas().choose(number) }, name)]);
    const place = canvas().wordsOf(chosen);
    const line = place?.file && el("button", { type: "button", class: "link-button", onclick: () => { turnTo(place.file); goTo(fileOf(place.file), place.from); } },
      `${nameOf(fileOf(place.file))}, line ${lineAt(fileOf(place.file), place.from)}`);
    about.replaceChildren(
      el("p", { class: "site-chain" }, ...names),
      el("span", { class: "site-doings" },
        place?.here ? el("button", { type: "button", class: "small", onclick: () => canvas().write(chosen) }, "Write on the page") : null,
        el("button", { type: "button", class: "small quiet", onclick: () => letGo(true) }, "Done")),
      words ? el("p", { class: "site-word", role: "status" }, words)
        : line ? el("p", { class: "site-from" }, ...(place.here ? ["These words are in ", line, "."] : ["A script made these words as the page ran, from ", line, "."])) : "");
  }

  // Pointing at a line lights up, on the page, what the line is about.
  let lit = "{}";
  function light(file, at) {
    let what = {};
    if (file && file.id === html().id) {
      const thing = thingAt(file.read.things, at);
      if (thing && !["html", "body", "head"].includes(thing.tag)) what = { n: thing.n };
    }
    if (file && what.n === undefined) {
      const line = file.view.state.doc.lineAt(at);
      const rule = file.read.rules.findLast((one) => one.from <= at && at <= one.to);
      const ask = file.read.asks.find(({ spans }) => spans.some((span) => span.from <= line.to && span.to >= line.from));
      const selector = rule?.selector ?? ask?.selector;
      if (selector && !/^(html|body|:root|\*)$/.test(selector.trim())) what = { selector };
    }
    if (JSON.stringify(what) === lit) return;
    lit = JSON.stringify(what);
    canvas().glow(what);
  }

  // ---------------------------------------------------------------- what is written

  // Words typed on the page, into the HTML they came from. The numbers of the
  // tags among them are those the page had when the typing began.
  function writeWords(n, now) {
    const { text, read } = html();
    const place = read.things[n]?.words;
    const change = place && typed && differenceOf(text.slice(place.from, place.to), rewritten(typed.text, typed.things, n, now));
    if (change) shown(html()).view.dispatch({ changes: { from: place.from + change.from, to: place.from + change.to, insert: change.insert }, userEvent: "input.type.page" });
  }

  // Undo pressed on the page takes back the last change to any of the files.
  function undoLast() {
    while (steps.length) {
      const file = fileOf(steps.pop());
      const was = file?.text;
      if (file?.view) undo(file.view);
      if (file && file.text !== was) return;
    }
  }

  return {
    about, linesOf, mark, drawAbout, letGo, goTo,
    get chosen() { return chosen; },
    get under() { return under; },
    // What was pressed, for the page when it starts again.
    pressed: () => chosen && { n: chosen.n, steps: chosen.steps },
    forget() { chosen = under = null; },
    // What a file's editor is given.
    extensions: (file) => [gathering, file.slide?.extension || [],
      EditorView.domEventHandlers({
        mousemove(e, view) { if (canvas().pointing && !e.buttons) light(file, view.posAtCoords({ x: e.clientX, y: e.clientY }, false)); },
        mouseleave() { light(null); },
      }),
      // Where there is no number or colour for a slider.
      keymap.of([{ key: "Alt-Enter", run: (view) => pointFrom(file, view.state.selection.main.head) }])],
    // A file was changed, and has been read again. byUs: from elsewhere, and not
    // by the student.
    changed(file, update, byUs = false) {
      if (!byUs) {
        const undoing = update.transactions.some((one) => one.isUserEvent("undo"));
        if (!undoing && (steps.at(-1) !== file.id || performance.now() - stepped > ONE_STEP)) steps.push(file.id);
        stepped = performance.now();
      }
      if (file.id === html().id && chosen) {
        if (chosenAt !== null) chosenAt = update.changes.mapPos(chosenAt, 1);
        chosen.n = file.read.things.find((thing) => thing.from === chosenAt)?.n ?? null;
      }
      if (together()) for (const one of files()) drawHeading(one);
    },
    // What is done on the page, as shownPage tells it.
    heard: {
      under(now) { under = now?.n === undefined || (now.n === null && !now.chain) ? null : now; drawTabs(); if (!together()) mark(); },
      chosen(now) { choose(now); show("thing"); },
      still(now) { choose(now); drawTabs(); drawAbout(); mark(true); },
      gone() { if (chosen) letGo(); },
      writing() { typed = { text: html().text, things: html().read.things }; drawAbout("Type on the page. Enter keeps the words, and Escape puts them back."); },
      wrote: writeWords,
      written(now) { choose(now); drawAbout(); },
      notItsWords(now) { choose(now); show("thing"); drawAbout(canvas().wordsOf(now) ? null : "A script changed these words as the page ran, so they are changed there."); },
      escape() { letGo(true); },
      undo: undoLast,
    },
  };
}
