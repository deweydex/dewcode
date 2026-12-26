// A page whose script never ends, stopped from outside.
//
// The browser runs every page dewcode draws (webframe.js, webcell.js) in one
// process, apart from dewcode's own. So while (true) in one of them stops them
// all, and a new page put in its place never starts: nothing in the page can
// end the loop, and taking that one page away doesn't either. Taking them all
// away does, since the browser then ends the process.
//
// Each page has a line to dewcode (linkUp in webpage.js), and
// is asked once a second whether it is there. One that is silent for SILENT
// asks is stuck. A page can't answer while alert() or prompt() waits for the
// student, so it says so first, and nothing is asked meanwhile.
//
//   watchPage(frame, { stopped, redraw });   // once the frame is in its document
//
// stopped(alone)  the page was taken away for good. alone: it was this page
//                 that was stuck; otherwise it is one of several, and which
//                 one can't be told.
// redraw()        another page was stuck, and this one can be drawn again

const SILENT = 5;

const pages = new Set();   // { frame, stopped, redraw, port, silent, asking, ready, order }
let timer = null;
let linked = 0;

export function watchPage(frame, { stopped, redraw }) {
  const page = { frame, stopped, redraw, port: null, silent: 0, asking: false, ready: false, order: 0 };
  pages.add(page);
  // Its document's window hears it: dewcode's, or that of a tab of its own.
  const { defaultView } = frame.ownerDocument;
  const hear = (e) => {
    if (!frame.contentWindow) { defaultView.removeEventListener("message", hear); return; }
    if (e.source !== frame.contentWindow || e.data?.dcweb !== 1 || e.data.kind !== "line" || !e.ports[0]) return;
    Object.assign(page, { port: e.ports[0], silent: 0, asking: false, ready: false, order: ++linked });
    page.port.onmessage = ({ data }) => said(page, data);
    page.port.addEventListener("close", () => { page.port = null; });   // its script went to another address
  };
  defaultView.addEventListener("message", hear);
  timer ??= setInterval(ask, 1000);
}

function said(page, word) {
  page.silent = 0;
  if (word === "asking") page.asking = true;
  if (word === "asked") page.asking = false;
  if (word === "ready") page.ready = true;
  // The process is well, so a page that was silent when it left is forgotten.
  for (const other of pages) if (!other.frame.contentWindow) pages.delete(other);
}

function ask() {
  // One that left while silent is kept: it may be what holds the others up.
  for (const page of pages) if (!page.frame.contentWindow && !page.silent) pages.delete(page);
  if (!pages.size) { clearInterval(timer); timer = null; return; }
  if ([...pages].some((page) => page.asking && page.frame.contentWindow)) { for (const page of pages) page.silent = 0; return; }
  for (const page of pages) {
    if (!page.port) continue;
    if (page.silent >= SILENT) { stopAll(); return; }
    page.silent++;
    page.port.postMessage("there?");
  }
}

// Which page is stuck: the last to have started and not finished loading, or
// else the one the student was pressing or typing in. A timer in any of them
// could be it too, and then there is no telling (null).
function stuckOne() {
  const silent = [...pages].filter((page) => page.port && page.silent).sort((a, b) => b.order - a.order);
  return silent.find((page) => !page.ready) || silent.find(({ frame }) => frame.ownerDocument.activeElement === frame)
    || (silent.length === 1 ? silent[0] : null);
}

function stopAll() {
  const stuck = stuckOne();
  const all = [...pages].filter((page) => page.frame.contentWindow);
  pages.clear();
  for (const { frame } of all) frame.remove();   // every one, before any is drawn again
  for (const page of all) if (stuck && page !== stuck) page.redraw(); else page.stopped(page === stuck);
}

// What a stopped page says. file: the page is a file's, which is drawn again
// as it changes; a Web cell's waits for Run.
export const stuckWords = (alone, file = false) => ({
  type: "error",
  text: alone ? "This page stopped answering, so dewcode stopped it." : "One of the pages here stopped answering, and the others stopped with it. dewcode can't tell which one it was.",
  hint: `The usual cause is a loop that never ends. Look for a while or for loop whose condition never becomes false, and change it.${file ? "" : " Then press Run."}`,
});
