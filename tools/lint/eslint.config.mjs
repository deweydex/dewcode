/* What dewcode's JavaScript is checked for in CI. With no build step, nothing
 * else would notice a misspelt name in a line no test happens to run.
 *
 * ESLint's recommended rules, which catch mistakes and leave style alone.
 * Each file is told what is there where it runs: a page, a worker, or Node.
 * Python is ruff's to check (ruff.toml).
 */
import js from "@eslint/js";
import globals from "globals";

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
    "no-restricted-imports": ["error", { paths: ["./main.js", "./notebook.js", "./filepage.js"].map((name) => ({ name, message: "Move what is shared into a part of its own." })) }],
  } },
  { files: ["engine/*.js"], languageOptions: { sourceType: "script", globals: globals.worker } },
  { files: ["sw.js"], languageOptions: { sourceType: "script", globals: globals.serviceworker } },
  { files: ["**/*.mjs", "tests/rules/*.js"], languageOptions: { globals: globals.node } },
];
