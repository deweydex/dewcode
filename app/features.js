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
    { id: "run", title: "Run a cell", words: "A cell is a box for code. Type some code, then press Run or Shift+Enter, and the answer appears under the cell. The number beside Run goes up by 1 each time you run a cell.", tour: "Changing a cell" },
    { id: "input", title: "Answer a question from your code", words: "Your code can ask a question with input(). When the code runs, a box appears under the cell. Type an answer and press Enter, and the code carries on.", tour: "Typing an answer: input()" },
    { id: "file", title: "Run a Python file", words: "A Python file, with a name that ends in .py, holds one whole program. Open the file from My work and press Run. What the program prints appears under the code. Below that is a shell, where you can type one line of Python and see the answer straight away.", tour: "A Python file", show: "new-file" },
    { id: "suggest", title: "Choose from suggestions as you type", words: "As you type, dewcode suggests Python's own names, the names in your code, and the names of your files. In the clip, a file name appears inside the quotes of read_csv(), which reads a table from a file. Press Enter to choose the highlighted suggestion.", tour: "Files and folders" },
    { id: "errors", title: "Find out what went wrong", words: "When your code has a mistake, Python shows an error message under the cell, and dewcode adds a sentence about what to check. In the clip, the name length has a spelling mistake. With the spelling corrected, the cell runs.", tour: "When something goes wrong" },
  ] },
  { id: "see", title: "Seeing your results", features: [
    { id: "plots", title: "Draw a chart", words: "You can draw charts with matplotlib, a Python library. A library is code that other people have written for you to use, and you can import matplotlib without installing anything. The chart appears under the cell.", tour: "Plots", start: "chart-from-a-table.ipynb" },
    { id: "slider", title: "Change a chart with a slider", words: "Write @interact() on the line above a function (a piece of code with a name), with a range such as (1, 8). A slider appears under the cell. Move the slider, and the chart is drawn again with the new number.", tour: "Explore with a slider: interact()", start: "explore-with-a-slider.ipynb" },
    { id: "variables", title: "See the names in your code", words: "A variable is a name that holds a value. Press Variables at the top of the page to see every variable your code has made, and the value of each. The list is updated each time you run a cell. Under the list is a shell, where you can type one line of Python and see the answer straight away.", tour: "The panels on the right", show: "variables" },
  ] },
  { id: "more", title: "Using other languages, and writing notes", features: [
    { id: "sql", title: "Ask questions about a table with SQL", words: "SQL is a language for asking questions about tables of data. In the clip, one SQL cell makes a table, and another asks a question about the table. The answer appears under the cell.", tour: "SQL", start: "ask-a-table.ipynb" },
    { id: "web", title: "Make a web page", words: "A Web cell holds the three parts of a web page: HTML for the words, CSS for the colours and layout, and JavaScript for what the buttons do. Run the cell, and the web page appears underneath, with buttons you can press. In the clip, the CSS makes the heading red.", tour: "JavaScript and Web cells", start: "a-small-web-page.ipynb" },
    { id: "notes", title: "Write notes beside your code", words: "A Text cell holds notes: headings, lists, links, pictures and maths. Maths goes between two dollar signs. Press Display to see the finished notes.", tour: "Text cells" },
  ] },
  { id: "find", title: "Finding things", features: [
    { id: "reference", title: "Look up how to write something", words: "The Reference holds short notes on Python, SQL, JavaScript, HTML and CSS. Press Reference at the top of the page, type a word such as for, and choose a note. Insert puts the example into your cell.", show: "reference" },
    { id: "find", title: "Search for anything in dewcode", words: "Press Ctrl+K, or ⌘K on a Mac, and type what you are looking for: a notebook, a file, a line of code, a setting, or something to do. Everyday words work too: type upload, and dewcode suggests Add files… in the + menu. Press Shift+Enter to see where Add files… is on the page.", tour: "Finding anything", show: "find" },
  ] },
  { id: "order", title: "Organising your work", features: [
    { id: "folders", title: "Put your work in folders", words: "My work, on the left of the page, holds your notebooks, folders and files. To make a folder, press + beside My work and choose New folder. You can then drag notebooks and files into the folder. If a move would stop your code from finding a file, dewcode warns you first.", tour: "Files and folders", show: "new-folder" },
    { id: "handout", title: "Open work from your teacher", words: "Your teacher may give you a .zip file, which is one file that holds several files. Press + beside My work and choose Add files…, or drag the .zip file onto the page. Everything inside the .zip file appears in a new folder.", tour: "Keeping your work", show: "add-files" },
    { id: "undo", title: "Bring back something you deleted", words: "When you delete a notebook, a message appears with an Undo button. After the message has gone, you can still find the notebook in Recently deleted, at the bottom of My work, for 30 days.", tour: "Where your files are" },
    { id: "computer", title: "Keep your work in a folder on the computer", words: "In Chrome and Edge, dewcode can also save your notebooks in a folder on the computer, as ordinary files. Press Keep in a folder… and choose a folder. If you choose a OneDrive folder, you can carry on with your work on another computer.", tour: "Keeping your work", show: "keep-folder" },
  ] },
  { id: "out", title: "Handing in and sharing your work", features: [
    { id: "share", title: "Hand in a notebook with the files your code uses", words: "Press ⋯ at the top of the notebook and choose Download or share… to make a file to hand in. dewcode finds the files your code uses, and puts everything in one .zip file. The name of the .zip file starts with your own name, so your teacher can see whose work has arrived.", tour: "Keeping your work", show: "download" },
  ] },
  { id: "yours", title: "Changing how dewcode looks", features: [
    { id: "look", title: "Choose the colours, text size and fonts", words: "Press Settings at the top of the page to change the theme (light or dark), the colours, the text size, the fonts and the spacing. The page changes as you choose, and dewcode remembers your choices for next time.", tour: "Make it yours", show: "settings" },
  ] },
];

const file = (id, ending) => `clips/${id}.${ending}`;

// Something of a notebook's own can't be shown over the Tour, which is what
// opens for someone with no notebook yet: then say where it is.
async function showIt(id) {
  if (!(await showMe(id))) toast(`${action(id).word} works in your own notebooks. To make a notebook, press + at the top of the column on the left, then choose New notebook.`);
}

// go(hash, then): opens a page, then does something on it (main.js).
export function featuresPage({ go, examples }) {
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
    el("div", { class: "clips-how" }, reach, el("label", { for: "clips-play" }, "Play clips as I scroll down the page")),
    offline,
    ...FEATURES.flatMap((group) => [el("h2", { id: group.id }, group.title), ...group.features.map(feature)]),
  ];

  function feature({ id, title, words, tour, show, start }) {
    const clip = clipOf(id, title);
    clips.push(clip);
    const example = start && examples.find((s) => s.file === start);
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
