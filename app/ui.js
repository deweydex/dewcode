// Small pieces every view uses: making elements, icons, menus, notices, downloads.

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else if (key === "value") node.value = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

// Icons are drawn here, in the text colour, so they follow the theme and need no files.
const PATHS = {
  run: "M7 5v14l11-7z",
  "run-all": "M4 5v14l8-7zM13 5v14l8-7z",
  stop: "M6 6h12v12H6z",
  pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
  restart: "M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4",
  download: "M12 4v11m0 0-4-4m4 4 4-4M5 19h14",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20",
  grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  close: "M6 6l12 12M18 6 6 18",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  delete: "M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12",
  folder: "M3.5 6.5h6l2 2h9v10h-17z",
  chevron: "M10 7l5 5-5 5",
  file: "M7 3.5h7l4 4v13H7zM14 3.5v4h4",
  notebook: "M6.5 3.5h11v17h-11zM9.5 3.5v17M12 8h3.5M12 11h3.5",
  "put-back": "M9 7 5 11l4 4M5 11h9a5 5 0 0 1 0 10h-2",
  new: "M12 5v14M5 12h14",
  split: "M4 5h16v14H4zM9.3 5v14M14.7 5v14",
  tabs: "M4 9h16v10H4zM4 9V5h5.5v4M9.5 7V5h5.5v2",
  book: "M12 6.5c-1.8-1.4-4.5-2-8-2v13c3.5 0 6.2.6 8 2 1.8-1.4 4.5-2 8-2v-13c-3.5 0-6.2.6-8 2zM12 6.5v13",
  squares: "M4 4h16v16H4zM9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16",
  minus: "M6 12h12",
  list: "M5 6.5h.01M5 12h.01M5 17.5h.01M9.5 6.5H20M9.5 12H20M9.5 17.5H20",
  numbers: "M4 5l1.5-1v5M3.8 14.6c.4-1.6 3-1.4 2.6.3L4 18.5h2.8M10.5 6.5H20M10.5 12H20M10.5 17.5H20",
  "step-first": "M5 6v12M19.5 12H9m5-5-5 5 5 5",
  "step-back": "M19 12H5m6-6-6 6 6 6",
  "step-on": "M5 12h14m-6-6 6 6-6 6",
  "step-last": "M19 6v12M4.5 12H15m-5-5 5 5-5 5",
  canvas: "M4 4.5h16v15H4zM7.5 14.5c.6-3.6 2-6 3.6-6 2.6 0-.6 6.8 2 6.8 1.5 0 2.4-1.8 3.4-4.3",
  fit: "M3.5 5v14M20.5 5v14M7 12h10M9.5 9.5 7 12l2.5 2.5M14.5 9.5 17 12l-2.5 2.5",
  phone: "M8 3.5h8v17H8zM11.5 17.5h1",
  tablet: "M4.5 3.5h15v17h-15zM11 17.5h2",
  laptop: "M5 5.5h14v10H5zM2.5 18.5h19",
  settings: "M12 5.4a6.6 6.6 0 1 0 0 13.2 6.6 6.6 0 0 0 0-13.2zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM18.6 12.0L21.2 12.0M16.7 16.7L18.5 18.5M12.0 18.6L12.0 21.2M7.3 16.7L5.5 18.5M5.4 12.0L2.8 12.0M7.3 7.3L5.5 5.5M12.0 5.4L12.0 2.8M16.7 7.3L18.5 5.5",
  tour: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.6M12 17h.01",
  flag: "M6 20.4V3.6h10.8l-3 4.2 3 4.2H6",
  install: "M4 5h16v11H4zM12 7.5v5m0 0-2.2-2.2M12 12.5l2.2-2.2M8.5 20h7M12 16v4",
};

// Puts something that is on the page in another place there. A web page in it goes
// on running, and the keyboard stays, where the browser can do that (moveBefore);
// otherwise the page begins again.
export function moveInto(parent, node, before = null) {
  if (parent.moveBefore && parent.isConnected && node.isConnected) parent.moveBefore(node, before);
  else parent.insertBefore(node, before);
}

export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", PATHS[name] || "");
  const filled = ["run", "run-all", "stop", "pause"].includes(name);
  path.setAttribute("fill", filled ? "currentColor" : "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", name === "more" || name === "grip" ? "3" : "1.8");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

