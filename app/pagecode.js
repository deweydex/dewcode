// What is where in a website's files, found by reading them: the things its
// HTML makes, the rules in its CSS, what its JavaScript asks the page for, and
// the numbers and colours a slider can change. The page a site opens as
// (sitepage.js) joins these to what is on the screen. The reading is done by the
// editor's own parsers, so what is half typed is read as far as it goes.
//
// A <style> or a <script> inside HTML is read as a file of CSS or JavaScript is.
// Places are counted in letters from the start of the text.

import { html, css, javascript } from "../vendor/editor.js";
import { toHex } from "./colours.js";

const PARSERS = { html: html().language.parser, css: css().language.parser, javascript: javascript().language.parser };

function kids(node) {
  const out = [];
  for (let kid = node.firstChild; kid; kid = kid.nextSibling) out.push(kid);
  return out;
}
const isTag = (node) => node.name === "OpenTag" || node.name === "SelfClosingTag";

// All of these for one file. language: "html", "css" or "javascript".
//   things   what the HTML makes (below)
//   rules    the rules of its CSS, and media the @media lines around them
//   asks     what its JavaScript asks the page for
//   strings  the rest of what stands between quotes in its JavaScript
//   quoted   every string in its JavaScript that words on the page may come from
//   whole    whether its JavaScript reads as finished: no bracket or quote is
//            left open
export function readCode(language, text) {
  const tree = PARSERS[language].parse(text);
  const { rules, media } = cssIn(tree.topNode, text);
  return { things: language === "html" ? thingsIn(tree.topNode, text) : [], rules, media, ...asksIn(tree, text), whole: isWhole(tree) };
}

// ------------------------------------------------------------------ HTML

const NOT_HTML = ["script", "style"];
// Tags that stand among words, as a link and a bold word do, and those of them
// that hold nothing.
const AMONG_WORDS = /^(a|abbr|b|bdi|bdo|br|cite|code|data|del|dfn|em|i|img|ins|kbd|mark|q|s|samp|small|span|strong|sub|sup|time|u|var|wbr)$/;
const HOLDS_NOTHING = /^(br|img|wbr)$/;
const isWords = ({ name }) => name === "Text" || name === "EntityReference" || name === "CharacterReference";

