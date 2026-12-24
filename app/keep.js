// Keeping work in a folder on the computer: what the student sees (app/folder.js
// does the keeping). One window carries it from start to end, so nothing is
// asked for before it is explained:
//
//   the guide    what it is for, where to put the folder, and what the
//                browser is about to ask;
//   the picker   the browser's own window, over the guide;
//   a question   only if the folder holds something already;
//   copying      with how far it has got;
//   done         where the work is, and what to know for next time.
//
// It opens from the notice after a first save, from Keep in a folder… at the
// column's foot, and from an empty My work. Once a folder is in use, that same
// row opens Your folder: how it stands, another folder, or no folder.

import { el, icon } from "./ui.js";
import { here, installed } from "./offline.js";
import { offerInstallOnce, worthOffering, startInstall } from "./install.js";
import { canUseFolder, state, inUse, pick, inspect, isCurrent, connect, reconnect, leave } from "./folder.js";
import * as work from "./work.js";

const ASKED = "dewcode:install-asked";
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const both = (notebooks, files) => [notebooks && count(notebooks, "notebook"), files && count(files, "file")].filter(Boolean).join(" and ") || "nothing yet";
const strong = (words) => el("strong", {}, words);

export const KINDS_SHOWN = "notebooks, code, data, text, web pages, pictures and sound";

// ------------------------------------------------------------------ the offer

// Once, after a student's first notebook saves: a folder where the browser can
// use one, or installing where it can't.
export function offerOnce() {
  try { if (localStorage.getItem(ASKED)) return; } catch { return; }
  if (!canUseFolder() || inUse()) { offerInstallOnce(); return; }
  localStorage.setItem(ASKED, "1");
  const notice = el("div", { class: "feedback install-notice", role: "dialog", "aria-labelledby": "keep-notice-title" },
    el("h2", { id: "keep-notice-title" }, "Keep your work in a folder?"),
    el("p", {}, `Your notebooks are saved ${here()}. dewcode can keep them as files in a folder of yours too, where you can see them and open them on another computer.`),
    el("div", { class: "dialog-actions" },
      el("button", { type: "button", onclick: () => notice.remove() }, "Not now"),
      el("button", { type: "button", class: "primary", onclick: () => { notice.remove(); openGuide(); } }, "Show me how")));
  document.body.append(notice);
}

// ------------------------------------------------------------------ the window

let dialog = null;
let busy = false;

function show({ title, body = [], actions = [] }) {
  if (!dialog) {
    dialog = el("dialog", { class: "ask keep", "aria-labelledby": "keep-title" });
    // Copying can't be left half way with Escape; it is over in a moment.
    dialog.addEventListener("cancel", (e) => { if (busy) e.preventDefault(); });
    dialog.addEventListener("close", () => { dialog?.remove(); dialog = null; });
    document.body.append(dialog);
  }
  const buttons = actions.filter(Boolean).map((a) => el("button", { type: "button", class: a.class, onclick: (e) => a.run(e.currentTarget) }, a.icon ? icon(a.icon) : null, a.label));
  dialog.replaceChildren(el("h2", { id: "keep-title", tabindex: "-1" }, title), ...body.filter(Boolean),
    ...(buttons.length ? [el("div", { class: "dialog-actions" }, ...buttons)] : []));
  if (!dialog.open) dialog.showModal();
  (dialog.querySelector(".primary") || dialog.querySelector("h2")).focus();
}
const shut = () => dialog?.close();

// The words on the browser's own button, which differ by computer.
const SELECT = /Win/.test(navigator.platform) ? "Select Folder" : "Open";

export function openGuide({ said = "" } = {}) {
  show({
    title: "Keep your work in a folder",
    body: [
      el("p", {}, "Your notebooks and files can be real files in a folder on this computer, which you can see, copy and open elsewhere. Here you go on working as before."),
      el("h3", {}, "Where to put the folder"),
      el("ul", {},
        el("li", {}, strong("You use more than one computer: "), "in OneDrive, or another place that saves your files so you can open them on any of them."),
        el("li", {}, strong("You only use this one: "), "Documents is fine.")),
      el("h3", {}, "What to do"),
      el("ol", {},
        el("li", {}, "Press ", strong("Choose a folder"), " and go to the place you want."),
        el("li", {}, "Make a new folder there called ", strong("dewcode"), ", or find the one you made on another computer."),
        el("li", {}, "Open that folder and press ", strong(SELECT), ". The browser asks if dewcode may change files in it: say yes.")),
      el("p", { class: "keep-note" }, `It has to be a folder of its own, not all of Documents or the Desktop. dewcode shows ${KINDS_SHOWN}; anything else in it, such as a Word document or a PDF, stays there but isn't shown.`),
      el("p", { class: "keep-said", role: "status" }, said),
    ],
    actions: [{ label: "Not now", run: shut }, { label: "Choose a folder", class: "primary", run: () => choose() }],
  });
}

