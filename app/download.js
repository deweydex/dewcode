// Download or share: the one window a notebook leaves dewcode by. It offers
// the forms a hand-in can take, those that apply to this notebook only, and
// chooses the likeliest first: the .zip when the notebook's code uses files,
// the notebook alone when it uses none, and whatever the student chose last
// time when that is here. The file is named for a teacher's pile. handin.js
// works out what each form holds.

import * as work from "./work.js";
import { filesUsed } from "./filesused.js";
import { toPy, toShareCode, handInName, PACK_LIMIT } from "./formats.js";
import { toHtml } from "./snapshot.js";
import { hasMaths, loadKatex } from "./markdown.js";
import { loadSettings, updateSettings } from "./settings.js";
import { el, icon, toast, download, ago } from "./ui.js";
import { stillPages } from "./pagefiles.js";
import { notebookZip, packedNotebook, notebookAlone, folderZip, sizeOf } from "./handin.js";

const SHARE_WARN_LENGTH = 8000;
const LAST_KEY = "dewcode:downloaded";
const lastDownloads = () => { try { return JSON.parse(localStorage.getItem(LAST_KEY) || "{}"); } catch { return {}; } };

// As the column gives a file's size: 19 B, 4 KB, 1.2 MB.
const size = (bytes) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

// nb: the notebook as it is on the page. own: whether it is the student's,
// in My work (the Tour and a shared notebook have no folder and no files).
export async function openDownloadDialog(nb, { own }) {
  const settings = loadSettings();
  const item = own ? work.tree.get(nb.id) : null;
  const folder = item?.parent ?? null;
  const folderName = work.tree.folderName(folder);
  const { used, missing } = own ? await filesUsed(work.tree, work.bytesFor, nb.cells, folder) : { used: [], missing: [] };
  if (document.querySelector("dialog.handin")) return;   // asked for twice while the code was read
  const chosen = new Set(used.map((f) => f.item.id));
  const picked = () => used.filter((f) => chosen.has(f.item.id));
  const name = nb.name;

  // Each form that applies: what it is called, what it is for, and how it is
  // made.
  const forms = [
    { id: "zip", applies: used.length > 0, label: `${name} and the files it uses (.zip)`, ending: ".zip", files: true,
      note: "Runs in dewcode, Jupyter or Colab once unzipped.",
      make: () => notebookZip(nb, picked()) },
    { id: "packed", applies: used.length > 0, label: `${name} with its files packed inside (.ipynb)`, ending: ".ipynb", files: true,
      note: "One file, for a course site that takes only .ipynb. The files unpack in dewcode; in Jupyter they must be saved beside it.",
      make: () => packedNotebook(nb, picked()) },
    { id: "alone", label: `${name} alone (.ipynb)`, ending: ".ipynb",
      note: used.length === 1 ? `Leaves out ${used[0].item.name}, which its code uses.`
        : used.length ? `Leaves out the ${used.length} files its code uses.` : "A Jupyter notebook, with outputs. Opens in Jupyter, Colab and VS Code.",
      make: async () => notebookAlone(nb) },
    { id: "folder", applies: own, label: `The whole of ${folderName} (.zip)`, ending: ".zip", whole: true,
      note: "Every notebook and file in it, those its code does not use as well.",
      make: () => folderZip(folder) },
    { id: "page", label: "A page to read (.html)", ending: ".html",
      note: "The notebook as it is, outputs and all, for reading in any browser.",
      make: async () => {
        const maths = nb.cells.some((c) => hasMaths(c.kind === "text" ? c.source : JSON.stringify(c.outputs || [])));
        const katex = maths ? await loadKatex({ styles: false }).catch(() => null) : null;
        return new Blob([toHtml(nb, { katex, pages: await stillPages(nb.cells, folder), openUrl: `${location.origin}${location.pathname}#/share/${await toShareCode(nb)}` })], { type: "text/html" });
      } },
    { id: "py", label: `${name}'s code alone (.py)`, ending: ".py",
      note: "One Python file. Text, SQL, JavaScript and Web cells become comments.",
      make: async () => new Blob([toPy(nb)], { type: "text/x-python" }) },
  ].filter((form) => form.applies !== false);
  const byId = (id) => forms.find((f) => f.id === id);
  let current = byId(settings.handInForm) || byId("zip") || byId("alone");
  // Why there is no .zip of the notebook with its files, for someone asked for one.
  const noZip = !own || used.length ? "" : missing.length
    ? `${name}'s code names ${missing[0].path} in cell ${missing[0].cell}, but it isn't in ${folderName}, so it can't go with ${name}.`
    : `${name}'s code uses no files, so there is no .zip of ${name} with its files.`;

  const dialog = el("dialog", { class: "handin", "aria-labelledby": "handin-title" });
  const choices = el("div", { class: "handin-forms", role: "radiogroup", "aria-labelledby": "handin-title" });
  const fileList = el("ul", { class: "handin-files" });
  const filesBox = !used.length ? el("p", { class: "handin-no-files", hidden: noZip ? undefined : "" }, noZip)
    : el("section", { class: "handin-files-box", "aria-labelledby": "handin-files-title" }, el("h3", { id: "handin-files-title" }, `Files ${name} uses, found in its code`), fileList);
  const yourName = el("input", { type: "text", id: "handin-who", value: settings.yourName || "", autocomplete: "name", spellcheck: "false" });
  const fileName = el("input", { type: "text", id: "handin-name", spellcheck: "false" });
  const said = el("p", { class: "handin-said", role: "status" });
  let named = false;     // the student wrote their own file name

  const suggested = () => handInName([yourName.value, folder ? folderName : "", current.whole ? "" : name], current.ending);
  const refresh = () => {
    if (!named) fileName.value = suggested();
    // The list keeps its place whichever form is chosen, so nothing below it moves.
    filesBox.classList.toggle("off", !current.files);
    for (const box of fileList.querySelectorAll("input")) box.disabled = !current.files;
    for (const input of choices.querySelectorAll("input")) input.checked = input.value === current.id;
  };

  for (const form of forms) {
    const id = `handin-${form.id}`;
    const input = el("input", { type: "radio", name: "handin-form", id, value: form.id,
      "aria-describedby": `${id}-note` });
    input.addEventListener("change", () => { current = form; refresh(); });
    const note = el("span", { class: "handin-note", id: `${id}-note` }, form.note);
    if (form.id === "page") {
      note.append(" Or ", el("button", { type: "button", class: "link-button", onclick: () => { dialog.close(); setTimeout(() => window.print(), 50); } }, "print it, or save it as a PDF…"));
    }
    choices.append(el("div", { class: "handin-form" }, input, el("label", { for: id }, form.label), note));
  }

  for (const f of used) {
    const id = `handin-file-${f.item.id}`;
    const box = el("input", { type: "checkbox", id, checked: "" });
    box.addEventListener("change", () => { if (box.checked) chosen.add(f.item.id); else chosen.delete(f.item.id); checkPacking(); });
    const how = { read: `read in cell ${f.cell}`, imported: `imported in cell ${f.cell}`, written: `written in cell ${f.cell}`, used: `used in cell ${f.cell}`, linked: `linked in cell ${f.cell}` }[f.how];
    fileList.append(el("li", {}, box, el("label", { for: id }, el("code", {}, f.path)), el("span", { class: "handin-how" }, `${how}, ${size(f.item.size || 0)}`)));
  }
  for (const m of missing) {
    fileList.append(el("li", { class: "handin-missing" }, el("code", {}, m.path),
      el("span", { class: "handin-how" }, `named in cell ${m.cell}, but not in ${folderName}, so it can't go in`)));
  }

  // Packing makes the file a third bigger than the data, so it stops at 10 MB.
  const packed = choices.querySelector("#handin-packed");
  const checkPacking = () => {
    if (!own || !used.length) return;
    const over = sizeOf(picked()) > PACK_LIMIT;
    packed.disabled = over;
    choices.querySelector("#handin-packed-note").textContent = over ? `The files come to ${size(sizeOf(picked()))}; packing stops at 10 MB. Send the .zip.` : byId("packed").note;
    if (over && current.id === "packed") { current = byId("zip"); refresh(); }
  };

  yourName.addEventListener("input", refresh);
  fileName.addEventListener("input", () => { named = fileName.value.trim() !== "" && fileName.value !== suggested(); });

  const linkButton = el("button", { type: "button", onclick: async () => {
    const url = `${location.origin}${location.pathname}#/share/${await toShareCode(nb)}`;
    let text;
    try { await navigator.clipboard.writeText(url); text = "Link copied. It holds the notebook, without outputs."; } catch { text = url; }
    if (used.length) text += ` It carries ${name}, not ${used.length === 1 ? used[0].item.name : `the ${used.length} files its code uses`}: download the .zip for ${used.length === 1 ? "that" : "those"}.`;
    if (url.length > SHARE_WARN_LENGTH) text += ` It is ${url.length.toLocaleString()} characters long; some apps cut links this long, so send a file instead.`;
    said.textContent = text;
  } }, icon("link"), "Copy a link");

  const downloadButton = el("button", { type: "button", class: "primary", onclick: async () => {
    downloadButton.disabled = true;
    try {
      const blob = await current.make();
      let file = fileName.value.trim() || suggested();
      if (!file.toLowerCase().endsWith(current.ending)) file += current.ending;
      download(blob, file);
      // Alone because there were no files to go with it isn't a choice to
      // leave files out next time.
      updateSettings({ handInForm: current.id === "alone" && !used.length ? null : current.id, yourName: yourName.value.trim() });
      if (own) localStorage.setItem(LAST_KEY, JSON.stringify({ ...lastDownloads(), [nb.id]: Date.now() }));
      dialog.close();
      toast(`Downloaded ${file}.`);
    } catch (err) {
      said.textContent = `That couldn't be made: ${err.message}`;
      downloadButton.disabled = false;
    }
  } }, icon("download"), "Download");

  dialog.append(
    el("h2", { id: "handin-title" }, `Download or share ${name}`),
    choices,
    filesBox,
    el("div", { class: "handin-naming" },
      el("label", { for: "handin-who" }, "Your name, for files you hand in"), yourName,
      el("label", { for: "handin-name" }, "File name"), fileName),
    own ? el("p", { class: "handin-last" }, `Last downloaded: ${ago(lastDownloads()[nb.id])}`) : "",
    el("div", { class: "handin-foot" }, said,
      el("div", { class: "dialog-actions" }, linkButton, el("button", { type: "button", onclick: () => dialog.close() }, "Close"), downloadButton)));
  // Enter in a choice or a name downloads, as in any form.
  dialog.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) { e.preventDefault(); downloadButton.click(); } });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  refresh();
  checkPacking();
  dialog.showModal();
  choices.querySelector(`#handin-${current.id}`).focus();
}