// Every element, in the order they are written:
//   n                its number, which is how the page on the screen and the
//                    file know the same element (stamped, below)
//   tag, id, classes, attributes ({ name: value })
//   from, to         all of it; head is where its opening tag ends
//   parent           the number of the one around it, or null
//   close            where its closing tag starts, or its end if it has none
//   words            where its writing is, { from, to }, if all it holds is
//                    writing, and tags that stand among words
function thingsIn(top, text) {
  const out = [];
  const read = (node) => text.slice(node.from, node.to);
  const insideOf = (node) => kids(node).filter((one) => !isTag(one) && one.name !== "CloseTag");
  const allWords = (node) => insideOf(node).every((one) => isWords(one) || one.name === "Comment" || (one.name === "Element" && isAmong(one)));
  function isAmong(node) {
    const name = kids(node).find(isTag)?.getChild("TagName");
    const tag = name ? read(name).toLowerCase() : "";
    return AMONG_WORDS.test(tag) && (HOLDS_NOTHING.test(tag) || !!node.getChild("CloseTag")) && allWords(node);
  }
  const walk = (node, parent) => {
    for (const kid of kids(node)) {
      if (kid.name !== "Element") continue;
      const open = kids(kid).find(isTag);
      const name = open?.getChild("TagName");
      if (!name) { walk(kid, parent); continue; }
      const thing = { n: out.length, tag: read(name).toLowerCase(), id: "", classes: [], attributes: {}, from: kid.from, to: kid.to, head: open.to, stamp: name.to, parent, close: kid.getChild("CloseTag")?.from ?? kid.to, words: null };
      for (const attribute of open.getChildren("Attribute")) {
        const [key, value] = [attribute.getChild("AttributeName"), attribute.getChild("AttributeValue") || attribute.getChild("UnquotedAttributeValue")];
        if (key) thing.attributes[read(key).toLowerCase()] = value ? read(value).replace(/^(["'])([^]*)\1$/, "$2") : "";
      }
      thing.id = thing.attributes.id || "";
      thing.classes = (thing.attributes.class || "").split(/\s+/).filter(Boolean);
      out.push(thing);
      if (NOT_HTML.includes(thing.tag)) continue;
      if (kid.getChild("CloseTag") && allWords(kid)) thing.words = { from: open.to, to: thing.close };
      walk(kid, thing.n);
    }
  };
  walk(top, null);
  return out;
}

// The HTML with each element's number written into it, for the page that is
// drawn. inpage.js takes the numbers off again before any script can see them.
export const STAMP = "data-dew";
export const OWN_CSS = -1;   // that of the CSS in a Web cell's own tab, which its HTML doesn't have
const NO_STAMP = ["html", "head", "script"];
export function stamped(text, things) {
  let out = "";
  let done = 0;
  for (const { tag, stamp, n } of things) {
    if (NO_STAMP.includes(tag)) continue;
    out += `${text.slice(done, stamp)} ${STAMP}="${n}"`;
    done = stamp;
  }
  return out + text.slice(done);
}

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
const asRead = (written) => written.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (all, number, hex, name) => (name ? NAMED[name] ?? all : String.fromCodePoint(number ? Number(number) : parseInt(hex, 16))));
const asWritten = (words) => words.replace(/[&<>\u00a0]/g, (letter) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\u00a0": "&nbsp;" })[letter]);

// The HTML inside an element once its words were typed over on the page. now is
// what it holds there: words, { n, now } for a tag among them, { note } for a
// comment. The tags go in as the student wrote them, and so do the words that
// were left alone.
export function rewritten(text, things, n, now) {
  const before = new Map();
  for (const thing of things.slice(n)) {
    if (thing.from >= things[n].to) break;
    let at = thing.head;
    for (const { from, to } of [...things.filter(({ parent }) => parent === thing.n), { from: thing.close, to: thing.close }]) {
      for (const words of text.slice(at, from).split(/<!--[^]*?-->/)) before.set(asRead(words), words);
      at = to;
    }
  }
  const write = (pieces) => pieces.map((piece) => {
    if (typeof piece === "string") return before.get(piece) ?? asWritten(piece);
    if (piece.note !== undefined) return `<!--${piece.note}-->`;
    const thing = things[piece.n];
    return text.slice(thing.from, thing.head) + write(piece.now) + text.slice(thing.close, thing.to);
  }).join("");
  return write(now);
}

// The innermost element at a place in the HTML, or undefined.
export const thingAt = (things, at) => things.findLast((thing) => thing.from <= at && at < thing.to);

// ------------------------------------------------------------------ CSS

// A selector inside another rule's braces, as it would be written outside them.
function within(around, selector) {
  if (!around) return selector;
  return selector.split(/,(?![^(]*\))/).map((one) => (one.includes("&") ? one.replaceAll("&", `:is(${around})`) : `:is(${around}) ${one.trim()}`)).join(", ");
}

// rules: [{ selector, from, to, when }], when being the @media conditions that
// must all hold. media: [{ from, to, when, widths }], widths being the widths,
// in pixels, where that condition changes.
function cssIn(top, text) {
  const rules = [];
  const media = [];
  const walk = (node, around, when) => {
    for (const kid of kids(node)) {
      const block = kid.getChild("Block");
      if (kid.name === "RuleSet" && block) {
        const selector = within(around, text.slice(kid.from, block.from).replace(/\/\*[^]*?\*\//g, "").trim());
        rules.push({ selector, from: kid.from, to: kid.to, when });
        walk(block, selector, when);
      } else if (kid.name === "MediaStatement" && block) {
        const condition = text.slice(kid.from, block.from).replace(/^@media/i, "").trim();
        media.push({ from: kid.from, to: kid.to, when: condition, widths: widthsIn(condition) });
        walk(block, around, [...when, condition]);
      } else if (block && kid.name !== "KeyframesStatement") walk(block, around, when);   // @supports, @layer and the like
      else if (kid.name === "Element" || kid.name === "StyleSheet") walk(kid, around, when);
    }
  };
  walk(top, "", []);
  return { rules, media };
}

const EM = 16;   // pixels, in @media
function widthsIn(condition) {
  const out = [];
  for (const [, before, after, named, more] of condition.matchAll(/(?:([\d.]+)(px|em|rem)\s*[<>]=?\s*width)|(?:width\s*(?::|[<>]=?)\s*([\d.]+)(px|em|rem)?)/gi)) {
    out.push(Math.round(Number(before ?? named) * (/em/i.test(after ?? more ?? "") ? EM : 1)));
  }
  return [...new Set(out)].filter(Boolean);
}

// ------------------------------------------------------------------ JavaScript

// How each way of asking the page for something names it, as a CSS selector.
const WAYS = {
  querySelector: (said) => said, querySelectorAll: (said) => said, closest: (said) => said,
  getElementById: (said) => `#${said}`, getElementsByClassName: (said) => `.${said.trim().split(/\s+/).join(".")}`, getElementsByTagName: (said) => said,
};
const STATEMENT = /(Statement|Declaration)$/;
const FEW_LINES = 3;

// What JavaScript asks the page for: [{ selector, said, from, to, spans }]. said
// is what stands between the quotes, from and to where; spans are the
// statements that use what the page gave: [{ from, to }]. quoted: [{ words,
// written, from, to, whole }], written being what stands between the quotes, from
// and to where, and words what they say: \" is written for a ". A string with
// a value put into it, `Night ${night}`, gives the pieces around that, not whole.
function asksIn(tree, text) {
  const calls = [];
  const strings = new Map();   // where each starts -> what it says
  const quoted = [];
  const uses = new Map();     // a name -> where it stands
  const worked = new Map();   // a name given its value inside a function -> that line
  const read = (node) => text.slice(node.from, node.to);
  tree.iterate({ enter({ name, node }) {
    if (name === "VariableName") uses.set(read(node), [...(uses.get(read(node)) || []), node.from]);
    if (name === "CallExpression") calls.push(node);
    if (name === "String" || name === "TemplateString") {
      strings.set(node.from, read(node));
      const values = node.getChildren("Interpolation");
      let at = node.from + 1;
      for (const { from, to } of [...values, { from: node.to - 1, to: node.to }]) {
        const written = text.slice(at, from);
        const words = written.replace(/\\([^])/g, (all, letter) => (letter === "n" ? "\n" : letter));
        if (words) quoted.push({ words, written, from: at, to: from, whole: !values.length && !/\\[^n"'`\\]/.test(written) });
        at = to;
      }
    }
    if (name !== "VariableDeclaration") return;
    const defined = node.getChild("VariableDefinition");
    let around = node.parent;
    while (around && around.name !== "Block" && around.name !== "Script") around = around.parent;
    if (defined && around?.name === "Block") worked.set(read(defined), { from: node.from, to: node.to });
  } });

  const statementAt = (at) => {
    let node = tree.resolveInner(at, 1);
    while (node.parent && !STATEMENT.test(node.name)) node = node.parent;
    return STATEMENT.test(node.name) ? node : null;
  };
  const out = [];
  for (const call of calls) {
    const way = call.getChild("MemberExpression")?.getChild("PropertyName");
    const string = call.getChild("ArgList")?.getChild("String");
    const said = string && text.slice(string.from + 1, string.to - 1);
    if (!way || !said || !Object.hasOwn(WAYS, read(way))) continue;
    strings.delete(string.from);
    // The name it is kept under, in const box = document.querySelector("#box")
    // or for (const box of document.querySelectorAll(".box")).
    let kept = call.parent;
    while (kept && !["VariableDeclaration", "ForOfSpec", "Block", "Script", "ArrowFunction", "FunctionExpression"].includes(kept.name)) kept = kept.parent;
    const name = ["VariableDeclaration", "ForOfSpec"].includes(kept?.name) ? kept.getChild("VariableDefinition") : null;
    const spans = [];
    for (const at of [call.from, ...(name ? uses.get(read(name)) || [] : [])]) {
      const statement = statementAt(at);
      if (!statement || spans.some((span) => span.from === statement.from)) continue;
      spans.push({ from: statement.from, to: statement.to });
      // A short one may use a value worked out just before it.
      if (read(statement).split("\n").length > FEW_LINES) continue;
      tree.iterate({ from: statement.from, to: statement.to, enter({ name: kind, node }) {
        if (kind === "VariableName" && worked.has(read(node))) spans.push(worked.get(read(node)));
      } });
    }
    out.push({ selector: WAYS[read(way)](said), said, from: string.from + 1, to: string.to - 1, spans });
  }
  return { asks: out, strings: [...strings.values()].join("\n"), quoted };
}

// Words as they stand in JavaScript between quotes of this kind.
export const betweenQuotes = (words, quote) => words.replace(/\\/g, "\\\\").replaceAll(quote, `\\${quote}`).replace(/\n/g, "\\n").replace(/\$\{/g, quote === "`" ? "\\${" : "${");

// The parser marks a place where something is missing, in the JavaScript as in
// the HTML around it. Only the JavaScript's count: a browser reads HTML as it can.
function isWhole(tree) {
  let whole = true;
  tree.iterate({ enter({ type, node }) {
    if (!type.isError) return;
    for (let up = node.parent; up; up = up.parent) if (up.name === "Script") whole = false;
  } });
  return whole;
}

// ------------------------------------------------------------------ names that lead nowhere

const NAMES = /[#.](-?[_a-zA-Z][\w-]*)/g;

// The ids and class names that JavaScript asks for and no page has, and those in
// CSS that are most likely a slip, being nearly one a page has:
// [{ file, kind, mark, name, from, to, near }]. mark is "#" or ".", from and to
// are the name without it, and near is the name it is most like, or null.
// pages: what readCode gave for each of the site's pages; files: [{ id, text,
// read }], read being the same for each file with CSS or JavaScript in it.
//
// A name that some other string in the JavaScript has is left alone: the
// script may be what puts it on the page.
export function looseNames(pages, files) {
  const there = { "#": new Set(), ".": new Set() };
  for (const { things } of pages) for (const thing of things) {
    if (thing.id) there["#"].add(thing.id);
    for (const name of thing.classes) there["."].add(name);
  }
  const strings = files.map(({ read }) => read.strings).join("\n");
  const made = (name) => new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(strings);
  const out = [];
  // at: where the first letter of these words stands, each name being one after its mark.
  const look = (kind, file, words, at) => {
    for (const { 0: [mark], 1: name, index } of words.matchAll(NAMES)) {
      if (there[mark].has(name) || made(name) || out.some((one) => one.file === file && one.mark === mark && one.name === name)) continue;
      const near = nearest(name, [...there[mark]]);
      if (kind === "CSS" && !near) continue;
      out.push({ file, kind, mark, name, from: at + index + 1, to: at + index + 1 + name.length, near });
    }
  };
  for (const { id, text, read } of files) {
    // In getElementById("box") the mark isn't written.
    for (const { selector, said, from } of read.asks) look("JavaScript", id, selector, selector === said ? from : from - 1);
    for (const { from, to } of read.rules) look("CSS", id, /^[^{]*/.exec(text.slice(from, to))[0], from);
  }
  return out;
}

// The name most like this one, if one is a slip away: a letter missing, extra or
// changed, two that changed places, two slips in a longer name, or only the
// capitals.
export function nearest(name, names) {
  const slips = (one, other) => {
    const rows = [Array.from({ length: other.length + 1 }, (_, i) => i)];
    for (let i = 1; i <= one.length; i++) {
      rows.push([i]);
      for (let j = 1; j <= other.length; j++) {
        const swapped = i > 1 && j > 1 && one[i - 1] === other[j - 2] && one[i - 2] === other[j - 1] ? rows[i - 2][j - 2] + 1 : Infinity;
        rows[i].push(Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (one[i - 1] === other[j - 1] ? 0 : 1), swapped));
      }
    }
    return rows[one.length][other.length];
  };
  let best = null;
  for (const other of names) {
    const far = slips(name.toLowerCase(), other.toLowerCase());
    if (far <= (name.length < 5 ? 1 : 2) && far < name.length - 1 && (!best || far < best.far)) best = { far, other };
  }
  return best?.other ?? null;
}

// ------------------------------------------------------------------ what a slider changes

// The numbers and colours in CSS between two places, in a stylesheet, a <style>
// or a style="" in HTML:
//   { kind: "number", from, to, property, of, value, unit, part }
//   { kind: "colour", from, to, property, of, colour }
// of is the rule's selector, or "" outside one. part says which of a colour's
// own numbers it is, in hsl(200, 50%, 40%): 1, 2, 3 or 4.
export function knobs(language, text, from = 0, to = text.length) {
  const out = [];
  if (language !== "css" && language !== "html") return out;
  knobsIn(PARSERS[language].parse(text), text, 0, from, to, out);
  if (language === "html") {
    for (const { 0: whole, 1: before, 3: style, index } of text.slice(from, to).matchAll(/(<[a-z][^<>]*?\sstyle\s*=\s*)(["'])([^"'<>]*)\2/gi)) {
      if (!whole) continue;
      const wrapped = `*{${style}}`;
      const found = [];
      knobsIn(PARSERS.css.parse(wrapped), wrapped, 0, 0, wrapped.length, found);
      const shift = from + index + before.length + 1 - 2;
      for (const knob of found) out.push({ ...knob, of: "", from: knob.from + shift, to: knob.to + shift });
    }
  }
  return out.sort((one, other) => one.from - other.from);
}

const HOLDERS = ["Declaration", "FeatureQuery", "ComparisonQuery"];
const NOT_COLOURS = /^(font-family|animation|grid|transition|view-transition|counter|content)/;

function knobsIn(tree, text, shift, from, to, out) {
  const read = (node) => text.slice(node.from, node.to);
  tree.iterate({ from, to, enter({ name, node }) {
    const isColour = name === "ColorLiteral" || name === "ValueName" || name === "CallExpression";
    if (name !== "NumberLiteral" && !isColour) return true;
    let holder = null;
    let of = "";
    for (let up = node.parent; up; up = up.parent) {
      if (!holder && HOLDERS.includes(up.name)) holder = up;
      if (up.name === "RuleSet") { of = text.slice(up.from, up.getChild("Block")?.from ?? up.to).trim(); break; }
    }
    if (!holder) return true;
    const named = holder.getChild("PropertyName") || holder.getChild("VariableName") || holder.getChild("FeatureName");
    const place = { from: node.from + shift, to: node.to + shift, property: named ? read(named).toLowerCase() : "", of };
    if (isColour) {
      const colour = NOT_COLOURS.test(place.property) ? null : colourIn(read(node));
      if (colour) out.push({ kind: "colour", ...place, colour });
      return !colour;   // what is inside a colour is changed with it
    }
    const number = /^([-+]?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/i.exec(read(node));
    if (number) out.push({ kind: "number", ...place, value: Number(number[1]), unit: number[2].toLowerCase(), part: partOf(node, read) });
    return true;
  } });
}

function partOf(node, read) {
  const call = node.parent?.name === "ArgList" ? node.parent.parent : null;
  if (!call || !/^hsla?\(/i.test(read(call))) return 0;
  return node.parent.getChildren("NumberLiteral").findIndex((one) => one.from === node.from) + 1;
}

// A colour as { rgb: [red, green, blue], alpha }, each of the three from 0 to
// 255, and alpha as it was written or null; or null for what is no colour, or
// one written some other way.
export function colourIn(words) {
  const hex = toHex(words);
  if (hex) return { rgb: [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)), alpha: null };
  const [, red, green, blue, alpha = null] = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/i.exec(words.trim()) || [];
  const rgb = [red, green, blue].map(Number);
  return red && rgb.every((one) => one <= 255) ? { rgb, alpha } : null;
}

export const hexOf = (rgb) => `#${rgb.map((one) => one.toString(16).padStart(2, "0")).join("")}`;

// A colour written the way this one was: a hex code or a name gives a hex code.
export const colourLike = (was, { rgb, alpha }) => (/^rgb/i.test(was)
  ? `${alpha === null ? "rgb" : was.startsWith("rgba") ? "rgba" : "rgb"}(${rgb.join(", ")}${alpha === null ? "" : `, ${alpha}`})` : hexOf(rgb));

const PLAIN = /^(line-height|opacity|z-index|flex|flex-grow|flex-shrink|order|font-weight|columns?|column-count|zoom|scale|aspect-ratio|orphans|widows|grid.*|animation.*)$/;
const LENGTHS_BELOW = /^(margin|top|left|right|bottom|inset|letter-spacing|word-spacing|text-indent|box-shadow|text-shadow|translate|transform|background-position|outline-offset|z-index)/;

// How far a slider goes for a number, and its steps: [least, most, step].
export function rangeOf({ property, value, unit, part }) {
  const far = (least, times) => Math.max(least, Math.ceil((Math.abs(value) * times) / 10) * 10);
  const below = value < 0 || LENGTHS_BELOW.test(property);
  if (part === 1) return [0, 360, 1];
  if (part === 4 || property === "opacity") return unit === "%" ? [0, 100, 1] : [0, 1, 0.05];
  if (property === "font-weight") return [100, 900, 100];
  if (property === "line-height" && !unit) return [0.8, 3, 0.05];
  if (unit === "%") return [below && value < 0 ? -100 : 0, value > 100 ? 200 : 100, 1];
  if (unit === "rem" || unit === "em") return [below ? -Math.max(3, Math.ceil(Math.abs(value) * 2)) : 0, Math.max(4, Math.ceil(Math.abs(value) * 2.5)), 0.05];
  if (unit === "deg") return [-360, 360, 1];
  if (unit === "turn") return [-1, 1, 0.05];
  if (unit === "s") return [0, Math.max(5, value * 2), 0.1];
  if (unit === "ms") return [0, far(1000, 2), 50];
  if (unit === "fr") return [0.5, 6, 0.5];
  if (/^v(w|h|min|max)$/.test(unit)) return [0, 100, 1];
  if (!unit && value !== 0 && PLAIN.test(property)) return [below ? -far(10, 2) : /^grid|^column/.test(property) ? 1 : 0, far(10, 2), 1];
  if (/width$/.test(property) && value >= 200) return [Math.min(300, value), Math.max(1400, value), 10];
  return [below && value !== 0 ? -far(40, 2.5) : 0, far(40, 2.5), 1];
}

// The number as it is written after a slider has moved to it. A bare 0 that is a
// length takes a unit once it is something else.
export function numberLike({ value: was, unit, property, part }, value, step) {
  const places = (String(step).split(".")[1] || "").length;
  const number = Number(Number(value).toFixed(places));
  if (unit || part || was !== 0 || PLAIN.test(property)) return `${number}${unit}`;
  return number ? `${number}px` : "0";
}
