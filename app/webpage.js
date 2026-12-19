// The page a Web cell makes, from its three parts: HTML, CSS and
// JavaScript. The same page is drawn under the cell, downloaded as one
// index.html or as three files, and shown in the .html copy.

const isDocument = (html) => /<html[\s>]/i.test(html);

// Keeps a part from closing the element it is placed in.
const inStyle = (css) => css.replace(/<\/style/gi, "<\\/style");
const inScript = (js) => js.replace(/<\/script/gi, "<\\/script");

// A cell's HTML is usually the inside of <body>. A student who writes a
// whole page, <html> and all, gets their page with the CSS and JavaScript
// put where they belong in it.
function assemble(html, head, foot, title) {
  if (isDocument(html)) {
    let page = html;
    page = /<\/head>/i.test(page) ? page.replace(/<\/head>/i, () => `${head}</head>`) : page.replace(/<html[^>]*>/i, (m) => `${m}<head>${head}</head>`);
    page = /<\/body>/i.test(page) ? page.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${foot}</body>`) : `${page}${foot}`;
    return /^\s*<!doctype/i.test(page) ? page : `<!doctype html>\n${page}`;
  }
  const titled = title ? `\n<title>${title.replace(/[<&]/g, (c) => (c === "<" ? "&lt;" : "&amp;"))}</title>` : "";
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">${titled}\n${head}\n</head>\n<body>\n${html}\n${foot}\n</body>\n</html>\n`;
}

// The page's name: its <title>, else its first heading, else the name given.
export function pageTitle(cell, fallback) {
  const m = (cell.source || "").match(/<title[^>]*>([\s\S]*?)<\/title>/i) || (cell.source || "").match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
  const text = m ? m[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() : "";
  return text || fallback;
}

// One file: the CSS and JavaScript inside the page.
export function onePage(cell, title) {
  const head = cell.css?.trim() ? `<style>\n${inStyle(cell.css)}\n</style>` : "";
  const foot = cell.js?.trim() ? `<script>\n${inScript(cell.js)}\n</script>` : "";
  return assemble(cell.source || "", head, foot, title);
}

// Three files, linked the way a site keeps them.
export function threeFiles(cell, title) {
  const head = '<link rel="stylesheet" href="style.css">';
  const foot = '<script src="script.js"></script>';
  return [
    { name: "index.html", text: assemble(cell.source || "", head, foot, title) },
    { name: "style.css", text: `${(cell.css || "").replace(/\s+$/, "")}\n` },
    { name: "script.js", text: `${(cell.js || "").replace(/\s+$/, "")}\n` },
  ];
}

// The page drawn under the cell, in a sandboxed frame. A small script ahead
// of the student's tells dewcode the page's height, and passes on what the
// page prints with console.log and any error, so they show under the frame.
// LINE marks where the student's JavaScript starts, so an error in it is
// counted from its own first line.
const HELPER = `<script>(()=>{const send=(m)=>parent.postMessage(Object.assign({dcweb:1},m),"*");
const show=(v)=>{if(typeof v==="string")return v;try{const s=JSON.stringify(v);return s===undefined?String(v):s}catch(e){return String(v)}};
for(const level of ["log","info","warn","error"]){const f=console[level];console[level]=(...a)=>{send({kind:"log",name:level==="log"||level==="info"?"stdout":"stderr",text:a.map(show).join(" ")+"\\n"});f.apply(console,a)}}
addEventListener("error",(e)=>{const line=e.lineno>=LINE?" (JavaScript, line "+(e.lineno-LINE+1)+")":"";send({kind:"error",text:String(e.message||e.error).replace(/^Uncaught /,"")+line})});
addEventListener("unhandledrejection",(e)=>send({kind:"error",text:String(e.reason)}));
new ResizeObserver(()=>send({kind:"size",h:document.documentElement.scrollHeight})).observe(document.documentElement)})()</script>`;

export function framePage(cell) {
  const style = `<style>${inStyle(cell.css || "")}</style>`;
  const js = cell.js || "";
  if (!js.trim()) return assemble(cell.source || "", HELPER.replace(/LINE/g, "Infinity") + style, "", "");
  // Where the student's script starts; filling in the number adds no lines.
  const marker = "\u0000DEWCODE-JS\u0000";
  const draft = assemble(cell.source || "", HELPER + style, `<script>${marker}</script>`, "");
  const line = draft.slice(0, draft.indexOf(marker)).split("\n").length;
  return assemble(cell.source || "", HELPER.replace(/LINE/g, String(line)) + style, `<script>${inScript(js)}</script>`, "");
}
