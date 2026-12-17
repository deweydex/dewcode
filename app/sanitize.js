// Clean HTML before it joins the page: Markdown from a text cell, and HTML
// output such as a pandas table.
//
// A notebook can come from anyone, through a file or a share link, and the page
// it opens on also holds every other notebook in this browser. So nothing that
// can run is let through: no script, no frames, no event attributes, no
// javascript: addresses. Styles are kept, because pandas' styled tables need
// them. Code that should run belongs in a JavaScript or HTML/CSS cell, whose frame is
// sandboxed away from the page.

const DROP = new Set(["SCRIPT", "IFRAME", "FRAME", "OBJECT", "EMBED", "LINK", "META", "BASE", "FORM", "TEMPLATE", "NOSCRIPT"]);
const URL_ATTRS = new Set(["href", "src", "xlink:href", "action", "formaction", "poster", "srcset"]);

function safeUrl(value, attr) {
  const v = value.trim().replace(/[\u0000-\u001f\s]+/g, "").toLowerCase();
  if (v.startsWith("javascript:") || v.startsWith("vbscript:")) return false;
  if (v.startsWith("data:")) return attr !== "href" && /^data:image\/(png|jpe?g|gif|webp|svg\+xml);/.test(v);
  return true;
}

export function sanitize(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT);
  const remove = [];
  for (let el = walker.nextNode(); el; el = walker.nextNode()) {
    if (DROP.has(el.tagName)) { remove.push(el); continue; }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on")) el.removeAttribute(attr.name);
      else if (URL_ATTRS.has(name) && !safeUrl(attr.value, name)) el.removeAttribute(attr.name);
    }
    if (el.tagName === "A" && el.getAttribute("href")) {
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
    }
  }
  remove.forEach((el) => el.remove());
  return doc.body.innerHTML;
}
