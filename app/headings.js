// A notebook's headings, for the column on the left: which there are, going to
// one that is chosen there, and marking the one being read as the page scrolls.
//
//   const headings = headingsOf({ cells, viewOf, column, chosen });
//   headings.look();          // something was written: they are read again in a moment
//   headings.list();          // their words, as they are now
//   headings.goTo(i);
//   headings.rest();          // another page is on show, and has the column
//   headings.wake();
//   headings.dispose();
//
// cells()       the notebook's cells as they now are
// viewOf(cell)  where a cell is drawn (cellview.js), or undefined
// chosen(cell)  the cell of the heading that was gone to

import { headingsIn } from "./markdown.js";

const LOOK_AFTER = 250;    // ms, so that typing isn't held up
const UNDER_BAR = 48;      // px under the bar: a heading above this line is being read

export function headingsOf({ cells, viewOf, column, chosen }) {
  let headings = [];       // { cell, n (which heading in the cell), level, text }, as the column has them
  let resting = false;
  let timer = null;
  let frame = 0;

  const read = () => cells().filter((c) => c.kind === "text").flatMap((cell) => headingsIn(cell.source).map((h, n) => ({ cell, n, ...h })));

  function tellColumn() {
    if (resting) return;
    headings = read();
    column.setHeadings(headings.map(({ level, text }) => ({ level, text })));
    mark();
  }
  function look() {
    clearTimeout(timer);
    timer = setTimeout(tellColumn, LOOK_AFTER);
  }

  // Where a heading is on the page: the heading itself in a text cell that
  // is showing its words, or else the top of its cell.
  function placeOf({ cell, n }) {
    const view = viewOf(cell);
    return (view?.isWritten() && view.prose.querySelectorAll("h1, h2, h3")[n]) || view?.root || null;
  }

  // Find can ask for a heading before the column has been told of it.
  function goTo(i) {
    headings = read();
    const heading = headings[i];
    const place = heading && placeOf(heading);
    if (!place) return;
    place.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    chosen(heading.cell);
    const view = viewOf(heading.cell);
    (view.isWritten() ? view.prose : view.editors[0])?.focus({ preventScroll: true });
    column.mark(i);
  }

  // The heading being read: the last one above a line a little under the bar.
  function mark() {
    if (resting) return;
    const line = document.querySelector(".bar").getBoundingClientRect().bottom + UNDER_BAR;
    column.mark(headings.findLastIndex((heading) => placeOf(heading)?.getBoundingClientRect().top <= line));
  }
  const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(mark); };
  window.addEventListener("scroll", onScroll, { passive: true });

  return {
    look, goTo,
    list: () => read().map(({ text }) => text),
    rest() { resting = true; },
    wake() { resting = false; tellColumn(); },
    dispose() {
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    },
  };
}