async function choose() {
  let chosen;
  const back = (said) => (inUse() ? openFolder({ said }) : openGuide({ said }));
  try { chosen = await pick(); } catch (err) { back(`The browser couldn't open its window: ${err.message}`); return; }
  if (!chosen) { back("No folder was chosen, so nothing has changed."); return; }
  if (await isCurrent(chosen).catch(() => false)) { openFolder({ said: "That is the folder you are using now." }); return; }
  show({ title: `Looking in the ${chosen.name} folder…` });
  let found;
  try { found = await inspect(chosen); } catch (err) { failed(chosen, err); return; }
  const mine = work.tree.inside(null).some((i) => i.kind !== "folder");
  const others = found.files + found.left;
  if (found.notebooks) {
    show({
      title: `The ${chosen.name} folder already has notebooks in it`,
      body: [el("p", {}, `It holds ${both(found.notebooks, found.files)}. Use it, and they come into My work.${mine ? " What is in My work now goes into the folder beside them, and nothing is replaced." : ""}`)],
      actions: [{ label: "Choose another", run: () => choose() }, { label: "Use this folder", class: "primary", run: () => move(chosen) }],
    });
  } else if (others) {
    show({
      title: `The ${chosen.name} folder has other things in it`,
      body: [el("p", {}, `It holds ${count(others, "file")} and no notebooks. Your work is easier to find in a folder of its own: choose again, and make a new folder inside this one.`)],
      actions: [{ label: "Use it anyway", run: () => move(chosen) }, { label: "Choose again", class: "primary", run: () => choose() }],
    });
  } else move(chosen);
}

async function move(chosen) {
  const before = inUse() ? state().name : null;
  busy = true;
  const bar = el("progress", { "aria-label": "How much is copied" });
  const line = el("p", { class: "keep-note", role: "status" }, "");
  show({ title: `Copying your work to the ${chosen.name} folder`, body: [bar, line] });
  try {
    const done = await connect(chosen, { onStep: (n, of) => { if (of) { bar.max = of; bar.value = n; line.textContent = `${n} of ${of}`; } } });
    finished(chosen, done, before);
  } catch (err) {
    await leave().catch(() => {});
    failed(chosen, err);
  } finally { busy = false; }
}

function finished(chosen, { notebooks, files, met }, before) {
  const app = !installed() && worthOffering();
  show({
    title: `Your work is in your ${chosen.name} folder`,
    body: [
      el("p", {}, `${both(notebooks, files)}. From now on each change is saved there as you make it.`.replace(/^nothing yet\. /, "")),
      before ? el("p", {}, `Your ${before} folder keeps the files it had.`) : null,
      met.length ? el("p", {}, `${met.length === 1 ? "One name was" : `${met.length} names were`} in both places, so both are kept. The one from here has “(other copy)” after its name.`) : null,
      el("h3", {}, "For next time"),
      el("ul", {},
        el("li", {}, strong("On another computer: "), "open dewcode there, press ", strong("Keep in a folder…"), " at the foot of the left column, and choose this same folder."),
        installed() ? null : el("li", {}, strong("On this one: "), "when you come back, press ", strong("Reconnect"), " at the top of the left column.", app ? " Installed as an app, dewcode opens straight into the folder." : ""),
        el("li", {}, strong("Deleting: "), "what you delete here goes from the folder too. Recently deleted keeps a copy for 30 days.")),
    ],
    actions: [app ? { label: "Install dewcode", icon: "install", run: () => { shut(); startInstall(document.querySelector(".library-install") || document.body); } } : null, { label: "Done", class: "primary", run: shut }],
  });
}

function failed(chosen, err) {
  show({
    title: `The ${chosen.name} folder couldn't be used`,
    body: [
      el("p", {}, `Your work is safe: it is still saved ${here()}, as before.`),
      el("p", {}, "Try a different folder. If none works, this computer may not let web pages save to folders; at a school, whoever looks after the computers can say."),
      el("p", { class: "keep-note" }, `The browser said: ${err.message}`),
    ],
    actions: [{ label: "Close", run: shut }, { label: "Choose another", class: "primary", run: () => choose() }],
  });
}

// ------------------------------------------------------------------ your folder

export function openFolder({ said = "" } = {}) {
  const { kind, name, held } = state();
  if (kind === "none") { openGuide({ said }); return; }
  const how = {
    on: `My work is kept in this folder. Each change here is saved there, and a change to a file there shows here.`,
    ask: `The browser needs a press from you before dewcode can use the folder again. Until then your work is saved ${here()}, and it goes to the folder once you reconnect.`,
    missing: `The folder isn't where it was: it may have been moved, renamed or deleted. Your work is still saved ${here()}. If the folder is somewhere else now, choose it again.`,
    trouble: `The folder can't be written just now, so your work is saved ${here()}. dewcode keeps trying.`,
  }[kind];
  show({
    title: `Your ${name} folder`,
    body: [
      el("p", {}, how),
      kind === "on" && held.length ? el("p", {}, heldWords(held, name)) : null,
      kind === "trouble" && state().error ? el("p", { class: "keep-note" }, `The browser said: ${state().error}`) : null,
      el("ul", {},
        el("li", {}, strong("On another computer: "), "open dewcode there, press ", strong("Keep in a folder…"), ", and choose this same folder."),
        el("li", {}, strong("What is shown: "), `${KINDS_SHOWN}. Anything else stays in the folder but isn't shown.`),
        el("li", {}, strong("Finding it: "), `the browser tells dewcode the folder's name and not where it is. Search the computer for ${name}.`)),
      el("p", { class: "keep-said", role: "status" }, said),
    ],
    actions: [
      { label: "Stop using it", run: () => confirmLeave() },
      { label: "Choose another…", run: () => choose() },
      kind === "ask" ? { label: "Reconnect", class: "primary", run: async () => { if (await reconnect()) shut(); else openFolder({ said: "The browser didn't allow it. Press Reconnect to be asked again." }); } } : { label: "Close", class: "primary", run: shut },
    ],
  });
}

