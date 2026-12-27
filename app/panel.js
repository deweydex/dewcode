// The panel on the right of a notebook's page and a file's: what the page has
// of its own (the canvas, app/canvaspane.js, and Python, app/pythonpane.js),
// then the Reference and Settings; the edge it is made wider by; and the
// buttons in the bar that open it.
//
//   const panel = sidePanel({ own: { python: { root, sign } }, language, insert });
//   workbench.append(area, panel.handle, panel.aside);
//   panel.open("python");
//
// own        the parts of the page's own, by their names in app/actions.js: what
//            each shows, and the sign on its button. stays: it is never taken
//            out of the panel, only hidden, for one with a web page in it,
//            which would start again
// language   () => the Reference's language, until the reader chooses one
// insert     () => what takes an example from the Reference (app/reference.js),
//            or null where the page has no place for one
// cells      as Settings has it (app/settingspanel.js)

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
  }, sign || icon({ canvas: "canvas", reference: "book", settings: "settings" }[id]), el("span", { class: "bar-word" }, wordOf(id)));
}

export function sidePanel({ own = {}, language, insert, cells }) {
  // What draws each part in the box it is given, in the order of their buttons.
  const parts = {
    ...Object.fromEntries(Object.entries(own).map(([id, { root }]) => [id, (box) => box.append(root)])),
    reference: drawReference,
    settings: (box) => box.append(settingsPanel({ cells })),
  };
  const stays = new Map();   // id -> the box of a part that stays, once it has been shown
  let active = Object.keys(parts)[0];
  let resting = false;   // the page waits, hidden, behind another with a panel of its own
  let held = null;       // what to do if it is shut while it is needed (hold)
  const putAway = new Set();   // the parts the reader has shut, or left to watch Python's

  const aside = el("aside", { class: "panel", id: "panel", hidden: "", tabindex: "-1" });
  const handle = draggableEdge(aside, { side: "left", setting: () => (active === "canvas" ? "canvasWidth" : "panelWidth"), least: 256, most: 0.6, label: "Panel width", tip: "Drag to change the panel's width" });
  const shows = (id) => !aside.hidden && active === id;

  // A button for each part. The one whose part is open stays pressed;
  // pressing it again shuts the panel.
  const buttons = Object.fromEntries(Object.keys(parts).map((id) => [id, panelButton(id, () => press(id), own[id]?.sign)]));

  function setOpen(on) {
    if (!on) putAway.add(active);
    aside.hidden = !on;
    for (const edge of [aside, handle]) edge.dataset.part = active;
    handle.hidden = !on;
    showPressed();
    draw();
    if (!resting) panel.onTurn();
    if (!on) held?.();
  }
  function open(id) {
    // Something is looked up in the Reference and Settings, and then left. The
    // names and the shell are watched while code runs.
    if (!aside.hidden && active !== id && id === "python") putAway.add(active);
    putAway.delete(id);
    active = id;
    setOpen(true);
  }
  // Opened by what the student's code does, as Python's turtle opens a window.
  // The keyboard stays where it is; and a part they have put away stays away,
  // as it does on a narrow window, where the panel would cover the code.
  // asked: they have said that this is where to show it.
  function offer(id, asked = false) {
    if (!resting && !shows(id) && (asked || !putAway.has(id)) && !covers()) open(id);
  }
  // There is nothing in it any more. It may open by itself again.
  function close(id) {
    if (!shows(id)) return;
    setOpen(false);
    putAway.delete(id);
  }
  const covers = () => matchMedia("(max-width: 60rem)").matches;
  // The code is to be seen.
  function uncover() {
    if (!aside.hidden && covers()) setOpen(false);
  }
  // One of its parts is needed for a while, until what this gives is called:
  // then the panel is as it was, unless the reader has turned to another part.
  // shut: what to do if they shut the panel before that.
  function hold(id, shut) {
    const was = aside.hidden ? null : active;
    open(id);
    held = () => { held = null; shut(); };
    return () => {
      held = null;
      if (!shows(id) || was === id) return;
      if (was) open(was); else setOpen(false);
    };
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
    const kept = stays.get(active);
    const box = kept || el("div", { class: "panel-part" });
    aside.setAttribute("aria-label", wordOf(active));
    for (const one of [...aside.children]) if (![...stays.values()].includes(one)) one.remove();
    for (const one of stays.values()) one.hidden = one !== box;
    if (!kept) {
      aside.append(box);
      parts[active](box);
      if (own[active]?.stays) stays.set(active, box);
    }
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

  const panel = {
    aside, handle, buttons, open, offer, close, uncover, hold, covers, shows,
    onTurn() {},   // the bar's: the panel was opened or shut, or shows another part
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
      const setting = [...aside.querySelectorAll(".setting")].find((one) => one.dataset.name === label);
      const target = setting?.querySelector("input, select, button:not(.put-back)");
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
      for (const box of [...aside.children]) if (![...stays.values()].includes(box)) box.remove();
      aside.id = "";
    },
    wake() {
      resting = false;
      aside.id = "panel";
      showPressed();
      draw();
    },
  };
  return panel;
}
