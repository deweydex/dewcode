// What a run gave, drawn: the text it printed, its errors, and the values,
// tables and pictures it showed. An output is { type: "stream", "display",
// "error" or "note", … }, as the store and an .ipynb keep it.

import { el } from "./ui.js";
import { INTERACT } from "./formats.js";
import { renderMarkdown, typeset, latexAsMarkdown } from "./markdown.js";
import { sanitize } from "./sanitize.js";

// Adds one more output to what a container shows. controls(o) draws those
// interact() asks for, under(o) gives what follows an error's own words, and
// beside(picture) what goes with a picture.
export function appendOutput(container, o, { controls = null, under = () => [], beside = () => [] } = {}) {
  const follow = follows(container, o);
  if (o.type === "display") {
    const shown = o.data?.[INTERACT] && controls ? controls(o) : renderDisplay(o.data || {}, { metadata: o.metadata });
    container.append(shown.matches("img") ? el("div", { class: "picture" }, shown, ...beside(shown)) : shown);
  }
  else if (o.type === "note") container.append(el("p", { class: o.long ? "note after-long" : "note" }, o.text));
  else if (o.type === "error") {
    container.append(el("div", { class: "error", role: "alert" }, el("pre", {}, o.text), o.hint ? el("p", { class: "hint" }, o.hint) : null, ...under(o)));
  } else if (o.type === "stream") {
    const name = o.name || "stdout";
    const last = container.lastElementChild;
    if (o.long) container.append(batchOf(o.text, name));
    else if (last?.classList.contains("stream") && last.dataset.name === name) last.append(o.text);   // not += , which lays out all of it again for each line
    else container.append(el("pre", { class: "stream", "data-name": name }, o.text));
  }
  if (follow) container.scrollTop = container.scrollHeight;
}

// A batch of a great deal of printing (app/printer.js), in blocks: the browser
// lays out only what is in sight, and --lines gives it the height of the rest.
function batchOf(text, name) {
  const lines = text.split(/(?<=\n)/);
  const long = (n, tag, ...parts) => el(tag, { "data-long": "", style: `--lines: ${n}` }, ...parts);
  const batch = long(lines.length, "div");
  for (let i = 0; i < lines.length; i += 200) {
    const some = lines.slice(i, i + 200);
    const block = long(some.length, "pre", some.join(""));
    block.className = "stream";
    block.dataset.name = name;
    batch.append(block);
  }
  return batch;
}

// Once code has shown a great deal (app/printer.js), what shows it is a box
// that scrolls: under a cell by .after-long in the stylesheet, and the canvas
// always. It stays at its foot, where the newest is, unless the reader has
// scrolled up.
function follows(container, o) {
  if (!container.querySelector(":scope > :is(.after-long, [data-long])")) return !!o.long;
  return container.scrollTop + container.clientHeight >= container.scrollHeight - 20;
}

// A value in the richest form it came in. prose: the class its writing takes.
// still: for the .html copy, whose maths is drawn once the page is whole.
// metadata: how large a picture is to be, as Jupyter has it, for one with more
// dots than that.
export function renderDisplay(data, { prose = "cell-prose", still = false, metadata = {} } = {}) {
  if (data["text/html"]) return el("div", { class: "rich" }, sanitize(data["text/html"]));
  for (const mime of ["image/png", "image/jpeg"]) {
    if (data[mime]) return el("img", { ...sizeIn(metadata?.[mime]), src: `data:${mime};base64,${data[mime].replace(/\s/g, "")}`, alt: data["text/plain"] ? `Picture: ${data["text/plain"].slice(0, 80)}` : "A picture from the cell" });
  }
  if (data["image/svg+xml"]) return el("img", { src: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(data["image/svg+xml"])))}`, alt: data["text/plain"] ? `Picture: ${data["text/plain"].slice(0, 160)}` : "A drawing from the cell" });
  const words = data["text/markdown"] || (data["text/latex"] && latexAsMarkdown(data["text/latex"]));
  if (!words) return el("pre", { class: "result" }, data["text/plain"] ?? "");
  const written = el("div", { class: `rich ${prose}` }, renderMarkdown(words));
  if (!still) typeset(written);
  return written;
}

function sizeIn({ width, height } = {}) {
  return Number.isFinite(width) && Number.isFinite(height) ? { width, height } : {};
}

// Keeps an output, joining a run of print() text into one, as Jupyter does.
// Gives what is to be drawn: the output without the run and controls it was
// for, or that a turtle drew it. Batches of a great deal of printing aren't
// kept: they are on the page, and twice over is too much for an endless loop.
export function keepOutput(outputs, { id: _id, widget: _widget, drawing: _drawing, ...o }) {
  if (o.type === "stream" && o.long) return o;
  const last = outputs.at(-1);
  if (o.type === "stream" && last?.type === "stream" && last.name === o.name) last.text += o.text;
  else outputs.push(o);
  return o;
}
