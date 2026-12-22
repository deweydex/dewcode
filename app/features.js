// What dewcode can do: each feature with a short clip of it, filmed from the
// real app by tools/record_clips.py. The words beside a clip say everything
// it shows, so the page is whole without them.
//
// A clip's files are clips/<id>.webm, .mp4 and .webp (the still). Nothing is fetched until its place on
// the page is reached, and a video only when it is played. The clips aren't
// kept for offline use (offline-files.json), which the page says when it is.

import { el, icon, toast } from "./ui.js";
import { showMe, action } from "./actions.js";
import { canUseFolder } from "./folder.js";

const PLAYS = 2;      // times through before a clip rests on its still
const KEY = "dewcode:clips";
const SIZE = [700, 440];

// try: a section of the Tour by its heading, an action to be shown where it
// lives (Show me), or an example by its file.
export const FEATURES = [
  { id: "write", title: "Writing and running code", features: [
    { id: "run", title: "Run a cell", words: "A cell is a box for code. Type your code in the cell, then press Run or press Shift+Enter. The answer appears under the cell. The number beside Run goes up by 1 each time you run a cell.", tour: "Changing a cell" },
    { id: "input", title: "Answer a question from your code", words: "Your code can ask a question with input(). When you run the cell, a box appears under the cell. Type your answer in the box and press Enter. Your code then carries on with your answer.", tour: "Typing an answer: input()" },
    { id: "suggest", title: "Choose from suggestions as you type", words: "As you type, dewcode suggests names from Python, names from your own code, and the names of your files. In the clip, dewcode suggests a file name inside the quotes of read_csv(), which reads a table of data from a file. Press Enter to choose the highlighted suggestion.", tour: "Files and folders" },
    { id: "errors", title: "Find out what went wrong", words: "When your code has a mistake, Python shows an error message under the cell. dewcode adds a sentence that says what to check. In the clip, the name length has a spelling mistake. After you correct the spelling and run the cell again, the answer appears.", tour: "When something goes wrong" },
  ] },
  { id: "see", title: "Seeing your results", features: [
    { id: "plots", title: "Draw a chart", words: "You can draw charts with matplotlib, a Python library. A library is code that other people have written for you to use. When you run the cell, the chart appears under the cell. You don't need to install matplotlib.", tour: "Plots", start: "chart-from-a-table.ipynb" },
    { id: "slider", title: "Change a chart with a slider", words: "Write interact() on the line above a function (a piece of code with a name), and give interact() a range such as (1, 8). dewcode adds a slider for the range. When you move the slider, the function runs again and the chart changes.", tour: "Explore with a slider: interact()", start: "explore-with-a-slider.ipynb" },
    { id: "variables", title: "See the names in your code", words: "A variable is a name that holds a value. Press Variables at the top of the page. A panel on the right lists every variable your code has made, with the value of each variable. When you run another cell, dewcode updates the list.", tour: "The panels on the right", show: "variables" },
  ] },
  { id: "more", title: "Using other languages, and writing notes", features: [
    { id: "sql", title: "Ask questions about a table with SQL", words: "SQL is a language for asking questions about tables of data. Make a table in one SQL cell, then write a question in another SQL cell. When you run the question, the answer appears as a table under the cell.", tour: "SQL", start: "ask-a-table.ipynb" },
    { id: "web", title: "Make a web page", words: "A Web cell holds the three parts of a web page: HTML for the words, CSS for the colours and layout, and JavaScript for what the buttons do. In the clip, the CSS changes the colour of the heading. When you run the cell, the web page appears under the cell, and you can press the buttons on the web page.", tour: "JavaScript and Web cells", start: "a-small-web-page.ipynb" },
    { id: "notes", title: "Write notes beside your code", words: "A Text cell holds notes. You can write headings, lists, links and maths, and you can add pictures. To write maths, put the maths between two dollar signs. Press Display to see the finished notes.", tour: "Text cells" },
  ] },
  { id: "find", title: "Finding things", features: [
    { id: "reference", title: "Look up how to write something", words: "The Reference holds short notes on Python, SQL, JavaScript, HTML and CSS. Press Reference at the top of the page, then type a word such as for. Press a note to open the note. Press Insert to put the example into your cell.", show: "reference" },
    { id: "find", title: "Search for anything in dewcode", words: "Press Ctrl+K, or ⌘K on a Mac, then type what you are looking for. You can search for notebooks, files, lines of code, settings and things to do. You can use your own words. If you type upload, dewcode suggests Add files…. Press Shift+Enter to see where Add files… is on the page.", tour: "Finding anything", show: "find" },
  ] },
  { id: "order", title: "Organising your work", features: [
    { id: "folders", title: "Put your work in folders", words: "My work is the list on the left of the page. My work holds your notebooks, folders and files. To make a folder, press + beside My work and choose New folder. To move a notebook or a file into the folder, drag the notebook or the file onto the folder. If the move would stop your code from finding a file, dewcode warns you first.", tour: "Files and folders", show: "new-folder" },
    { id: "handout", title: "Open work from your teacher", words: "Your teacher may give you a .zip file, which is one file that holds several files. Press + beside My work, choose Add files…, then choose the .zip file. You can also drag the .zip file onto the page. dewcode makes a new folder with your teacher's notebooks and files inside.", tour: "Keeping your work", show: "add-files" },
    { id: "undo", title: "Bring back something you deleted", words: "After you delete a notebook, a message with an Undo button appears. Press Undo to bring back the notebook. If the message has gone, open Recently deleted at the bottom of My work. dewcode keeps deleted work in Recently deleted for 30 days.", tour: "Where your files are" },
    { id: "computer", title: "Keep your work in a folder on the computer", words: "In Chrome and Edge, press Keep in a folder… and choose a folder. dewcode saves your notebooks in the folder as ordinary files. If you choose a folder in OneDrive, you can choose the same folder on another computer and carry on with your work.", tour: "Keeping your work", show: "keep-folder" },
  ] },
  { id: "out", title: "Handing in and sharing your work", features: [
    { id: "share", title: "Hand in a notebook with the files your code uses", words: "Press ⋯ at the top of the notebook and choose Download or share… to make a file to hand in. dewcode reads your code to find the files your code uses. dewcode then puts the notebook and the files in one .zip file. The name of the .zip file starts with your name, so your teacher can see whose work the file is.", tour: "Keeping your work", show: "download" },
    { id: "file", title: "See a notebook as one Python file", words: "Press File, beside the name of the notebook. dewcode shows all the cells together as one Python file. Press Cells to see the separate cells again.", tour: "The notebook as one Python file", show: "file-view" },
  ] },
  { id: "yours", title: "Changing how dewcode looks", features: [
    { id: "look", title: "Choose the colours, text size and fonts", words: "Press Settings at the top of the page. You can change the theme (light or dark), the colours, the text size, the fonts and the spacing. The page changes as soon as you choose. dewcode remembers your choices for your next visit.", tour: "Make it yours", show: "settings" },
  ] },
];

