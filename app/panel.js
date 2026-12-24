// The panel on the right of a notebook's page and a file's: what the page has
// of its own (a notebook's Variables), then the Reference and Settings; the
// edge it is made wider by; and the buttons in the bar that open it.
//
//   const panel = sidePanel({ own: { variables: (box) => … }, language, insert, library });
//   workbench.append(area, panel.handle, panel.aside);
//   panel.open("variables");
//
// own        what draws each part of the page's own, by its name in app/actions.js
// language   () => the Reference's language, until the reader chooses one
// insert     () => what takes an example from the Reference (app/reference.js),
//            or null where the page has no place for one

import { wordOf } from "./actions.js";
import { referenceView } from "./reference.js";
import { loadSettings, updateSettings } from "./settings.js";
import { settingsPanel } from "./settingspanel.js";
import { el, icon } from "./ui.js";

const ICONS = { variables: "variables", reference: "book" };

export function sidePanel({ own = {}, language, insert, library }) {
  const parts = { ...own, reference: drawReference, settings: (box) => box.append(settingsPanel(draw)) };
  const ids = Object.keys(parts);
  let active = ids[0];
  let resting = false;   // the page waits, hidden, behind another with a panel of its own

  const aside = el("aside", { class: "sidebar", id: "sidebar", hidden: "", "aria-label": "Sidebar" });
  const handle = sidebarHandle(aside);
  const shows = (id) => !aside.hidden && active === id;

  // A button for each part, named for what it shows. The one whose part is
  // open stays pressed; pressing it again shuts the panel. The button for
  // Settings is the column's (app/library.js), as it is there on every page.
  const buttons = {};
  for (const id of ids.filter((id) => id !== "settings")) {
    buttons[id] = el("button", {
      type: "button", class: "quiet panel-button", "aria-expanded": "false", "aria-controls": "sidebar",
      "data-panel": id, "data-word-tip": "", onclick: () => { if (shows(id)) setOpen(false); else openHere(id); },
    }, icon(ICONS[id]), el("span", { class: "bar-word" }, wordOf(id)));
  }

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
  // Opened by hand: the panel comes after every cell in the Tab order, so
  // the keyboard is taken there.
  function openHere(id) {
    open(id);
    aside.querySelector("[role=tab][aria-selected=true]").focus();
  }
  function showPressed() {
    for (const [id, button] of Object.entries(buttons)) button.setAttribute("aria-expanded", String(shows(id)));
    library.settingsShown(shows("settings"));
  }

  function draw() {
    if (aside.hidden || resting) return;
    // Drawn again when a setting is chosen in it: the keyboard stays on its control.
    const controls = () => [...aside.querySelectorAll("button, input, select, summary, a")];
    const at = controls().indexOf(document.activeElement);
    const tabs = el("div", { role: "tablist", "aria-label": "Sidebar" }, ...ids.map((id, i) =>
      el("button", { type: "button", role: "tab", id: `tab-${id}`, "aria-selected": String(id === active), "aria-controls": "sidebar-panel", tabindex: id === active ? "0" : "-1",
        onclick: () => openHere(id),
        onkeydown: (e) => {
          const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (by) { e.preventDefault(); openHere(ids[(i + by + ids.length) % ids.length]); }
        } }, wordOf(id))));
    // Closing goes back to the button in the bar that opened it.
    const closer = el("button", { type: "button", class: "quiet close", "aria-label": "Close the sidebar", onclick: () => {
      const from = document.querySelector(".masthead [aria-controls=sidebar][aria-expanded=true]");
      setOpen(false);
      from?.focus();
    } }, icon("close"));
    const box = el("div", { role: "tabpanel", id: "sidebar-panel", "aria-labelledby": `tab-${active}` });
    aside.replaceChildren(el("div", { class: "sidebar-head" }, tabs, closer), box);
    parts[active](box);
    if (at >= 0) controls()[at]?.focus({ preventScroll: true });
  }

  // The Reference is built once and kept, so its search and scroll survive
  // switching tabs.
  let reference = null;
  let chosen = false;   // the reader has chosen its language
  function drawReference(box) {
    if (!reference) reference = referenceView({ language: language(), onLanguage: () => { chosen = true; }, insert: insert() });
    else if (!chosen) reference.setLanguage(language());
    box.classList.add("reference-panel");
    box.append(reference);
  }

  return {
    aside, handle, buttons, open, openHere,
    // What a part shows has changed: it is drawn again if it is on show.
    changed(id) { if (active === id) draw(); },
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
      aside.id = "sidebar";
      showPressed();
      draw();
    },
  };
}

// The edge between the notebook and the sidebar. Drag it, or focus it and use
// the arrow keys; double-click puts the width back. The width is remembered.
const SIDEBAR_MIN = 256;
const sidebarMax = () => Math.max(SIDEBAR_MIN, Math.round(window.innerWidth * 0.6));

function sidebarHandle(sidebar) {
  const handle = el("div", { class: "sidebar-handle", role: "separator", tabindex: "0", hidden: "",
    "aria-orientation": "vertical", "aria-controls": "sidebar", "aria-label": "Sidebar width",
    "data-tip": "Drag to change the sidebar's width" });
  const current = () => Math.round(sidebar.getBoundingClientRect().width) || loadSettings().sidebarWidth || 320;
  const tell = (width) => {
    handle.setAttribute("aria-valuenow", String(width));
    handle.setAttribute("aria-valuemin", String(SIDEBAR_MIN));
    handle.setAttribute("aria-valuemax", String(sidebarMax()));
  };
  tell(current());
  handle.addEventListener("focus", () => tell(current()));
  const setWidth = (px, keep = true) => {
    const width = Math.min(sidebarMax(), Math.max(SIDEBAR_MIN, Math.round(px)));
    document.documentElement.style.setProperty("--sidebar-width", `${width}px`);
    tell(width);
    if (keep) updateSettings({ sidebarWidth: width });
  };
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startWidth = current();
    handle.classList.add("dragging");
    const move = (ev) => setWidth(startWidth + (startX - ev.clientX), false);
    const up = (ev) => {
      handle.releasePointerCapture(ev.pointerId);
      handle.classList.remove("dragging");
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      setWidth(current());
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  });
  handle.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 64 : 16;
    if (e.key === "ArrowLeft") setWidth(current() + step);
    else if (e.key === "ArrowRight") setWidth(current() - step);
    else if (e.key === "Home") setWidth(SIDEBAR_MIN);
    else if (e.key === "End") setWidth(sidebarMax());
    else return;
    e.preventDefault();
  });
  // A double-click lets the dragged width go, back to the default in text units.
  handle.addEventListener("dblclick", () => {
    updateSettings({ sidebarWidth: null });
    tell(current());
  });
  return handle;
}
