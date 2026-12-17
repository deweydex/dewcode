// The home page: what dewcode is in one sentence, the student's notebooks,
// and the examples to start from.

import { listNotebooks, deleteNotebook, getNotebook, saveNotebook, newId } from "./store.js";
import { forgetTab } from "./tabs.js";
import { toIpynb } from "./formats.js";
import { el, icon, menu, download, slug, when, toast } from "./ui.js";
import { installOffer, install, onOfflineChange } from "./offline.js";

export async function renderHome({ main, masthead, openFile, starters }) {
  masthead.replaceChildren();
  document.title = "dewcode: Write, run and explore code";

  const fileInput = el("input", { type: "file", accept: ".ipynb,.py,application/x-ipynb+json,text/x-python", hidden: "" });
  fileInput.addEventListener("change", () => { if (fileInput.files[0]) openFile(fileInput.files[0]); });

  const hero = el("section", { class: "home-hero" },
    el("h1", {}, "dewcode", drop()),
    el("p", { class: "lede" }, "A place to write, run and explore code."),
    el("p", {}, "Bring code, notes and results together in one document. Made for teaching, learning and exploration, with Python, SQL, JavaScript and HTML/CSS."),
    el("p", { class: "hint" }, "Free to use. Nothing to install, no accounts and no built-in AI. Your work stays in your browser."),
    el("div", { class: "actions" },
      el("a", { class: "button primary", href: "#/new" }, icon("new"), "New notebook"),
      el("button", { type: "button", onclick: () => fileInput.click() }, icon("open"), "Open a file"),
      el("a", { class: "button", href: "#/help" }, "How it works"),
      installButton(),
      fileInput));

  const mine = el("section", { class: "home-section", "aria-labelledby": "mine-title" }, el("h2", { id: "mine-title" }, "Your notebooks"));
  const list = await listNotebooks().catch(() => null);
  if (list === null) {
    mine.append(el("p", { class: "empty-list" }, "This browser won't let dewcode keep notebooks (a private window can do this). You can still work, then download a copy."));
  } else if (!list.length) {
    mine.append(el("p", { class: "empty-list" }, "Your notebooks will appear here and save automatically as you work. They are stored in this browser, so you can also download a copy to keep or submit."));
  } else {
    const ul = el("ul", { class: "ruled" });
    for (const item of list) {
      const more = el("button", { type: "button", class: "quiet menu-button", "aria-label": `More for ${item.name}` }, icon("more"));
      more.addEventListener("click", () => menu(more, [
        ["Make a copy", async () => {
          const nb = await getNotebook(item.id);
          nb.id = newId(); nb.name = `${nb.name} (copy)`; nb.created = Date.now();
          await saveNotebook(nb);
          renderHome({ main, masthead, openFile, starters });
        }],
        ["Download .ipynb", async () => {
          const nb = await getNotebook(item.id);
          download(new Blob([JSON.stringify(toIpynb(nb), null, 1)]), `${slug(nb.name) || "notebook"}.ipynb`);
        }],
        null,
        ["Delete", async () => {
          if (!confirm(`Delete "${item.name}"? This can't be undone. Download a copy first if you might want it.`)) return;
          await deleteNotebook(item.id);
          forgetTab(`#/n/${item.id}`);
          toast(`Deleted "${item.name}".`);
          renderHome({ main, masthead, openFile, starters });
        }, false, "danger"],
      ]));
      ul.append(el("li", {},
        el("a", { class: "title", href: `#/n/${item.id}` }, item.name),
        el("span", { class: "when" }, `${item.count} cell${item.count === 1 ? "" : "s"}, ${when(item.updated)}`),
        more));
    }
    mine.append(ul);
  }

  const examples = el("section", { class: "home-section", "aria-labelledby": "examples-title" },
    el("h2", { id: "examples-title" }, "Start from an example"),
    el("p", { class: "hint" }, "Each example opens as your own copy, ready to explore and change."));
  const ul = el("ul", { class: "ruled" });
  for (const s of starters) {
    ul.append(el("li", {}, el("a", { class: "title", href: `#/start/${s.file}` }, s.title), el("span", { class: "desc" }, s.description)));
  }
  examples.append(ul);

  const teaching = el("section", { class: "home-section", "aria-labelledby": "teaching-title" },
    el("h2", { id: "teaching-title" }, "Teaching and learning with dewcode"),
    el("p", {}, "Notebooks bring questions, explanations, starter code and experiments together. A teacher can share a notebook through Moodle or Teams, and students can download their work as a notebook, Python file or PDF."),
    el("p", {}, "Fonts, text sizes, spacing, contrast and colours can be adjusted to suit individual preferences."),
    el("p", {}, "Once the page and the necessary tools and libraries have loaded, you can continue working without an internet connection. Loading new libraries or accessing online resources may still need a connection."),
    el("p", {}, el("a", { href: "#/about" }, "More about dewcode")));

  main.replaceChildren(el("div", { class: "page" }, hero, mine, examples, teaching));
}

// Shown only when the browser offers to install dewcode (Chrome and Edge do;
// About explains the others).
function installButton() {
  const button = el("button", { type: "button", class: "install-button", hidden: "", onclick: () => install() }, icon("download"), "Install dewcode");
  // The button is made before the page is put up, so it stops listening only
  // once it has been on the page and left it.
  let placed = false;
  const show = () => {
    if (button.isConnected) placed = true;
    else if (placed) { off(); return; }
    button.hidden = !installOffer();
  };
  const off = onOfflineChange(show);
  show();
  return button;
}

// The dewcode drop (dewnote's drop, so the two belong together), with the
// curly braces of code cut out of it. Drawn in the
// accent colour; the braces are the page showing through.
export function drop() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "140 70 232 358");
  svg.setAttribute("class", "drop-mark braces");
  svg.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS(ns, "path");
  shape.setAttribute("d", "M256 76c-67 68-111 132-111 210 0 75 50 136 111 136s111-61 111-136c0-78-44-142-111-210Z");
  shape.setAttribute("fill", "currentColor");
  const braces = document.createElementNS(ns, "path");
  braces.setAttribute("d", "M225.2 227.8c-19.8 0 -27.5 8.8 -27.5 27.5v13.2c0 15.4 -7.7 27.5 -24.2 27.5 16.5 0 24.2 12.1 24.2 27.5v13.2c0 18.7 7.7 27.5 27.5 27.5M286.8 227.8c19.8 0 27.5 8.8 27.5 27.5v13.2c0 15.4 7.7 27.5 24.2 27.5 -16.5 0 -24.2 12.1 -24.2 27.5v13.2c0 18.7 -7.7 27.5 -27.5 27.5");
  braces.setAttribute("fill", "none");
  braces.setAttribute("stroke-width", "24");
  braces.setAttribute("stroke-linecap", "round");
  braces.setAttribute("stroke-linejoin", "round");
  braces.style.stroke = "var(--paper)";
  svg.append(shape, braces);
  return svg;
}
