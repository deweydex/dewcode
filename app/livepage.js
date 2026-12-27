// What to change in a page that is running, when its files have changed: the
// words, the colours and the sizes that are different now, so that the page goes
// on from where it is. What a script may have used already, such as an id or the
// number of boxes there are, can't be changed under it: then the page has to
// start again.
//
//   const was = pictureOf(at, source, page);
//   ... the student types ...
//   changesBetween(was, pictureOf(at, now, nowPage))   // [] to change nothing, null to start again
//
// inpage.js carries the changes out, inside the page.

import { inCss, inSet, useOf } from "./addresses.js";
import { OWN_CSS, STAMP } from "./pagecode.js";

// at: which page. source: its HTML as the file has it, numbered (stamped in
// pagecode.js). page: the same with its files filled in (pagefiles.js), and the
// CSS and JavaScript of a Web cell.
export function pictureOf(at, source, { given, files, names, css = "", js = "" }) {
  const doc = new DOMParser().parseFromString(source, "text/html");
  const scripted = [...doc.querySelectorAll("*")].some((element) => element.localName === "script" || element.getAttributeNames().some((name) => name.startsWith("on")));
  return { at, doc, given, css, js, scripted: scripted || !!js.trim(), data: [...files.flat(), ...names.flat()] };
}

// What an attribute holds, once the files it names are in it.
function filled({ given }, element, name) {
  const value = element.getAttribute(name);
  const put = (address) => given.get(address) ?? null;
  if (value === null) return null;
  if (name === "srcset") return inSet(value, put);
  if (name === "style") return inCss(value, put);
  return useOf(element.localName, name, element.getAttribute("rel")) === "file" ? put(value) ?? value : value;
}

// The attributes a script seldom reads, beside those in SVG that say where and
// what colour. The rest start a page that has a script again.
const LOOKS = /^(style|src|srcset|sizes|href|alt|title|width|height|placeholder|lang|dir|poster|colspan|rowspan|target|loading|content|media|cite|viewbox|fill|stroke|stroke-[a-z]+|opacity|transform|points|d|x|y|x1|x2|y1|y2|dx|dy|r|rx|ry|cx|cy|offset|stop-color|text-anchor|font-size)$/i;

// The changes that turn one into the other:
//   { n, attribute, value }   value null takes it away
//   { n, words, was }         the writing in an element that holds nothing else
//   { n, child, words, was }  one piece of it, among other elements
//   { n, css }                what a <style> says
// n is the element's number.
export function changesBetween(was, now) {
  if (was.at !== now.at || was.js !== now.js || was.data.length !== now.data.length || was.data.some((one, i) => one !== now.data[i])) return null;
  const scripted = was.scripted || now.scripted;
  const changes = was.css === now.css ? [] : [{ n: OWN_CSS, css: now.css }];

  // Whether everything that is different can be changed in place.
  function goesOn(one, other) {
    if (one.nodeType !== other.nodeType) return false;
    if (one.nodeType !== Node.ELEMENT_NODE) return true;   // its words are looked at from the element around them
    const number = one.getAttribute(STAMP);
    const n = number === null ? null : Number(number);
    if (one.localName !== other.localName || number !== other.getAttribute(STAMP)) return false;
    for (const name of new Set([...one.getAttributeNames(), ...other.getAttributeNames()])) {
      const value = filled(now, other, name);
      if (filled(was, one, name) === value) continue;
      if (n === null || one.localName === "script" || name.startsWith("on") || (scripted && !LOOKS.test(name))) return false;
      changes.push({ n, attribute: name, value });
    }
    if (one.localName === "script") return one.textContent === other.textContent;
    if (one.localName === "template") return one.innerHTML === other.innerHTML;
    if (one.localName === "style") {
      const css = ({ given }, { textContent }) => inCss(textContent, (address) => given.get(address) ?? null);
      if (css(was, one) !== css(now, other)) changes.push({ n, css: css(now, other) });
      return true;
    }
    if (!one.firstElementChild && !other.firstElementChild) {
      if (one.textContent === other.textContent) return true;
      if (n === null) return false;
      changes.push({ n, words: other.textContent, was: one.textContent });
      return true;
    }
    const [before, after] = [[...one.childNodes], [...other.childNodes]];
    if (before.length !== after.length) return false;
    return before.every((node, child) => {
      if (node.nodeType === Node.TEXT_NODE && after[child].nodeType === Node.TEXT_NODE && node.data !== after[child].data) {
        if (n === null) return !node.data.trim() && !after[child].data.trim();
        changes.push({ n, child, words: after[child].data, was: node.data });
      }
      return goesOn(node, after[child]);
    });
  }

  return goesOn(was.doc.documentElement, now.doc.documentElement) ? changes : null;
}
