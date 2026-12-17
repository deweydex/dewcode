// The colour picker in the Reference: one colour, shown as a hex code, rgb(),
// hsl() and the nearest of CSS's named colours, with whether black or white
// text reads better on it.

import { el } from "./ui.js";

// CSS's 148 named colours (CSS Color Module Level 4), so the picker can name the nearest one.
const NAMED = "aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 "
  + "blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 "
  + "chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b "
  + "darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f "
  + "darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f "
  + "darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 "
  + "dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff "
  + "gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 "
  + "indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd "
  + "lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 "
  + "lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 "
  + "lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 "
  + "mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee "
  + "mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 "
  + "moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 "
  + "orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 "
  + "peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f "
  + "royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 "
  + "skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c "
  + "teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 "
  + "yellow ffff00 yellowgreen 9acd32";

export const NAMED_COLOURS = (() => {
  const words = NAMED.split(" ");
  const out = [];
  for (let i = 0; i < words.length; i += 2) out.push([words[i], `#${words[i + 1]}`]);
  return out;
})();

// "#abc", "#aabbcc" or a colour name, as "#aabbcc"; null if it is none of these.
export function toHex(text) {
  const t = String(text).trim().toLowerCase();
  const named = NAMED_COLOURS.find(([name]) => name === t);
  if (named) return named[1];
  const m = t.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h}`;
}

export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function hsl(hex) {
  const [r, g, b] = rgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

// The named colour closest to hex, measured in rgb with weights for how the eye sees.
export function nearestName(hex) {
  const [r, g, b] = rgb(hex);
  let best = null;
  for (const [name, value] of NAMED_COLOURS) {
    const [r2, g2, b2] = rgb(value);
    const d = 2 * (r - r2) ** 2 + 4 * (g - g2) ** 2 + 3 * (b - b2) ** 2;
    if (!best || d < best.d) best = { name, d, exact: value === hex };
  }
  return best;
}

// WCAG's contrast ratio between two colours: 1 (none) to 21 (black on white).
export function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = rgb(hex).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// The picker. insert(form) is given "hex" or "name" when Insert is pressed;
// without it there is no Insert button (the Reference page has nowhere to insert).
export function colourPicker({ start = "#2a7f62", insert = null, insertHint = "" } = {}) {
  const swatch = el("input", { type: "color", value: start, "aria-label": "Pick a colour" });
  const typed = el("input", { type: "text", value: start, class: "colour-typed", "aria-label": "Colour as a hex code or a name", spellcheck: "false", autocomplete: "off" });
  const rows = el("dl", { class: "colour-forms" });
  const sample = el("div", { class: "colour-sample" });
  const root = el("div", { class: "colour-picker" }, el("div", { class: "colour-inputs" }, swatch, typed), sample, rows);
  let hex = start;

  function copyButton(text, what) {
    return el("button", { type: "button", class: "quiet small", "aria-label": `Copy ${what}`, onclick: async (e) => {
      try { await navigator.clipboard.writeText(text); e.currentTarget.textContent = "Copied"; } catch { e.currentTarget.textContent = "Select and copy"; }
    } }, "Copy");
  }

  function show() {
    const [r, g, b] = rgb(hex);
    const [h, s, l] = hsl(hex);
    const near = nearestName(hex);
    const onWhite = contrast(hex, "#ffffff");
    const onBlack = contrast(hex, "#000000");
    const text = onWhite >= onBlack ? "#ffffff" : "#000000";
    sample.style.background = hex;
    sample.style.color = text;
    sample.textContent = `${text === "#ffffff" ? "White" : "Black"} text reads best on it (contrast ${Math.max(onWhite, onBlack).toFixed(1)} to 1)`;
    const forms = [
      ["Hex", hex, "the hex code"],
      ["RGB", `rgb(${r}, ${g}, ${b})`, "the rgb() form"],
      ["HSL", `hsl(${h}, ${s}%, ${l}%)`, "the hsl() form"],
      [near.exact ? "Name" : "Nearest name", near.name, "the name"],
    ];
    rows.replaceChildren(...forms.flatMap(([label, value, what]) => [
      el("dt", {}, label),
      el("dd", {}, el("code", {}, value), copyButton(value, what),
        insert && (label === "Hex" || label === "Name")
          ? el("button", { type: "button", class: "quiet small", "data-tip": insertHint, "aria-label": `Insert ${what}`, onclick: () => insert(label === "Hex" ? hex : near.name) }, "Insert")
          : null),
    ]));
  }

  swatch.addEventListener("input", () => { hex = swatch.value; typed.value = hex; typed.removeAttribute("aria-invalid"); show(); });
  typed.addEventListener("input", () => {
    const found = toHex(typed.value);
    if (!found) { typed.setAttribute("aria-invalid", "true"); return; }
    typed.removeAttribute("aria-invalid");
    hex = found;
    swatch.value = hex;
    show();
  });
  show();
  return root;
}
