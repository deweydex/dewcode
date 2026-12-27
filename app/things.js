// What can be done to a thing in My work, a folder, a notebook or a file:
// a new file, a copy, a new name, another place, gone for good. Each asks
// what has to be asked first: a name that is taken, a path in someone's code
// that would no longer find its file. The column (column.js) calls these and
// then shows where the thing is now.

import * as work from "./work.js";
import { blankNotebook, freshNotebook } from "./cells.js";
import { joinPlans } from "./tree.js";
import { toIpynb, fromIpynb, fromPy } from "./formats.js";
import { contentOf, flushAll } from "./saver.js";
import { loadSettings } from "./settings.js";
import { readWords, kindOf, endingOf } from "./files.js";
import { NEW_SITE } from "./site.js";
import { el, icon, ask, toast, download, slug } from "./ui.js";

// ------------------------------------------------------------------ made, and copied

// Asks for a new file's name, ending and all: the ending says what it is, to
// dewcode and to every other program. It starts empty; one that ends in .ipynb
// is a notebook. Gives the thing made, or null.
export async function newFile(folder) {
  const input = el("input", { type: "text", id: "new-file-name", class: "ask-name", autocomplete: "off", spellcheck: "false", "aria-describedby": "new-file-hint new-file-problem" });
  const problem = el("p", { class: "name-note", id: "new-file-problem", role: "alert", hidden: "" });
  const why = () => {
    const wanted = input.value.trim();
    const ending = endingOf(wanted);
    const kind = ending === "ipynb" ? "notebook" : "file";
    const taken = work.tree.nameProblem(kind === "notebook" ? wanted.slice(0, -6) : wanted, kind, folder);
    if (taken) return taken;
    if (!ending) return `Give it an ending, which says what it is: ${wanted.replace(/\.+$/, "") || "notes"}.txt, for one.`;
    if (kind === "file" && !kindOf(wanted).text) return `A .${ending} file isn't written by hand. Bring one from your computer with Add files.`;
    return null;
  };
  const say = (words) => { problem.textContent = words || ""; problem.hidden = !words; if (words) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid"); };
  input.addEventListener("input", () => say(null));
  const answer = await ask({
    title: "New file",
    body: [
      el("p", {}, "In ", el("code", {}, `${work.tree.pathOf(folder)}/`)),
      el("label", { for: "new-file-name", class: "ask-label" }, "Its name, with its ending"),
      input, problem,
      el("p", { class: "setting-note", id: "new-file-hint" }, "The ending says what it is: .py for Python your notebooks can import, .csv for a table, .txt or .md for words, .html, .css and .js for a web page."),
    ],
    buttons: [{ label: "Make it", value: "make", when: () => { const words = why(); say(words); if (words) input.focus(); return !words; } }, { label: "Cancel", value: "no" }],
    onOpen: (dialog) => {
      input.focus();
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); dialog.querySelector(".dialog-actions button").click(); } });
    },
  });
  if (answer !== "make") return null;
  const name = input.value.trim();
  const { item } = await work.run(() => (endingOf(name) === "ipynb"
    ? work.tree.planNewNotebook(freshNotebook(name.slice(0, -6), folder, loadSettings()))
    : work.tree.planNewFile(folder, work.tree.freeName(name, "file", folder), new Uint8Array())));
  return item;
}

// A folder with a page, a stylesheet and a script in it, with nothing in them
// yet: the Canvas offers something to start from (sitepage.js). Gives the page.
export async function newWebsite(folder) {
  let page;
  await work.run(() => {
    const made = work.tree.planNewFolder(folder, "My website");
    const files = NEW_SITE.map((name) => work.tree.planNewFile(made.item.id, name, new Uint8Array()));
    page = files[0].item;
    return joinPlans(made, ...files);
  });
  return page;
}

export async function duplicate(id) {
  const { name, parent } = work.tree.get(id);
  const { cells } = await contentOf(id);
  const { item } = await work.run(() => work.tree.planNewNotebook(blankNotebook(`${name} copy`, structuredClone(cells), parent)));
  toast(`Duplicated ${name} as ${item.name}.`);
  return item;
}

// A .py file's cells as a notebook of its own, beside it: its # %% marks
// become cells, and a file without them is one cell. The file stays as it is.
export async function notebookFrom(id) {
  const { name, parent } = work.tree.get(id);
  const { notebook } = fromPy(readWords(await contentOf(id))?.text ?? "", name.replace(/\.py$/i, ""));
  return (await work.run(() => work.tree.planNewNotebook({ ...notebook, parent }))).item;
}

// The thing alone, as a file on the computer.
export async function downloadThing(id) {
  const { kind, name } = work.tree.get(id);
  const body = await contentOf(id);
  if (kind === "notebook") download(new Blob([JSON.stringify(toIpynb({ name, cells: body.cells }), null, 1)], { type: "application/x-ipynb+json" }), `${slug(name) || "notebook"}.ipynb`);
  else download(new Blob([body]), name);
}

// ------------------------------------------------------------------ another name, another place

// Carries out a change that could leave code looking in the wrong place: the
// paths it would break in a notebook are said first, with the choice to go
// ahead. A website's own files are changed to go on finding each other.
async function change(plan, verb) {
  await work.ready();
  const broken = await work.brokenBy(plan());
  if (broken.length && !(await askBroken(broken, verb))) return false;
  await flushAll();
  const { contents } = await work.run(() => work.withFollowers(plan()));
  const names = contents.map(({ id }) => work.tree.get(id).name);
  if (names.length) toast(`The code in ${new Intl.ListFormat("en").format([...names.slice(0, 3), ...(names.length > 3 ? [`${names.length - 3} more`] : [])])} has the new ${verb === "Move" ? "place" : "name"} too.`);
  return true;
}

