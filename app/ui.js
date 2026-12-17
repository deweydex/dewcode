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
  restart: "M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4",
  keep: "M12 4v11m0 0-4-4m4 4 4-4M5 19h14",
  download: "M12 4v11m0 0-4-4m4 4 4-4M5 19h14",
  upload: "M12 19V8m0 0-4 4m4-4 4 4M5 5h14",
  sidebar: "M4 5h16v14H4zM15 5v14",
  rail: "M4 5h16v14H4zM9 5v14",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20",
  grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  close: "M6 6l12 12M18 6 6 18",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  print: "M7 9V4h10v5M7 17H5v-6h14v6h-2M7 14h10v6H7z",
  delete: "M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12",
  open: "M4 7h6l2 2h8v10H4z",
  new: "M12 5v14M5 12h14",
  help: "M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4zM9 4v12a4 4 0 0 0 4 4",
};

export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", PATHS[name] || "");
  const filled = name === "run" || name === "run-all" || name === "stop";
  path.setAttribute("fill", filled ? "currentColor" : "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", name === "more" || name === "grip" ? "3" : "1.8");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

// items: [label, action, disabled, class], or null for a rule. A menu opens
// under its anchor, lined up with the anchor's right edge, or its left edge
// with { align: "left" } for an anchor at the left of the page.
export function menu(anchor, items, { align = "right" } = {}) {
  document.querySelector(".menu")?.remove();
  const box = el("div", { class: "menu", role: "menu" });
  for (const item of items) {
    if (!item) { box.append(el("hr")); continue; }
    const [label, action, disabled, cls] = item;
    box.append(el("button", { type: "button", role: "menuitem", class: cls, disabled: disabled || undefined,
      onclick: () => { close(); action(); } }, label));
  }
  const rect = anchor.getBoundingClientRect();
  box.style.top = `${rect.bottom + window.scrollY + 4}px`;
  box.style.left = `${Math.max(8, (align === "left" ? rect.left : rect.right - 208) + window.scrollX)}px`;
  document.body.append(box);
  box.querySelector("button:not([disabled])")?.focus();
  const onKey = (e) => {
    const buttons = [...box.querySelectorAll("button:not([disabled])")];
    const i = buttons.indexOf(document.activeElement);
    if (e.key === "Escape") { close(); anchor.focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); buttons[(i + 1) % buttons.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); buttons[(i - 1 + buttons.length) % buttons.length].focus(); }
  };
  const onClick = (e) => { if (!box.contains(e.target) && e.target !== anchor) close(); };
  function close() { box.remove(); document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onClick); }
  document.addEventListener("keydown", onKey);
  setTimeout(() => document.addEventListener("pointerdown", onClick), 0);
}

export function toast(text, { action, onAction, timeout = 6000 } = {}) {
  document.querySelector(".toast")?.remove();
  const box = el("div", { class: "toast", role: "status" }, text);
  if (action) {
    box.append(" ", el("button", { type: "button", style: "color: inherit; border-color: currentColor; margin-left: 0.6rem", onclick: () => { box.remove(); onAction(); } }, action));
  }
  if (!action && timeout === 0) box.append(" ", el("button", { type: "button", style: "color: inherit; border-color: currentColor; margin-left: 0.6rem", onclick: () => box.remove() }, "Close"));
  document.body.append(box);
  if (timeout) setTimeout(() => box.remove(), timeout);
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

export function when(timestamp) {
  const diff = (Date.now() - timestamp) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  const date = new Date(timestamp);
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