function confirmLeave() {
  const { name } = state();
  show({
    title: `Stop using your ${name} folder?`,
    body: [el("p", {}, `Nothing is deleted. The folder keeps its files, and My work stays as it is, saved ${here()}. After this, a change in one isn't made in the other.`)],
    actions: [{ label: "Keep using it", run: () => openFolder() }, { label: "Stop using it", class: "primary", run: async () => { await leave(); shut(); } }],
  });
}

// What couldn't be done in the folder because another program has a file open,
// and when it will be: closing the file is all the student need do.
function heldWords([{ what, was, to, dir }, ...more], folder) {
  const open = dir ? "a file in it seems to be open in another program" : "it seems to be open in another program";
  const [from, name] = [was, to || was].map((path) => path.slice(path.lastIndexOf("/") + 1));
  const words = {
    move: from === name
      ? `${name} hasn't moved in your ${folder} folder yet: ${open}. It will be moved once the file is closed.`
      : `${name} is still called ${from} in your ${folder} folder: ${open}. It will be renamed once the file is closed.`,
    delete: `${name} is still in your ${folder} folder: ${open}. It will be deleted once the file is closed.`,
    save: `${name} isn't up to date in your ${folder} folder: ${open}. It will be saved there once the file is closed.`,
  }[what];
  return `${words}${more.length ? ` So too for ${more.length} more.` : ""}`;
}

// ------------------------------------------------------------------ in the column

// Under the heading: which folder My work is in, or what to press when it is
// out of reach.
export function folderLine() {
  const line = el("div", { class: "work-folder", role: "status", hidden: "" });
  let shown = "";
  line.update = () => {
    const { kind, name, held } = state();
    // Each try tells of itself; the line is drawn again, and read out by a
    // screen reader, only when it says something else.
    const words = kind === "on" && held.length ? heldWords(held, name) : "";
    if (shown === (shown = [kind, name, words, here()].join("|"))) return;
    line.hidden = kind === "none";
    line.dataset.kind = kind;
    if (kind === "none") { line.replaceChildren(); return; }
    if (kind === "on") line.replaceChildren(el("button", { type: "button", class: "quiet work-folder-name", "data-tip": "About this folder", onclick: () => openFolder() }, icon("folder"), el("span", {}, `In your ${name} folder`)), ...(words ? [el("p", {}, words)] : []));
    else if (kind === "ask") line.replaceChildren(
      el("button", { type: "button", class: "primary", onclick: () => reconnect() }, icon("folder"), `Reconnect your ${name} folder`),
      el("p", {}, `Until then your work is saved ${here()}.`));
    else line.replaceChildren(
      el("p", {}, kind === "missing" ? `Your ${name} folder isn't where it was. ` : `Your ${name} folder can't be written just now. `, `Your work is saved ${here()}. `,
        el("button", { type: "button", class: "link-button", onclick: () => openFolder() }, "What to do")));
  };
  return line;
}

// Under the tree: how many of the folder's files aren't shown, and which.
export function leftLine() {
  const line = el("button", { type: "button", class: "quiet left-line", hidden: "", "data-tip": "Which files, and why", onclick: () => openLeft() });
  line.update = () => {
    const { left } = state();
    line.hidden = !left.length;
    line.textContent = `${count(left.length, "file")} not shown`;
  };
  return line;
}

function openLeft() {
  const { left, name } = state();
  const row = ({ path }) => el("li", {}, el("code", {}, path));
  const list = (items) => el("ul", { class: "ask-list left-list" }, ...items.slice(0, 40).map(row), items.length > 40 ? el("li", {}, `and ${items.length - 40} more`) : null);
  const kinds = left.filter((l) => l.why === "type");
  const big = left.filter((l) => l.why === "size");
  show({
    title: `${count(left.length, "file")} not shown`,
    body: [
      kinds.length ? el("p", {}, `dewcode shows ${KINDS_SHOWN}. ${kinds.length === 1 ? "This file is another kind" : "These files are other kinds"}:`) : null,
      kinds.length ? list(kinds) : null,
      big.length ? el("p", {}, `${big.length === 1 ? "This file is" : "These files are"} over 50 MB, too big for dewcode to open:`) : null,
      big.length ? list(big) : null,
      el("p", {}, `${left.length === 1 ? "It is" : "They are"} still in your ${name} folder, and dewcode doesn't change ${left.length === 1 ? "it" : "them"}.`),
    ],
    actions: [{ label: "Close", class: "primary", run: shut }],
  });
}
