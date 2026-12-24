// Dragging a cell by its grip. The seam where it would land shows a line;
// near the top or bottom of the window the page scrolls; Escape cancels.

const EDGE = 72;   // how near the window's edge the page starts to scroll

// e: the press on the grip. cells: every cell's element, in order, and seams
// the gaps before, between and after them. dropped(to): the cell at from is to
// be at place `to` (counted from 0) once it is taken out of its own.
export function dragCell(e, { cells, seams, from, dropped }) {
  if (e.button !== 0 || cells.length < 2) return;
  e.preventDefault();
  const grip = e.currentTarget;
  grip.setPointerCapture(e.pointerId);
  let target = from;   // the seam it would go to
  let y = e.clientY;
  let frame = 0;
  const stays = () => target === from || target === from + 1;
  cells[from].classList.add("dragging");
  document.body.classList.add("dragging-cell");

  function place() {
    const below = cells.findIndex((cell) => { const r = cell.getBoundingClientRect(); return y < r.top + r.height / 2; });
    target = below < 0 ? cells.length : below;
    seams.forEach((s, i) => s.classList.toggle("drop", !stays() && i === target));
  }
  function scroll() {
    const by = y < EDGE ? (y - EDGE) / 3 : y > innerHeight - EDGE ? (y - innerHeight + EDGE) / 3 : 0;
    if (by) { window.scrollBy(0, by); place(); }
    frame = requestAnimationFrame(scroll);
  }
  const move = (ev) => { y = ev.clientY; place(); };
  const key = (ev) => { if (ev.key === "Escape") end(ev); };
  function end(ev) {
    cancelAnimationFrame(frame);
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("pointerup", end);
    grip.removeEventListener("pointercancel", end);
    document.removeEventListener("keydown", key);
    cells[from].classList.remove("dragging");
    document.body.classList.remove("dragging-cell");
    seams.forEach((s) => s.classList.remove("drop"));
    if (ev.type === "pointerup" && !stays()) dropped(target > from ? target - 1 : target);
  }
  grip.addEventListener("pointermove", move);
  grip.addEventListener("pointerup", end);
  grip.addEventListener("pointercancel", end);
  document.addEventListener("keydown", key);
  place();
  frame = requestAnimationFrame(scroll);
}