// items: [label, action, disabled, class], or an item drawn from the action
// list ({ id, label, run, disabled, danger, key }), or { note } for a line of
// words that isn't a choice, or null for a rule. A menu opens under its
// anchor, lined up with the anchor's right edge, or its left edge with
// { align: "left" } for an anchor at the left of the page.
export function menu(anchor, items, { align = "right" } = {}) {
  document.querySelector(".menu")?.remove();
  const box = el("div", { class: "menu", role: "menu", "aria-label": anchor.getAttribute("aria-label") || anchor.textContent.trim() || "Menu" });
  for (const item of items) {
    if (!item) { box.append(el("hr")); continue; }
    if (item.note !== undefined) { box.append(el("p", { class: "menu-note", role: "presentation" }, item.note)); continue; }
    const { label, run, disabled, cls, key, id } = Array.isArray(item)
      ? { label: item[0], run: item[1], disabled: item[2], cls: item[3] }
      : { ...item, cls: item.danger ? "danger" : item.cls };
    box.append(el("button", { type: "button", role: "menuitem", class: cls, disabled: disabled || undefined, "data-action": id,
      // Back to what opened the menu first, so that is where a window opened
      // from here gives the keyboard back when it closes.
      onclick: () => { close(); anchor.focus({ preventScroll: true }); run(); } }, label, key ? el("kbd", { class: "menu-key", "aria-hidden": "true" }, key) : null));
  }
  const rect = anchor.getBoundingClientRect();
  box.style.top = `${rect.bottom + window.scrollY + 4}px`;
  box.style.left = `${Math.max(8, (align === "left" ? rect.left : rect.right - 208) + window.scrollX)}px`;
  document.body.append(box);
  // Near the foot of the window it opens upwards, or as far up as it must to
  // be seen whole.
  const height = box.offsetHeight;
  if (rect.bottom + 4 + height > innerHeight - 8) {
    const up = rect.top - 4 - height;
    box.style.top = `${Math.max(8, up >= 8 ? up : innerHeight - 8 - height) + window.scrollY}px`;
  }
  box.querySelector("button:not([disabled])")?.focus({ preventScroll: true });
  const onKey = (e) => {
    const buttons = [...box.querySelectorAll("button:not([disabled])")];
    const i = buttons.indexOf(document.activeElement);
    if (e.key === "Escape") { close(); anchor.focus(); }
    else if (e.key === "Tab") { close(); anchor.focus(); }  // and Tab goes on from there
    else if (e.key === "ArrowDown") { e.preventDefault(); buttons[(i + 1) % buttons.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); buttons[(i - 1 + buttons.length) % buttons.length].focus(); }
  };
  const onClick = (e) => { if (!box.contains(e.target) && e.target !== anchor) close(); };
  function close() { box.remove(); document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onClick); }
  document.addEventListener("keydown", onKey);
  setTimeout(() => document.addEventListener("pointerdown", onClick), 0);
}

// A dialog with a few buttons; it answers with the value of the one chosen,
// or the last button's on Escape. A button's when() can say no, which keeps
// the dialog open.
export function ask({ title, body = [], buttons, labelled = "ask-title", onOpen = () => {} }) {
  return new Promise((resolve) => {
    const dialog = el("dialog", { "aria-labelledby": labelled, class: "ask" },
      el("h2", { id: labelled }, title), ...body,
      el("div", { class: "dialog-actions" }, ...buttons.map((b, i) => el("button", { type: "button", class: b.className || (i === 0 ? "primary" : undefined),
        onclick: () => { if (b.when && !b.when()) return; dialog.returnValue = b.value; dialog.close(); } }, b.label))));
    dialog.addEventListener("close", () => { dialog.remove(); resolve(dialog.returnValue || buttons[buttons.length - 1].value); });
    document.body.append(dialog);
    dialog.showModal();
    onOpen(dialog);
  });
}

// What input() asked, under the cell that asked it, with a box for the answer.
export function askIn(output, prompt, answered) {
  const field = el("input", { type: "text", "aria-label": prompt || "Your answer", autocomplete: "off" });
  const row = el("div", { class: "input-row" }, el("span", { class: "stream" }, prompt), field,
    el("button", { type: "button", class: "primary", onclick: () => send() }, "Enter"));
  const send = () => { row.remove(); answered(field.value); };
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); send(); } });
  output.append(row);
  field.focus();
  return field;
}

