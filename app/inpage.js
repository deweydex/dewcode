// What runs inside a page while it is on show with its code (shownpage.js),
// beside the student's own script: it takes changes without starting the page
// again (livepage.js), says what is pointed at, draws the outlines, and lets
// words be typed where they stand on the page.
//
// It goes into the closed-off frame written out as its own source, so it uses
// nothing from outside but start. The page is the student's, as it would be
// anywhere else: the elements' numbers are taken off before a script can see
// them, and the outlines are there only while something is outlined, in a place
// of their own that the page's CSS can't reach.
//
// It hears of the page's files by number, too: rules, asks and media are the
// CSS rules, the names JavaScript asks for and the @media lines, in lists that
// the page around it has in the same order.

// start: { stamp, rules: [{ selector, when }], asks: [selector], media: [condition],
//   pointing, chosen: { n, steps } as about() has them, or null, y: how far it
//   was scrolled, quiet: it was started by typing, so until the page is pressed
//   a box such as alert() waits, and nothing here takes the keyboard }
function inPage(start) {
  const say = (kind, more = {}) => parent.postMessage({ dcweb: 1, kind, ...more }, "*");
  // The page's own, before files are given to it by other means (giveFiles).
  const { setAttribute, removeAttribute } = Element.prototype;

  // ---------------------------------------------------------------- the elements' numbers

  const numbered = new Map();   // number -> element
  const numbers = new WeakMap();
  const take = (element) => {
    const number = element.getAttribute(start.stamp);
    if (number === null) return;
    numbered.set(Number(number), element);
    numbers.set(element, Number(number));
    element.removeAttribute(start.stamp);
  };
  const takeAll = (node) => { if (node.nodeType === 1) for (const element of [node, ...node.querySelectorAll(`[${start.stamp}]`)]) take(element); };
  takeAll(document.documentElement);
  const arriving = new MutationObserver((changes) => { for (const { addedNodes } of changes) addedNodes.forEach(takeAll); });
  arriving.observe(document, { subtree: true, childList: true });
  addEventListener("DOMContentLoaded", () => { takeAll(document.documentElement); arriving.disconnect(); });

  // ---------------------------------------------------------------- while someone types

  if (start.quiet) {
    const { focus } = HTMLElement.prototype;
    HTMLElement.prototype.focus = function (...given) { if (navigator.userActivation?.hasBeenActive) focus.apply(this, given); };
    for (const name of ["alert", "confirm", "prompt", "print"]) {
      const open = window[name];
      window[name] = (...given) => {
        if (navigator.userActivation?.hasBeenActive) return open.apply(window, given);
        say("box", { name });
        throw new Error("dewcode is holding this page's box back");
      };
    }
  }

  // ---------------------------------------------------------------- the outlines

  let { pointing, rules, asks, media } = start;
  let chosen = null;     // the element that was pressed
  let under = null;      // the one the pointer is over
  let glow = [];         // those the line of code pointed at is about
  let measure = null;    // while a size is being changed: { selector, property }
  let writing = null;    // the element whose words are being typed

  const EDGE = 2;       // how thick an outline is. It is close around a thing, to leave the lines over and under that whole
  const TALL = 20;      // and a name on it
  const ACCENT = "#e07a2f";
  const LIGHT = "#ff9d5c";
  const TAG = `font: 700 13px/${TALL}px ui-monospace, Menlo, Consolas, monospace; color: #1b1206; padding: 0 6px; white-space: nowrap`;
  const host = document.createElement("div");
  host.style.cssText = "all: initial; position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 2147483647; pointer-events: none";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `<style>
    div, b { position: absolute; box-sizing: border-box; pointer-events: none }
    .chosen { outline: ${EDGE}px solid ${ACCENT} }
    .under { outline: ${EDGE}px dashed ${ACCENT} }
    .glow { outline: 2px solid ${ACCENT}; background: ${ACCENT}33 }
    .tag { ${TAG}; background: ${ACCENT} }
    .hatch { background: repeating-linear-gradient(135deg, ${LIGHT} 0 2px, ${LIGHT}40 2px 7px); outline: 1px solid ${LIGHT} }
    .span { background: ${LIGHT} }
    .span b { left: 50%; top: 50%; transform: translate(-50%, -50%); ${TAG}; background: ${LIGHT} }
  </style><section></section>`;
  const all = root.querySelector("section");

  const onPage = (box) => ({ x: box.left + scrollX, y: box.top + scrollY, w: box.width, h: box.height });
  const place = (element) => onPage(element.getBoundingClientRect());
  function put(kind, x, y, w, h, words) {
    const box = document.createElement("div");
    box.className = kind;
    box.style.cssText = `left:${x}px;top:${y}px;${w === null ? "" : `width:${Math.max(0, w)}px;height:${Math.max(0, h)}px`}`;
    if (words) { const said = document.createElement("b"); said.textContent = words; box.append(said); }
    all.append(box);
    return box;
  }
  const nameOf = (element) => element.localName + (element.id ? `#${element.id}` : element.classList.length ? `.${element.classList[0]}` : "");

  // How much of one box another covers.
  const covers = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  // What there is to read, look at or press where these boxes are: lines of
  // words, without the little room that a line has over and under them, pictures
  // and controls. On a great page it isn't looked for.
  const SOLID = "img, svg, video, canvas, iframe, object, input, button, select, textarea, progress, meter";
  function seenAt(boxes) {
    const inside = document.body?.getElementsByTagName("*") || [];
    if (!inside.length || inside.length > 3000) return [];
    const range = document.createRange();
    return [document.body, ...inside].flatMap((element) => {
      const its = place(element);
      if (!boxes.some((box) => covers(box, its)) || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return [];
      if (element.matches(SOLID)) return [its];
      return [...element.childNodes].filter((node) => node.nodeType === 3 && node.data.trim()).flatMap((node) => {
        range.selectNodeContents(node);
        return [...range.getClientRects()].map(onPage).map(({ x, y, w, h }) => ({ x, y: y + 2, w, h: h - 4 }));
      });
    });
  }

  // Where a name this wide goes on an outline: at the first of its corners and
  // sides where it hides nothing, in sight if it can be. Where all of them hide
  // something, the one that hides least, and hides is not 0.
  function spotFor(thing, wide, names) {
    const { x, y, w, h } = thing;
    const [most, foot] = [document.documentElement.scrollWidth - wide, document.documentElement.scrollHeight - TALL];
    const [over, below] = [y - EDGE - TALL, y + h + EDGE];
    const left = Math.max(0, x - EDGE);
    const right = Math.min(most, x + w + EDGE - wide);
    const level = h < 2 * TALL ? y + (h - TALL) / 2 : y - EDGE;
    const spots = [
      [left, over], [right, Math.max(0, y - EDGE)], [right, Math.min(foot, below - TALL)], [right, over],
      [x + w + EDGE, level], [left, below], [right, below], [x - EDGE - wide, level],
    ].map(([at, down]) => ({ x: at, y: down, w: wide, h: TALL })).filter((spot) => spot.x >= 0 && spot.x <= most && spot.y >= 0 && spot.y <= foot);
    // A name inside a small thing hides that.
    const seen = [...seenAt(spots), ...names, ...(w < wide * 3 ? [thing] : [])];
    for (const spot of spots) spot.hides = seen.reduce((sum, one) => sum + covers(spot, one), 0);
    const inSight = (spot) => spot.y >= scrollY && spot.y + TALL <= scrollY + innerHeight;
    const free = spots.filter((spot) => !spot.hides);
    return free.find(inSight) || free[0] || spots.sort((a, b) => a.hides - b.hides)[0] || { ...thing, hides: 1 };
  }

  // names: where those drawn already are. A name that has to hide something is
  // there only while the pointer is over its thing: once that has been pressed,
  // its name is over the code too.
  function outline(element, kind, names) {
    const thing = place(element);
    // All four sides of it are on the page, for something at the page's edge too.
    const { scrollWidth, scrollHeight } = document.documentElement;
    const [x, y] = [Math.max(EDGE, thing.x), Math.max(EDGE, thing.y)];
    put(kind, x, y, Math.min(scrollWidth - EDGE, thing.x + thing.w) - x, Math.min(scrollHeight - EDGE, thing.y + thing.h) - y);
    attach();   // or the name has no size
    const tag = put("tag", 0, 0, null);
    tag.textContent = nameOf(element);
    const spot = spotFor(thing, tag.offsetWidth, names);
    if (spot.hides && (writing || element !== under)) { tag.remove(); return; }
    Object.assign(tag.style, { left: `${spot.x}px`, top: `${spot.y}px` });
    names.push(spot);
  }

  const attach = () => { if (!host.isConnected) document.documentElement.append(host); };
  function draw() {
    all.replaceChildren();
    if (measure) drawMeasure();
    else {
      for (const element of glow.slice(0, 60)) { const { x, y, w, h } = place(element); put("glow", x, y, w, h); }
      const names = [];
      if (pointing && chosen?.isConnected) outline(chosen, "chosen", names);
      if (pointing && under?.isConnected && under !== chosen && !writing) outline(under, "under", names);
    }
    if (all.children.length) attach(); else host.remove();
  }

  // While a size is being changed, the page shows which size it is.
  function drawMeasure() {
    const { selector, property } = measure;
    const SIDES = ["Top", "Right", "Bottom", "Left"];
    for (const element of match(selector).slice(0, 12)) {
      const { x, y, w, h } = place(element);
      const style = getComputedStyle(element);
      const px = (name) => parseFloat(style[name]) || 0;
      const [bt, br, bb, bl] = SIDES.map((side) => px(`border${side}Width`));
      if (property.startsWith("margin")) {
        const [t, r, b, l] = SIDES.map((side) => px(`margin${side}`));
        put("hatch", x, y - t, w, t); put("hatch", x, y + h, w, b); put("hatch", x - l, y, l, h); put("hatch", x + w, y, r, h);
      } else if (property.startsWith("padding")) {
        const [t, r, b, l] = SIDES.map((side) => px(`padding${side}`));
        const [ix, iy, iw, ih] = [x + bl, y + bt, w - bl - br, h - bt - bb];
        put("hatch", ix, iy, iw, t); put("hatch", ix, iy + ih - b, iw, b); put("hatch", ix, iy + t, l, ih - t - b); put("hatch", ix + iw - r, iy + t, r, ih - t - b);
      } else if (/gap$/.test(property)) {
        const boxes = [...element.children].map(place);
        for (const one of boxes) {
          const right = boxes.find((other) => other.x >= one.x + one.w - 1 && Math.abs(other.y - one.y) < Math.max(one.h, other.h));
          const below = boxes.find((other) => other.y >= one.y + one.h - 1 && Math.abs(other.x - one.x) < 2);
          if (right) put("hatch", one.x + one.w, one.y, right.x - one.x - one.w, one.h);
          if (below) put("hatch", one.x, one.y + one.h, one.w, below.y - one.y - one.h);
        }
      } else if (/width$/.test(property) && !/border|outline/.test(property)) put("span", x, y + h / 2 - 1, w, 2, `${Math.round(w)}px`);
      else if (/height$/.test(property) && property !== "line-height") put("span", x + w / 2 - 1, y, 2, h, `${Math.round(h)}px`);
      // A colour is to be seen, with nothing laid over it.
      else if (!/color|background|shadow|fill|stroke/.test(property)) put("chosen", x, y, w, h);
    }
  }

  // ---------------------------------------------------------------- what an element is about

  // :hover and ::before say when, or which part of it: the element is the same.
  const plain = (selector) => selector.replace(/::?(hover|focus|focus-visible|focus-within|active|visited|before|after|marker|placeholder|selection|first-letter|first-line|checked|disabled)\b/g, "").replace(/(^|[,(])\s*(?=[,)]|$)/g, "$1*");
  function match(selector) { try { return [...document.querySelectorAll(plain(selector))].filter((element) => element !== host); } catch { return []; } }
  const fits = (element, selector) => { try { return element.matches(plain(selector)); } catch { return false; } };
  const holds = (condition) => { try { return matchMedia(condition).matches; } catch { return true; } };

  // Its number, and those around it from <body> in: { n, steps, name, chain,
  // rules: [{ i, on }], asks: [i] }. One that a script made has the number of the
  // nearest that is written in the HTML, and steps go from there to it: which
  // child, and which child of that. withWords: also what it says now, and how
  // many elements are among its words, inside; words are null for a great many.
  function about(element, withWords = true) {
    const chain = [];
    const steps = [];
    let n = null;
    for (let up = element; up && up !== document.documentElement; up = up.parentElement) {
      const own = numbers.get(up) ?? null;
      if (n === null && own === null && up.parentElement) steps.unshift([...up.parentElement.children].indexOf(up));
      n ??= own;
      chain.unshift({ n: own, name: nameOf(up) });
    }
    return { n, steps, name: nameOf(element), chain,
      rules: rules.flatMap(({ selector, when }, i) => (fits(element, selector) ? [{ i, on: when.every(holds) }] : [])),
      asks: asks.flatMap((selector, i) => (fits(element, selector) ? [i] : [])),
      ...(withWords && { inside: element.getElementsByTagName("*").length, words: element.childNodes.length < 200 && element.textContent.length < 5000 ? element.textContent : null }) };
  }
  const reach = ({ n, steps }) => steps.reduce((element, step) => element?.children[step], numbered.get(n)) || null;

  // ---------------------------------------------------------------- pointing

  const pointedAt = ({ target }) => (!target || target === host || target === document || target === document.documentElement ? document.body : target);
  function choose(element, quietly = false) {
    chosen = element;
    draw();
    if (element && !quietly) say("chosen", about(element));
  }

  addEventListener("pointermove", (e) => {
    if (!pointing || writing) return;
    const element = pointedAt(e);
    if (element === under) return;
    under = element;
    draw();
    say("under", about(element, false));
  }, true);
  // While things are being pointed at, a press chooses, and the page's own
  // buttons and links wait.
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "submit"]) {
    addEventListener(type, (e) => {
      if (!pointing) return;
      const typedIn = writing?.contains(e.target);
      // A press there moves the cursor, and is nothing to the page.
      if (!typedIn || type === "click" || type === "submit") e.preventDefault();
      e.stopImmediatePropagation();
      if (typedIn) return;
      if (type === "pointerdown") { finish(); choose(pointedAt(e)); }
      if (type === "dblclick") { pressed = { x: e.clientX, y: e.clientY }; say("write", about(pointedAt(e))); }
    }, true);
  }
  addEventListener("keydown", (e) => {
    if (!pointing || writing) return;
    if (e.key === "Escape") say("escape");
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") { e.preventDefault(); say("undo"); }
  });

  // ---------------------------------------------------------------- words typed on the page

  let pressed = null;   // where a second press asked for it
  // words and inside: what the file has there, as about() has them. Where a script
  // has written something else since, typing would change what is written over.
  // once: it is told of at the end, and not at each letter.
  function write(element, { words, inside, once }) {
    const at = pressed;
    pressed = null;
    if (!element?.isConnected) return;
    const among = [...element.querySelectorAll("*")];
    if (element.textContent !== words || among.length !== inside || !among.every((one) => numbers.has(one))) { say("not-its-words", about(element)); return; }
    choose(element, true);
    writing = element;
    const n = numbers.get(element) ?? null;
    // What was there, for Escape, and to tell what was typed from what wasn't.
    const nodes = new Map([element, ...among].map((one) => [one, [...one.childNodes]]));
    const texts = new Map([...nodes.values()].flat().filter((node) => node.nodeType === 3).map((node) => [node, node.data]));
    // A browser types some spaces as a kind that doesn't break a line.
    const typed = (node) => (node.data === texts.get(node) ? node.data : node.data.replace(/\u00a0/g, " "));
    const now = (around) => [...around.childNodes].flatMap((node) => {
      if (node.nodeType === 3) return [typed(node)];
      if (node.nodeType === 8) return [{ note: node.data }];
      if (numbers.has(node)) return [{ n: numbers.get(node), now: now(node) }];
      return node.localName === "br" && node.nextSibling ? [" "] : now(node);
    });
    const tell = () => say("wrote", { n, now: now(element) });
    const [cursor, outlined] = [element.style.cursor, element.style.outline];
    element.contentEditable = "plaintext-only";
    Object.assign(element.style, { cursor: "text", outline: "none" });
    element.focus();
    const caret = getSelection();
    caret.selectAllChildren(element);
    // With all of it chosen, the first letter typed would take the links away.
    if (inside) {
      const place = at && document.caretRangeFromPoint(at.x, at.y);
      if (element.contains(place?.startContainer ?? null)) caret.collapse(place.startContainer, place.startOffset); else caret.collapseToEnd();
    }
    draw();
    say("writing", { n });
    const input = () => { draw(); if (!once) tell(); };
    const key = (e) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        for (const [one, held] of nodes) one.replaceChildren(...held);
        for (const [node, data] of texts) node.data = data;
        input();
      }
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault();
      finish();
    };
    element.addEventListener("input", input);
    element.addEventListener("keydown", key);
    element.addEventListener("blur", finish);
    done = () => {
      element.removeEventListener("input", input);
      element.removeEventListener("keydown", key);
      element.removeEventListener("blur", finish);
      const all = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = all.nextNode(); node; node = all.nextNode()) if (node.data !== typed(node)) node.data = typed(node);
      if (once && element.textContent !== words) tell();
      removeAttribute.call(element, "contenteditable");
      Object.assign(element.style, { cursor, outline: outlined });
      if (!element.style.length) removeAttribute.call(element, "style");
      element.blur();
      draw();
      say("written", about(element));
    };
  }
  let done = null;
  function finish() {
    if (!writing) return;
    writing = null;
    done();
  }

  // ---------------------------------------------------------------- changes to its files

  function change({ n, attribute, value, words, was, child, css }) {
    const element = numbered.get(n);
    if (!element || (words !== undefined && writing?.contains(element))) return;   // it was typed here
    if (attribute) { if (value === null) removeAttribute.call(element, attribute); else setAttribute.call(element, attribute, value); return; }
    if (css !== undefined) { element.textContent = css; return; }
    // What a script has written since stays, as it would if the page started again.
    if (child === undefined) { if (!element.firstElementChild && element.textContent === was) element.textContent = words; return; }
    if (element.childNodes[child]?.data === words) return;
    const pieces = [...element.childNodes].filter((node) => node.nodeType === 3);
    const piece = element.childNodes[child]?.data === was ? element.childNodes[child] : pieces.find((node) => node.data === was);
    if (piece) piece.data = words;
  }

  // How tall what is on the page is. The page can't be less tall than its window,
  // so where there is room to spare in that, it is looked for.
  function tall() {
    const { documentElement: all, body } = document;
    const bar = innerHeight - all.clientHeight;
    const inside = body?.getElementsByTagName("*") || [];
    if (all.scrollHeight > all.clientHeight || inside.length > 3000) return all.scrollHeight + bar;
    let foot = all.getBoundingClientRect().bottom;
    for (const element of inside) foot = Math.max(foot, element.getBoundingClientRect().bottom);
    return Math.min(Math.ceil(foot + scrollY), all.scrollHeight) + bar;
  }
  let said = 0;
  function sayTall() {
    const h = tall();
    if (h !== said) say("size", { h });
    said = h;
  }
  function sizes() {
    say("wide", { width: innerWidth, on: media.map(holds) });
    sayTall();
  }
  // A stylesheet takes a moment to be read, and says when it has been.
  function settled() {
    requestAnimationFrame(() => { draw(); sizes(); if (chosen?.isConnected && !writing) say("still", about(chosen)); });
  }
  addEventListener("load", (e) => { if (e.target?.localName === "link") settled(); }, true);

  addEventListener("message", (e) => {
    const { data } = e;
    if (e.source !== parent || data?.dewcode !== 1) return;
    e.stopImmediatePropagation();
    if (data.kind === "now") {
      ({ rules, asks, media } = data);
      data.changes.forEach(change);
      settled();
    } else if (data.kind === "point") {
      pointing = data.on;
      if (!pointing) finish();
      under = null;
      draw();
    } else if (data.kind === "away") {
      if (under) { under = null; draw(); say("under", { n: null }); }
    } else if (data.kind === "choose") {
      const element = numbered.get(data.n) || null;
      finish();
      choose(element);
      if (element && data.see) element.scrollIntoView({ block: "nearest", behavior: data.gliding });
    } else if (data.kind === "glow") {
      glow = data.n !== undefined ? [numbered.get(data.n)].filter((element) => element?.isConnected) : data.selector ? match(data.selector) : [];
      draw();
    } else if (data.kind === "measure") {
      measure = data.selector ? data : null;
      draw();
    } else if (data.kind === "write") write(reach(data), data);
  });

  // ---------------------------------------------------------------- its start

  addEventListener("resize", () => { draw(); sizes(); });
  addEventListener("scroll", () => say("scroll", { y: scrollY }), { passive: true });
  let started = false;
  function ready() {
    if (started) return;
    started = true;
    new ResizeObserver(() => { sayTall(); requestAnimationFrame(draw); }).observe(document.documentElement);
    if (start.y) scrollTo(0, start.y);
    if (start.chosen) choose(reach(start.chosen), true);
    sizes();
    say("ready", { chosen: chosen && about(chosen) });
  }
  addEventListener("load", ready);
  // A picture from a slow website doesn't hold the page back.
  addEventListener("DOMContentLoaded", () => setTimeout(ready, 600));
}

// The script as text, with what it starts from.
export const beside = (start) => `(${inPage})(${JSON.stringify(start).replace(/</g, "\\u003c")});`;
