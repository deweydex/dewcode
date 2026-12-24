// Clean HTML before it joins the page: Markdown from a text cell, and HTML
// output such as a pandas table.
//
// A notebook can come from anyone, through a file or a share link, and the page
// it opens on also holds every other notebook in this browser. So nothing that
// can run is let through: no script, no frames, no event attributes, no
// javascript: addresses. Styles are kept, because pandas' styled tables need
// them. Code that should run belongs in a JavaScript or Web cell, whose frame is
// sandboxed away from the page.

// In small letters, as both kinds of element are compared: HTML gives its names
// in capitals, and what is inside an SVG drawing keeps its own. The last four
// move a drawing, and can give a link an address after it has been checked.
const DROP = new Set(["script", "iframe", "frame", "object", "embed", "link", "meta", "base", "form", "template", "noscript",
  "animate", "set", "animatetransform", "animatemotion"]);
const URL_ATTRS = new Set(["href", "src", "xlink:href", "action", "formaction", "poster", "srcset"]);

function safeUrl(value, attr) {
  const v = value.trim().replace(/[\u0000-\u001f\s]+/g, "").toLowerCase();
  if (v.startsWith("javascript:") || v.startsWith("vbscript:")) return false;
  if (v.startsWith("data:")) return attr !== "href" && /^data:image\/(png|jpe?g|gif|webp|svg\+xml);/.test(v);
  return true;
}

// Gives back the elements that were checked, to be put on the page as they are.
// Never text: some HTML reads differently the second time, and what was hidden
// the first time would then run.
export function sanitize(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT);
  const remove = [];
  for (let el = walker.nextNode(); el; el = walker.nextNode()) {
    const tag = el.localName.toLowerCase();
    if (DROP.has(tag)) { remove.push(el); continue; }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on")) el.removeAttribute(attr.name);
      else if (URL_ATTRS.has(name) && !safeUrl(attr.value, name)) el.removeAttribute(attr.name);
    }
    if (tag === "a" && (el.getAttribute("href") || el.getAttribute("xlink:href"))) {
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
    }
  }
  remove.forEach((el) => el.remove());
  const clean = document.createDocumentFragment();
  clean.append(...doc.body.childNodes);
  return clean;
}