const file = (id, ending) => `clips/${id}.${ending}`;

// Something of a notebook's own can't be shown over the Tour, which is what
// opens for someone with no notebook yet: then say where it is.
async function showIt(id) {
  if (!(await showMe(id))) toast(`${action(id).word} works in your own notebooks. To make a notebook, press + at the top of the column on the left, then choose New notebook.`);
}

// go(hash, then): opens a page, then does something on it (main.js).
export function featuresPage({ go, starters }) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData;
  let remembered = null;
  try { remembered = localStorage.getItem(KEY); } catch { /* asked again next time */ }
  let byThemselves = remembered ? remembered === "on" : !still;
  const clips = [];

  const reach = el("input", { type: "checkbox", id: "clips-play", checked: byThemselves });
  reach.addEventListener("change", () => {
    byThemselves = reach.checked;
    try { localStorage.setItem(KEY, byThemselves ? "on" : "off"); } catch { /* for this page only */ }
    if (byThemselves) playNearest(); else for (const clip of clips) clip.stop();
  });
  const offline = el("p", { class: "clips-offline", role: "status" });
  const sayOffline = () => { offline.textContent = navigator.onLine ? "" : "Your computer is offline, so the clips won't play. You can still read how each feature works."; };
  sayOffline();

  const body = [
    el("div", { class: "clips-how" }, reach, el("label", { for: "clips-play" }, "Play each clip when I scroll to the clip")),
    offline,
    ...FEATURES.flatMap((group) => [el("h2", { id: group.id }, group.title), ...group.features.map(feature)]),
  ];

  function feature({ id, title, words, tour, show, start }) {
    const clip = clipOf(id, title);
    clips.push(clip);
    const example = start && starters.find((s) => s.file === start);
    const links = [
      tour && el("a", { href: "#/tour", onclick: (e) => { e.preventDefault(); go("#/tour", (open) => open.goTo({ heading: open.headings().indexOf(tour) })); } }, "Practise in the Tour"),
      show && (show !== "keep-folder" || canUseFolder()) && el("button", { type: "button", class: "link-button", onclick: () => go("#/", () => showIt(show)) }, "Show me where to press"),
      example && el("a", { href: `#/start/${start}` }, `Open the example: ${example.title}`),
    ].filter(Boolean);
    return el("section", { class: "feature", "aria-labelledby": `feature-${id}` },
      el("div", {}, el("h3", { id: `feature-${id}` }, title), el("p", {}, words), el("p", { class: "feature-try" }, ...links)),
      clip.root);
  }

  // One clip: its still, a button, and the video once it has been asked for.
  function clipOf(id, title) {
    let video = null;
    let left = 0;
    let halted = false;   // the reader paused it: reaching it again doesn't start it
    const picture = el("img", { loading: "lazy", alt: "", width: SIZE[0], height: SIZE[1], src: file(id, "webp") });
    const button = el("button", { type: "button", onclick: () => (playing() ? pause() : play()) });
    const missing = el("p", { hidden: true }, "The clip could not be loaded. You can still read how the feature works.");
    const root = el("figure", { class: "clip" }, picture, missing, button);
    const playing = () => !!video && !video.paused;
    const label = () => {
      button.replaceChildren(icon(playing() ? "pause" : "run"), playing() ? "Pause" : "Play");
      button.setAttribute("aria-label", `${playing() ? "Pause" : "Play"} the clip: ${title}`);
    };
    const couldNot = () => { picture.hidden = true; missing.hidden = false; button.hidden = true; video?.remove(); video = null; };
    picture.addEventListener("error", couldNot);
    function play({ asked = true } = {}) {
      if (!asked && (halted || playing())) return;
      halted = false;
      for (const other of clips) if (other !== clip) other.stop();
      if (!video) {
        video = el("video", { muted: true, playsinline: true, preload: "auto", "aria-hidden": "true", tabindex: "-1", width: SIZE[0], height: SIZE[1] },
          el("source", { src: file(id, "webm"), type: "video/webm" }), el("source", { src: file(id, "mp4"), type: "video/mp4" }));
        video.muted = true;
        video.lastChild.addEventListener("error", couldNot);
        for (const event of ["play", "pause"]) video.addEventListener(event, label);
        video.addEventListener("ended", () => { if (--left > 0) video.play().catch(() => {}); else stop(); });
        root.insertBefore(video, button);
      }
      if (video.ended || !left) left = PLAYS;
      video.play().catch(() => {});
    }
    function pause() { halted = true; video.pause(); }
    function stop() { left = 0; video?.remove(); video = null; label(); }
    label();
    const clip = { root, play, stop, seen: false };
    return clip;
  }

  // Only the clip nearest the middle of the window plays, and only while all
  // but its edges can be seen. Each plays by itself once: going back up the
  // page doesn't start them all again.
  const near = new Set();
  function playNearest() {
    if (!byThemselves) return;
    const middle = innerHeight / 2;
    const away = (clip) => { const r = clip.root.getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - middle); };
    const [next] = [...near].sort((a, b) => away(a) - away(b));
    if (!next || next.seen) return;
    next.seen = true;
    next.play({ asked: false });
  }
  const watch = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const clip = clips.find((c) => c.root === e.target);
      if (e.isIntersecting) near.add(clip); else { near.delete(clip); clip.stop(); }
    }
    playNearest();
  }, { threshold: 0.8 });
  for (const clip of clips) watch.observe(clip.root);

  addEventListener("online", sayOffline);
  addEventListener("offline", sayOffline);
  const leave = () => { watch.disconnect(); removeEventListener("online", sayOffline); removeEventListener("offline", sayOffline); };
  return { body, leave };
}