// Where notices are put. It is on the page from the start, since a screen
// reader can miss a status that arrives with its words already in it.
const notices = el("div", { class: "notices", role: "status" });
document.body.append(notices);

// One at a time, but that one about something that is still so, such as a save
// that fails, stays beside those that follow. Gives a way to take the notice
// down again.
export function toast(text, { action, onAction, timeout = 6000, still = false } = {}) {
  const box = el("div", { class: still ? "toast still" : "toast" }, text);
  if (action) {
    box.append(" ", el("button", { type: "button", style: "color: inherit; border-color: currentColor; margin-left: 0.6rem", onclick: () => { box.remove(); onAction(); } }, action));
  }
  if (!action && timeout === 0) box.append(" ", el("button", { type: "button", style: "color: inherit; border-color: currentColor; margin-left: 0.6rem", onclick: () => box.remove() }, "Close"));
  for (const before of notices.querySelectorAll(".toast:not(.still)")) before.remove();
  notices.append(box);
  if (timeout) setTimeout(() => box.remove(), timeout);
  return () => box.remove();
}

// What every button that copies does: it copies, and says so in a notice.
// code: the text is code, too long to repeat in the notice.
export async function copyText(text, { code = false } = {}) {
  try {
    await navigator.clipboard.writeText(text);
    toast(code ? "Code copied." : `Copied ${text}`);
  } catch {
    if (code) toast("Copying didn't work. Select the code and copy it instead.");
    else toast(`Copying didn't work. Select this and copy it: ${text}`, { timeout: 0 });
  }
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slug(text) {
  return String(text).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

let pressed = false;
addEventListener("pointerdown", () => { pressed = true; }, true);
for (const end of ["pointerup", "pointercancel"]) addEventListener(end, () => { pressed = false; }, true);

// For what changes a height as the keyboard leaves it: now, or if that is
// because something else is being pressed, just after. A button that moves
// between the press and the release is never clicked.
export function onceReleased(act) {
  if (!pressed) { act(); return; }
  const later = () => { for (const end of ["pointerup", "pointercancel"]) removeEventListener(end, later); setTimeout(act); };
  for (const end of ["pointerup", "pointercancel"]) addEventListener(end, later);
}

// Keys, from Help: what the keyboard does in a notebook.
export function openKeys() {
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Cmd" : "Ctrl";
  const rows = [
    ["Shift+Enter", "Run the cell and move to the next one"],
    [`${mod}+Enter`, "Run the cell and stay in it"],
    ["Escape", "Finish editing a text cell, or close Step through"],
    [`${mod}+B, ${mod}+I`, "Bold and italic, in a text cell"],
    ["Tab", "Indent the line"],
    ["Escape, then Tab", "Leave the code for the next button"],
    ["Alt+Enter", "In a website's CSS, a slider for a number or a colour; in its HTML, the lines of the thing you are on"],
    ["Ctrl+Space", "Suggest names in Python; Enter takes one"],
    [`${mod}+F`, "Find and replace in the cell"],
    [`${mod}+Z`, "Undo typing in a cell"],
    ["\u2191 \u2193 on a cell's grip", "Move the cell up or down"],
    [`${mod}+K`, "Find a notebook, a file, a setting or something to do"],
    ["\u2191 \u2193 in the shell", "Bring back a line already run"],
    ["Shift+F10, or the menu key", "Open the ⋯ of the cell or row you are on"],
  ];
  const dialog = el("dialog", { "aria-labelledby": "keys-title" },
    el("h2", { id: "keys-title" }, "Keys"),
    el("table", { class: "keys-table" },
      el("tbody", {}, ...rows.map(([keys, what]) => el("tr", {}, el("th", { scope: "row" }, el("kbd", {}, keys)), el("td", {}, what))))),
    el("p", { class: "panel-note" }, "A cell's grip is the six dots to its left, shown when you point at the cell. Tab reaches it."),
    el("div", { class: "dialog-actions" }, el("button", { type: "button", onclick: () => dialog.close() }, "Close")));
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

// When something last happened, as a person says it: never, today,
// yesterday, 9 days ago.
