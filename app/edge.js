// The edge that makes a part of the page larger or smaller: My work's on the
// left, the panel's on the right, the shell's inside the panel. Drag it, or focus it and use the arrow keys; a
// double-click goes back to the size the stylesheet gives, which grows with
// the text. The size chosen is kept with the settings (app/settings.js).

import { applySettings, loadSettings, updateSettings } from "./settings.js";
import { el } from "./ui.js";

// box      the part; its id names the edge's class
// side     which side of it the edge is on: "left" or "right" for its width,
//          "top" for its height
// setting  the setting that keeps its size, in px, or () => that setting, for
//          a part whose size depends on what it shows
// least    its smallest, in px; most: its largest, as a share of the window
export function draggableEdge(box, { side, setting, least, most, label, tip }) {
  const upright = side !== "top";
  const named = typeof setting === "function" ? setting : () => setting;
  const edge = el("div", { class: `${box.id}-handle ${upright ? "column-edge" : "row-edge"}`, role: "separator", tabindex: "0", hidden: "",
    "aria-orientation": upright ? "vertical" : "horizontal", "aria-controls": box.id, "aria-label": label, "data-tip": tip });
  const [less, more] = upright ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
  const grows = side === "right" ? 1 : -1;   // what moving the edge right, or down, does
  const along = (e) => (upright ? e.clientX : e.clientY);
  const largest = () => Math.max(least, Math.round((upright ? innerWidth : innerHeight) * most));
  const size = () => Math.round(box.getBoundingClientRect()[upright ? "width" : "height"]);
  const within = (px) => Math.min(largest(), Math.max(least, Math.round(px)));

  // What a screen reader says of it: where it stands, and how far it goes.
  function tell(now) {
    for (const [name, value] of [["now", now], ["min", least], ["max", largest()]]) edge.setAttribute(`aria-value${name}`, String(value));
  }
  function set(px) {
    updateSettings({ [named()]: px });
    tell(size());
  }

  edge.addEventListener("focus", () => tell(size()));
  edge.addEventListener("dblclick", () => set(null));
  edge.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 64 : 16;
    if (e.key === more) set(within(size() + step * grows));
    else if (e.key === less) set(within(size() - step * grows));
    else if (e.key === "Home") set(least);
    else if (e.key === "End") set(largest());
    else return;
    e.preventDefault();
  });
  edge.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    edge.setPointerCapture(e.pointerId);
    edge.classList.add("dragging");
    const start = size();
    // Shown as it is dragged; kept once it is let go.
    const move = (ev) => applySettings({ ...loadSettings(), [named()]: within(start + (along(ev) - along(e)) * grows) });
    edge.addEventListener("pointermove", move);
    edge.addEventListener("lostpointercapture", () => {
      edge.removeEventListener("pointermove", move);
      edge.classList.remove("dragging");
      if (size() !== start) set(size());
    }, { once: true });
  });

  tell(loadSettings()[named()] ?? least);   // the box may not be on the page yet
  return edge;
}
