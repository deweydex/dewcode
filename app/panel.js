// The panel on the right of a notebook's page and a file's.

import { loadSettings, updateSettings } from "./settings.js";
import { el, icon } from "./ui.js";

// The sidebar's tabs, its Close button and the panel under them, on a
// notebook's page and a file's. show(id): another tab was chosen. fill(panel)
// puts in what the tab on show holds.
export function drawSidebar(sidebar, { tabs, active, show, close, fill }) {
  // Drawn again when a setting is chosen in it: the keyboard stays on its control.
  const controls = () => [...sidebar.querySelectorAll("button, input, select, summary, a")];
  const at = controls().indexOf(document.activeElement);
  const choose = (id) => { show(id); focusTab(sidebar); };
  const list = el("div", { role: "tablist", "aria-label": "Sidebar" }, ...tabs.map(([id, label], i) =>
    el("button", { type: "button", role: "tab", id: `tab-${id}`, "aria-selected": String(id === active), "aria-controls": "sidebar-panel", tabindex: id === active ? "0" : "-1",
      onclick: () => choose(id),
      onkeydown: (e) => {
        const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (by) { e.preventDefault(); choose(tabs[(i + by + tabs.length) % tabs.length][0]); }
      } }, label)));
  // Closing goes back to the button in the bar that opened it.
  const closer = el("button", { type: "button", class: "quiet close", "aria-label": "Close the sidebar", onclick: () => {
    const from = document.querySelector(".masthead [aria-controls=sidebar][aria-expanded=true]");
    close();
    from?.focus();
  } }, icon("close"));
  const panel = el("div", { role: "tabpanel", id: "sidebar-panel", "aria-labelledby": `tab-${active}` });
  sidebar.replaceChildren(el("div", { class: "sidebar-head" }, list, closer), panel);
  fill(panel);
  if (at >= 0) controls()[at]?.focus({ preventScroll: true });
}

// The panel comes after every cell in the Tab order, so opening it takes the keyboard there.
export const focusTab = (sidebar) => sidebar.querySelector("[role=tab][aria-selected=true]").focus();

// The edge between the notebook and the sidebar. Drag it, or focus it and use
// the arrow keys; double-click puts the width back. The width is remembered.
const SIDEBAR_MIN = 256;
const sidebarMax = () => Math.max(SIDEBAR_MIN, Math.round(window.innerWidth * 0.6));

export function sidebarHandle(sidebar) {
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
