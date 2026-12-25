// The panel on the right of a notebook's page and a file's: what the page has
// of its own (Python, app/pythonpane.js), then the Reference and Settings; the
// edge it is made wider by; and the buttons in the bar that open it.
//
//   const panel = sidePanel({ own: { python: { root, sign } }, language, insert });
//   workbench.append(area, panel.handle, panel.aside);
//   panel.open("python");
//
// own        the parts of the page's own, by their names in app/actions.js: what
//            each shows, and the sign on its button
// language   () => the Reference's language, until the reader chooses one
// insert     () => what takes an example from the Reference (app/reference.js),
//            or null where the page has no place for one

import { wordOf } from "./actions.js";
import { draggableEdge } from "./edge.js";
import { referenceView } from "./reference.js";
import { settingsPanel } from "./settingspanel.js";
import { el, icon } from "./ui.js";

// The button in the bar for a part of the panel, named for what it shows.
// sign: what is before its word, if not an icon.
export function panelButton(id, onclick, sign = null) {
  return el("button", {
    type: "button", class: "quiet panel-button", "aria-expanded": "false", "aria-controls": "panel",
    "data-panel": id, "data-word-tip": "", onclick,
  }, sign || icon({ reference: "book", settings: "settings" }[id]), el("span", { class: "bar-word" }, wordOf(id)));
}

export function sidePanel({ own = {}, language, insert }) {
  // What draws each part in the box it is given, in the order of their buttons.
  const parts = {
    ...Object.fromEntries(Object.entries(own).map(([id, { root }]) => [id, (box) => box.append(root)])),
    reference: drawReference,
    settings: (box) => box.append(settingsPanel(draw)),
  };
  let active = Object.keys(parts)[0];
  let resting = false;   // the page waits, hidden, behind another with a panel of its own

  const aside = el("aside", { class: "panel", id: "panel", hidden: "", tabindex: "-1" });
  const handle = draggableEdge(aside, { side: "left", setting: "panelWidth", least: 256, most: 0.6, label: "Panel width", tip: "Drag to change the panel's width" });
  const shows = (id) => !aside.hidden && active === id;

  // A button for each part. The one whose part is open stays pressed;
  // pressing it again shuts the panel.
  const buttons = Object.fromEntries(Object.keys(parts).map((id) => [id, panelButton(id, () => press(id), own[id]?.sign)]));

  function setOpen(on) {
    aside.hidden = !on;
    handle.hidden = !on;
    showPressed();
    draw();
  }
  function open(id) {
    active = id;
    setOpen(true);
  }
  // Opened by its button: the panel comes after every cell in the Tab order,
  // so the keyboard is taken there.
  function press(id) {
    if (shows(id)) { setOpen(false); return; }
    open(id);
    aside.focus({ preventScroll: true });
  }
  function showPressed() {
    for (const [id, button] of Object.entries(buttons)) button.setAttribute("aria-expanded", String(shows(id)));
  }

  function draw() {
    if (aside.hidden || resting) return;
    // Drawn again when a setting is chosen in it: the keyboard stays on its control.
    const controls = () => [...aside.querySelectorAll("button, input, select, summary, a")];
    const at = controls().indexOf(document.activeElement);
    const box = el("div", { class: "panel-part" });
    aside.setAttribute("aria-label", wordOf(active));
    aside.replaceChildren(box);
    parts[active](box);
    if (at >= 0) controls()[at]?.focus({ preventScroll: true });
  }

  // Escape shuts the panel and goes back to the button that opened it. In
  // code (the shell) Escape is the editor's own.
  aside.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || e.target.closest(".cm-editor")) return;
    e.stopPropagation();
    setOpen(false);
    buttons[active].focus();
  });

  // The Reference is built once and kept, so its search and scroll survive
  // another part being shown.
  let reference = null;
  let chosen = false;   // the reader has chosen its language
  function drawReference(box) {
    if (!reference) reference = referenceView({ language: language(), onLanguage: () => { chosen = true; }, insert: insert() });
    else if (!chosen) reference.setLanguage(language());
    box.classList.add("reference-panel");
    box.append(reference);
  }

  return {
    aside, handle, buttons, open,
    // The page no longer has this part.
    drop(id) {
      if (shows(id)) setOpen(false);
      if (active === id) active = "reference";
      buttons[id]?.remove();
      delete buttons[id];
      delete parts[id];
    },
    // The page takes other examples now, so the Reference is built again.
    newReference() { reference = null; draw(); },
    // For Find. A setting: its control has the keyboard. A topic of the
    // Reference: the panel opens at it, in its language.
    openSetting(label) {
      open("settings");
      const control = [...aside.querySelectorAll(".setting [aria-label]")].find((c) => c.getAttribute("aria-label") === label);
      const target = control?.matches("input, select, button") ? control : control?.querySelector("button, input, select");
      target?.scrollIntoView({ block: "nearest" });
      target?.focus();
    },
    openReference(lang, entry, section) {
      chosen = true;
      open("reference");
      return reference.showEntry(lang, entry, section);
    },
    // Out of the way of the panel of the page in front, and back as it was.
    rest() {
      resting = true;
      aside.replaceChildren();
      aside.id = "";
    },
    wake() {
      resting = false;
      aside.id = "panel";
      showPressed();
      draw();
    },
  };
}
