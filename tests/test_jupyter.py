"""Jupyter can open what dewcode saves, by Jupyter's own check of the format.

No browser: app/formats.js runs in Node, as it does for tests/rules.
"""

import subprocess

import nbformat
import pytest
from conftest import ROOT

SAVE = """
import { toIpynb } from "./app/formats.js";
import { blankNotebook, newCell } from "./app/cells.js";
const say = (text) => ({ type: "stream", name: "stdout", text });
const slider = { type: "display", data: { "text/plain": "interactive(f, x=2)", "application/vnd.dewcode.interact+json": { fn: "f", controls: [{ name: "x", value: 2 }] } }, widgetOutputs: [say("4\\n")] };
const nb = blankNotebook("Everything", [
  newCell("text", "# Marks\\n\\n![cat](attachment:cat.png)", { attachments: { "cat.png": { "image/png": "iVBORw0KGgo=" } } }),
  newCell("text", ""),
  newCell("python", "1 / 0", { count: 1, hideCode: true, hideOutput: true, outputs: [say("one\\ntwo"), { type: "error", ename: "ZeroDivisionError", evalue: "division by zero", text: "ZeroDivisionError: division by zero", hint: "A hint" }] }),
  newCell("python", "table", { count: 2, outputs: [{ type: "display", data: { "text/plain": "a table", "text/html": "<table></table>", "image/png": "iVBORw0KGgo=" } }, slider] }),
  newCell("python", "never_run"),
  newCell("sql", "SELECT 1", { count: 3, outputs: [{ type: "display", data: { "text/html": "<table></table>" } }] }),
  newCell("javascript", "1 + 1"),
  newCell("web", "<h1>Hello</h1>", { css: "h1 { color: teal }", js: "let x = 1" }),
]);
console.log(JSON.stringify(toIpynb(nb)));
"""


@pytest.mark.filterwarnings("error")
def test_a_notebook_with_everything_in_it_is_one_that_jupyter_accepts():
    saved = subprocess.run(["node", "--input-type=module", "-e", SAVE], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    nb = nbformat.reads(saved, as_version=4)
    assert len(nb.cells) == 8
    nbformat.validate(nb)