// Gives the thing under its new name, or null if it stays as it was. A file
// given the ending .ipynb becomes the notebook it holds.
export async function rename(id, name) {
  const item = work.tree.get(id);
  if (item.kind !== "file" || endingOf(name) !== "ipynb") return (await change(() => work.tree.planRename(id, name), "Rename")) ? work.tree.get(id) : null;
  try {
    const stem = name.slice(0, -6);
    const { notebook } = fromIpynb(readWords(await contentOf(id)).text, stem);
    const made = () => work.tree.planNewNotebook({ ...notebook, name: stem, parent: item.parent });
    return (await work.run(() => { const plan = made(); return { ...joinPlans({ drop: [id] }, plan), item: plan.item }; })).item;
  } catch { toast(`${item.name} doesn't hold a notebook, so its name can't end in .ipynb.`); return null; }
}

// Whether it was moved.
export async function move(id, folder) {
  const { kind, name, parent } = work.tree.get(id) || {};
  if (!kind || parent === folder) return false;
  if (kind === "folder" && (folder === id || work.tree.isInside(folder, id))) { toast("A folder can't go inside itself."); return false; }
  const other = work.tree.clash(name, kind, folder);
  const choice = other && (await askSameName({ other, folder, verb: "move" })).choice;
  if (choice === "cancel") return false;
  return change(() => (choice === "both"
    ? joinPlans(work.tree.planMove(id, folder), { patches: [{ id, name: work.tree.freeName(name, kind, folder) }] })
    : work.tree.planMove(id, folder, other?.id)), "Move");
}

export async function deleteForGood(id) {
  const { name } = work.tree.get(id);
  const sure = await ask({
    title: `Delete ${name} for good?`,
    body: [el("p", {}, "It can't be put back after this.")],
    buttons: [{ label: "Delete for good", value: "yes", className: "danger" }, { label: "Cancel", value: "no" }],
  });
  if (sure !== "yes") return;
  await work.run(() => work.tree.planDeleteNow(id));
  toast(`Deleted ${name} for good.`);
}

// ------------------------------------------------------------------ questions

// A name that is taken: { choice: "replace", "both" or "cancel", all }, all
// being whether to do the same for the rest still to come.
export async function askSameName({ other, folder, verb, rest = 0 }) {
  const all = rest ? el("input", { type: "checkbox", id: "same-all" }) : null;
  const choice = await ask({
    title: `${work.tree.folderName(folder)} already has a ${other.kind} called ${other.name}`,
    body: [
      el("p", {}, `Replace it puts the one there now in Recently deleted. Keep both ${verb}s this one as ${work.tree.freeName(other.name, other.kind, folder)}.`),
      all ? el("p", { class: "ask-option" }, all, el("label", { for: "same-all" }, `Do the same for the other ${rest === 1 ? "file" : `${rest} files`} with a name already here`)) : null,
    ],
    buttons: [{ label: "Replace it", value: "replace" }, { label: "Keep both", value: "both" }, { label: "Cancel", value: "cancel" }],
  });
  return { choice, all: !!all?.checked };
}

async function askBroken(broken, verb) {
  const answer = await ask({
    title: "This will break a path in your code",
    body: [
      el("p", {}, "Code names files by their path from the notebook's folder. After this, these paths won't find what they name:"),
      el("ul", { class: "ask-list" }, ...broken.slice(0, 8).map((b) => el("li", {}, el("strong", {}, b.notebook), " finds ", el("code", {}, b.name), " as ", el("code", {}, b.path)))),
      broken.length > 8 ? el("p", {}, `And ${broken.length - 8} more.`) : null,
      el("p", {}, "You can change the paths in the code afterwards."),
    ],
    buttons: [{ label: `${verb} anyway`, value: "yes" }, { label: "Cancel", value: "no" }],
  });
  return answer === "yes";
}

// Every folder, as a list to choose one from; null is My work itself, and
// undefined no choice. The folder it is in now can't be chosen, and a folder
// isn't offered itself or what is inside it.
export async function chooseFolder(id) {
  const item = work.tree.get(id);
  const option = (folder, depth) => {
    const here = item.parent === (folder?.id ?? null);
    const input = el("input", { type: "radio", name: "move-to", value: folder?.id ?? "", id: `move-${folder?.id ?? "top"}`, disabled: here ? "" : undefined });
    return el("li", { role: "none", style: `--level: ${depth}` }, input,
      el("label", { for: input.id }, icon("folder"), folder?.name ?? "My work", here ? el("span", { class: "column-sub" }, "here now") : null));
  };
  const optionsIn = (folder, depth) => [option(folder, depth),
    ...work.tree.childrenOf(folder?.id ?? null).filter((child) => child.kind === "folder" && child.id !== id).flatMap((child) => optionsIn(child, depth + 1))];
  const list = el("ul", { class: "move-list", role: "radiogroup", "aria-labelledby": "ask-title" }, ...optionsIn(null, 0));
  const chosen = () => list.querySelector("input:checked");
  const first = list.querySelector("input:not([disabled])");
  const answer = await ask({
    title: `Move ${item.name} to…`,
    body: [list, first ? "" : el("p", {}, "There is no other folder yet. To make one, press + by My work and choose New folder.")],
    buttons: [{ label: "Move", value: "move", when: () => !!chosen() }, { label: "Cancel", value: "no" }],
    onOpen: (dialog) => {
      const [button, cancel] = dialog.querySelectorAll(".dialog-actions button");
      button.disabled = true;
      list.addEventListener("change", () => { button.disabled = false; });
      list.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); button.click(); } });
      (first || cancel).focus();
    },
  });
  return answer === "move" ? chosen().value || null : undefined;
}
