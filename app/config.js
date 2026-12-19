// Everything about dewcode that names a place outside it lives here, so that
// moving to dewcode.ie, a new Pyodide release or a new home for dewlab is a
// change to this file and no other.

export const PYODIDE_VERSION = "0.29.5";
export const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

// Loaded before the first cell runs, so importing them is instant. Any other
// library Pyodide provides loads the first time a cell imports it.
export const PRELOADED = ["numpy", "pandas", "matplotlib", "sqlite3", "pillow", "jedi"];

export const LINKS = {
  source: "https://github.com/deweydex/dewcode",
  issues: "https://github.com/deweydex/dewcode/issues",
  newIssue: "https://github.com/deweydex/dewcode/issues/new",
  // Give feedback's three doors: a question, an error, a page that is wrong
  // or hard to follow. The two reports open the forms in .github/ISSUE_TEMPLATE.
  question: "https://github.com/deweydex/dewcode/discussions/new?category=q-a",
  reportError: "https://github.com/deweydex/dewcode/issues/new?template=error.yml",
  reportPage: "https://github.com/deweydex/dewcode/issues/new?template=page.yml",
  contributing: "https://github.com/deweydex/dewcode/blob/main/CONTRIBUTING.md",
  licence: "https://github.com/deweydex/dewcode/blob/main/LICENSE",
  dewlab: "https://deweydex.github.io/dewlab/",
  author: "https://deweydex.github.io/",
  github: "https://github.com/deweydex",
  pyodide: "https://pyodide.org",
};

// The name in the address bar and in downloaded files.
export const APP_NAME = "dewcode";
