// Text cells: Markdown to clean HTML.

import { marked } from "../vendor/markdown.js";
import { sanitize } from "./sanitize.js";

marked.setOptions({ gfm: true, breaks: false });

export function renderMarkdown(source) {
  return sanitize(marked.parse(source || ""));
}
