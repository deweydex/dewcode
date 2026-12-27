/* What dewcode's JavaScript is checked for in CI. With no build step, nothing
 * else would notice a misspelt name in a line no test happens to run.
 *
 * ESLint's recommended rules, which catch mistakes and leave style alone.
 * Each file is told what is there where it runs: a page, a worker, or Node.
 * Python is ruff's to check (ruff.toml).
 */
import js from "@eslint/js";
import globals from "globals";

// The first two of dewcode's four layers (CONTRIBUTING.md). Each uses itself
// and the ones before it, so that what a rule says can be tested without a
// page or a browser's storage. What is in neither is a page, a part of one, or
// what runs code.
const RULES = ["adding", "addresses", "agree", "cells", "colours", "config", "drawing", "files", "filesused", "formats", "jserrors", "looks", "pagecode", "pythonlines", "sight", "site", "steps", "topics", "tree", "webpage", "words", "zip"];
const KEEPING = ["disk", "downloads", "folder", "heldfile", "offline", "pagefiles", "saver", "store", "telling", "work"];
const usesOnly = (files, allowed) => ({
  files: files.map((name) => `app/${name}.js`),
  rules: { "no-restricted-imports": ["error", { patterns: [{ regex: `^\\./(?!(${allowed.join("|")})\\.js$)`, message: "A layer uses only itself and the ones before it: CONTRIBUTING.md." }] }] },
});

export default [
  { ignores: ["vendor/", "**/node_modules/", "pyodide-local/", "test-results/", "_site/"] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: "module" },
    rules: {
      // { id, widget, ...rest } is how the code says "everything but these".
      "no-unused-vars": ["error", { ignoreRestSiblings: true }],
      // File names are cleaned of control characters on purpose, and a name
      // given a value it may not need reads better than one left undefined.
      "no-control-regex": "off",
      "no-useless-assignment": "off",
    },
  },
  { files: ["app/**/*.js", "vendor-src/*.js"], languageOptions: { globals: globals.browser } },
  // A page is made of parts, and no part leans on a page: main.js alone
  // imports the pages, so that a part can be read, tested and used without one.
  { files: ["app/**/*.js"], ignores: ["app/main.js"], rules: {
    "no-restricted-imports": ["error", { paths: ["./main.js", "./notebook.js", "./filepage.js", "./sitepage.js"].map((name) => ({ name, message: "Move what is shared into a part of its own." })) }],
  } },
  usesOnly(RULES, RULES),
  usesOnly(KEEPING, [...RULES, ...KEEPING]),
  { files: ["engine/*.js"], languageOptions: { sourceType: "script", globals: globals.worker } },
  { files: ["sw.js"], languageOptions: { sourceType: "script", globals: globals.serviceworker } },
  { files: ["**/*.mjs", "tests/rules/*.js"], languageOptions: { globals: globals.node } },
];
