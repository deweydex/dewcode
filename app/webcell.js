// What can be done with the page a Web cell makes, beside running it where it
// is: opened in a tab of its own, made into real files in My work, or
// downloaded.

import { framePage, onePage, siteFiles, pageTitle } from "./webpage.js";
import { filledIn, oneFolderIn } from "./pagefiles.js";
import { leftOut, sayLink, sayMissing, webLink } from "./webframe.js";
import { pathIn } from "./addresses.js";
import { pageZip } from "./downloads.js";
import { joinPlans } from "./tree.js";
import * as work from "./work.js";
import { stuckWords, watchPage } from "./stuck.js";
import { ask, download, el, slug, toast } from "./ui.js";

// A link pressed in the page. A cell is one page, so there is nowhere to go.
export function linkInCell(under, to, folder) {
  const path = pathIn(to);
  if (path === null) { sayLink(under, webLink(to), ", outside this page, and can't be shown inside it."); return; }
  sayLink(under, el("code", {}, path), ". A Web cell shows one page, so links between pages don't work here. ",
    work.tree.resolve(path, folder)?.kind === "file" ? "They do once you download the page as separate files, which takes that file too." : `There is no ${path} in My work, either.`);
}

// The page full size in a tab of its own. It runs in a sandboxed frame, as in
// the cell, so its script can't reach dewcode or the student's work. What it
// couldn't be given, and where a link goes, is said along the tab's foot.
// here(): who is looking for files (missing.js). notebook: its name.
export async function openPage(cell, here, notebook) {
  const title = pageTitle(cell, notebook);
  const tab = window.open("", "_blank");
  if (!tab) { toast("The new tab was blocked. Allow pop-ups for dewcode, or download the page instead."); return; }
  tab.opener = null;
  const page = await filledIn(cell, here().folder, { blank: true });
  if (tab.closed) return;
  const doc = tab.document;
  doc.open();
  doc.write(`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%}body{display:flex;flex-direction:column}
iframe{flex:1;border:0;width:100%}#said{font:15px/1.5 system-ui,sans-serif;color:#1b2440;background:#f1f4f9;border-top:1px solid #d3ddec;padding:0 1rem;max-height:40%;overflow:auto}
#said:empty{display:none}#said button{display:none}#said p{margin:.5rem 0}</style>`);
  doc.close();
  doc.title = title;
  let frame = null;
  const said = el("div", { id: "said", role: "status" }, ...leftOut(page, here()));
  doc.body.append(said);
  function show() {
    frame = el("iframe", { sandbox: "allow-scripts allow-modals allow-forms", title });
    frame.srcdoc = framePage(page, title);
    said.before(frame);
    watchPage(frame, { redraw: show, stopped(alone) {
      const { text, hint } = stuckWords(alone, true);
      said.append(el("p", {}, text), el("p", {}, `${hint} Then open the page again.`));
    } });
  }
  show();
  tab.addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow || e.data?.dcweb !== 1) return;
    if (e.data.kind === "missing") sayMissing(said, e.data.path, page, here());
    if (e.data.kind === "link" && typeof e.data.to === "string") linkInCell(said, e.data.to, here().folder);
  });
}

// The page as real files: a folder named after it, beside the notebook, with
// index.html, style.css and script.js in it, and index.html opened. The files
// the page uses stay where they are, and its paths go to them.
export async function makeProject(cell, folder, notebook) {
  const title = pageTitle(cell, notebook);
  const name = title.replace(/[\\/:*?"<>|\s]+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, 60).trim() || "Website";
  const encoder = new TextEncoder();
  let index;
  try {
    const page = oneFolderIn(cell, folder);
    // The page gets its title in its head, so a cell that names it needs it there only.
    if (!/<html[\s>]/i.test(page.source)) page.source = page.source.replace(/<title[^>]*>[\s\S]*?<\/title>\s*/i, "");
    await work.run(() => {
      const made = work.tree.planNewFolder(folder, name);
      const files = siteFiles(page, title).map((f) => work.tree.planNewFile(made.item.id, f.name, encoder.encode(f.text)));
      index = files[0].item.id;
      return joinPlans(made, ...files);
    });
  } catch (err) { toast(`The project couldn't be saved (${err.message}).`, { timeout: 0 }); return; }
  location.hash = `#/f/${index}`;
}

// Download the page…: as files that open in any browser and can go on a
// website, either one index.html with everything inside, or index.html,
// style.css, script.js and the files it uses in a .zip. number: the cell's.
export async function downloadPage(cell, folder, notebook, number) {
  const form = await ask({
    title: "Download the page",
    body: [el("dl", { class: "ask-choices" },
      el("dt", {}, "One file (.html)"), el("dd", {}, "The page, with everything it uses inside it. It opens in any browser, and is easy to send."),
      el("dt", {}, "Separate files (.zip)"), el("dd", {}, "index.html, style.css and script.js, with any files the page uses, the way a website is kept."))],
    buttons: [{ label: "One file", value: "one" }, { label: "Separate files", value: "separate" }, { label: "Cancel", value: "" }],
  });
  if (!form) return;
  const base = `${slug(notebook) || "notebook"}-page-${number}`;
  const title = pageTitle(cell, notebook);
  await work.settled();
  if (form === "one") {
    const page = await filledIn(cell, folder);
    download(new Blob([onePage(page, title)], { type: "text/html" }), `${base}.html`);
    if (page.tooBig.length) toast(`Too large to go inside the page: ${page.tooBig.map((i) => i.name).join(", ")}. Separate files take everything.`, { timeout: 0 });
    return;
  }
  const { blob, index } = await pageZip(cell, folder, title);
  download(blob, `${base}.zip`);
  if (index.includes("/")) toast(`Once it is unzipped, the page is ${index}, since its code uses files outside its own folder.`);
}
