// The edge that makes a column wider or narrower: My work's on the left, the
// panel's on the right. Drag it, or focus it and use the arrow keys; a
// double-click goes back to the width the stylesheet gives, which grows with
// the text. The width chosen is kept with the settings (app/settings.js).

import { applySettings, loadSettings, updateSettings } from "./settings.js";
import { el } from "./ui.js";

// box      the column; its id names the edge's class
// side     which side of it the edge is on, "left" or "right"
// setting  the setting that keeps its width, in px
// least    its narrowest, in px; most: its widest, as a share of the window
export function draggableEdge(box, { side, setting, least, most, label, tip }) {
  const edge = el("div", { class: `${box.id}-handle column-edge`, role: "separator", tabindex: "0", hidden: "",
    "aria-orientation": "vertical", "aria-controls": box.id, "aria-label": label, "data-tip": tip });
  const wider = side === "right" ? 1 : -1;   // what moving the edge right does
  const widest = () => Math.max(least, Math.round(window.innerWidth * most));
  const width = () => Math.round(box.getBoundingClientRect().width);
  const within = (px) => Math.min(widest(), Math.max(least, Math.round(px)));

  // What a screen reader says of it: where it stands, and how far it goes.
  function tell(now) {
    for (const [name, value] of [["now", now], ["min", least], ["max", widest()]]) edge.setAttribute(`aria-value${name}`, String(value));
  }
  function set(px) {
    updateSettings({ [setting]: px });
    tell(width());
  }

  edge.addEventListener("focus", () => tell(width()));
  edge.addEventListener("dblclick", () => set(null));
  edge.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 64 : 16;
    if (e.key === "ArrowRight") set(within(width() + step * wider));
    else if (e.key === "ArrowLeft") set(within(width() - step * wider));
    else if (e.key === "Home") set(least);
    else if (e.key === "End") set(widest());
    else return;
    e.preventDefault();
  });
  edge.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    edge.setPointerCapture(e.pointerId);
    edge.classList.add("dragging");
    const start = width();
    // Shown as it is dragged; kept once it is let go.
    const move = (ev) => applySettings({ ...loadSettings(), [setting]: within(start + (ev.clientX - e.clientX) * wider) });
    edge.addEventListener("pointermove", move);
    edge.addEventListener("lostpointercapture", () => {
      edge.removeEventListener("pointermove", move);
      edge.classList.remove("dragging");
      if (width() !== start) set(width());
    }, { once: true });
  });

  tell(loadSettings()[setting] ?? least);   // the box may not be on the page yet
  return edge;
}
