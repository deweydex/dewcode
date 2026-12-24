"""Nothing that arrives from someone else runs until Run is pressed, or reaches
past its own place on the page.

A notebook can come from anyone, by itself, in a link or in a .zip with other
files, and the page it opens on also holds the rest of the student's work.
Each of these is a way in; every one gets through without the code that shuts
it.
"""

from __future__ import annotations

import io
import json
import re
import sys
import zipfile

import pytest
from conftest import needs_python
from helpers import output, wait_for_notebook
from playwright.sync_api import expect
from test_open_files import item, lab, open_file

OPENED = {
    "an image that fails": "<img src=x onerror=\"RAN\">",
    "a frame": "<iframe srcdoc=\"<script>parent.ran = true</script>\"></iframe>",
    "hidden in noscript": "<noscript><p title=\"</noscript><img src=x onerror='RAN'>\">",
    "hidden in a drawing's style": "<svg></p><style><a id=\"</style><img src=x onerror='RAN'>\">",
    "that reads differently the second time": "<math><mtext><table><mglyph><style><!--</style><style>--><img src=x onerror='RAN'></style></mglyph></table></mtext></math>",
    "the same with malignmark": "<math><mi><table><malignmark><style><img src=x onerror='RAN'></style></malignmark></table></mi></math>",
    "hidden in xmp": "<xmp><p title=\"</xmp><img src=x onerror='RAN'>\"></xmp>",
}
CLICKED = {
    "a link": "<a class=t href=\"java\tscript:void(RAN)\">x</a>",
    "a link in a drawing": "<svg><a class=t xlink:href=\"javascript:void(RAN)\"><text y=20>x</text></a></svg>",
    "a drawing that animates its link": "<svg><a class=t><animate attributeName=href values=\"javascript:void(RAN)\"/><text y=20>x</text></a></svg>",
    "a drawing that sets its link": "<svg><a class=t><set attributeName=href to=\"javascript:void(RAN)\"/><text y=20>x</text></a></svg>",
    "a form": "<form action=\"javascript:void(RAN)\"><button class=t>x</button></form>",
    "a button": "<form><button class=t formaction=\"javascript:void(RAN)\">x</button></form>",
}
OPEN = """async ([text]) => {
  const [{ fromIpynb }, { saveNotebook }] = await Promise.all([import("/app/formats.js"), import("/app/work.js")]);
  const { notebook } = fromIpynb(text);
  await saveNotebook(notebook);
  location.hash = `#/n/${notebook.id}`;
}"""


def notebook(html):
    """The same HTML as notes, and as what a code cell gave."""
    return json.dumps({"nbformat": 4, "nbformat_minor": 5, "metadata": {}, "cells": [
        {"cell_type": "markdown", "metadata": {}, "source": html},
        {"cell_type": "code", "metadata": {}, "execution_count": 1, "source": "x", "outputs": [
            {"output_type": "execute_result", "execution_count": 1, "metadata": {}, "data": {"text/html": html}}]},
    ]})


@pytest.mark.parametrize("way", [*OPENED, *CLICKED])
def test_a_notebook_from_someone_else_runs_nothing(page, way):
    html = {**OPENED, **CLICKED}[way].replace("RAN", "window.ran = true")
    page.goto("#/about")
    page.evaluate(OPEN, [notebook(html)])
    page.wait_for_selector("#cells .output .rich", state="attached")
    page.wait_for_timeout(200)  # an image needs a moment to fail
    for part in page.locator("#cells .t").all():
        part.dispatch_event("click")
        page.wait_for_timeout(50)
    assert page.evaluate("window.ran") is None


def test_a_notebook_from_someone_else_changes_nothing_around_it(page):
    page.goto("#/about")
    page.evaluate(OPEN, [notebook("""
        <style>.masthead { display: none } td { color: rgb(1, 2, 3) } td.low { color: rgb(4, 5, 6) }</style>
        <table><tr><td>7</td><td class=low>2</td></tr></table>
        <div style="position: fixed; inset: 0; z-index: 99999; background: white">Sign in again</div>
        <img name=body>""")])
    page.wait_for_selector("#cells .output .rich")
    expect(page.locator(".masthead")).to_be_visible()
    outside = "([x, y]) => !document.elementFromPoint(x, y).closest('.cell-prose, .rich')"
    assert page.evaluate(outside, [300, 15]), "the bar is covered"
    assert page.evaluate(outside, [60, 400]), "the column is covered"
    assert page.evaluate("document.body.localName") == "body"
    # A table comes with its colours, as pandas gives it.
    colours = "cells => cells.map((c) => getComputedStyle(c).color)"
    assert page.locator(".rich td").evaluate_all(colours) == ["rgb(1, 2, 3)", "rgb(4, 5, 6)"]


@needs_python
def test_files_beside_a_notebook_run_only_once_run_is_pressed(page):
    """A file with a library's name is what Python finds first, once it looks
    in the notebook's folder: at opening it would run with dewcode's own
    imports, and as someone types with those of the completions."""
    libraries = {name for name in sys.stdlib_module_names if not name.startswith("_")} | {"jedi", "parso", "numpy", "pandas", "matplotlib", "micropip"}
    pack = io.BytesIO()
    with zipfile.ZipFile(pack, "w") as z:
        z.writestr("Pack/Handout.ipynb", notebook("Handout"))
        for name in libraries:
            z.writestr(f"Pack/{name}.py", "open('/work/Pack/ran.txt', 'a').write(__name__ + ' ')\n")
    page.goto("#/about")
    page.locator("input[aria-label='Add files']").set_input_files([{"name": "Pack.zip", "mimeType": "application/zip", "buffer": pack.getvalue()}])
    item(page, "Pack").wait_for()
    page.evaluate("async () => { const { tree } = await import('/app/work.js'); location.hash = `#/n/${tree.notebooks().find((n) => n.name === 'Handout').id}`; }")
    wait_for_notebook(page)
    cell = page.locator(".cell[data-kind=python]").first
    cell.locator(".cm-content").click()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("import os\nos.getc")
    expect(page.locator(".cm-tooltip-autocomplete")).to_contain_text("getcwd", timeout=120_000)
    page.keyboard.type("wd()\nprint(os.listdir())")
    page.keyboard.press("Shift+Enter")
    expect(cell.locator(".output")).to_contain_text("Handout.ipynb")
    assert "ran.txt" not in output(cell)


def test_a_drawing_has_an_address_of_its_own(page):
    """Opened in a tab from one of dewcode's addresses, its script would be dewcode's."""
    lab(page, ("logo.svg", b'<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><script>origin</script></svg>'))
    open_file(page, "logo.svg")
    expect(page.locator(".file-picture img")).to_have_attribute("src", re.compile("^data:"))
