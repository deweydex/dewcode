"""Nothing that arrives from someone else runs until Run is pressed, or reaches
past its own place on the page; and what runs then, in a page or in JavaScript,
can't read the rest of the student's work.

A notebook can come from anyone, by itself, in a link or in a .zip with other
files, and the page it opens on also holds My work. OPENED and CLICKED are ways
that HTML can carry code; every one of them runs if app/sanitize.js lets it
through. REACHING is what code that runs could try; every one of them gets
something if its frame isn't closed off.
"""

from __future__ import annotations

import io
import json
import re
import sys
import zipfile

import pytest
from conftest import needs_python
from helpers import add_cell, new_notebook, output, run, shown, wait_for_notebook
from mywork import item, lab, open_file, run_site
from playwright.sync_api import expect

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
        <style>.bar { display: none } td { color: rgb(1, 2, 3) } td.low { color: rgb(4, 5, 6) }</style>
        <table><tr><td>7</td><td class=low>2</td></tr></table>
        <div style="position: fixed; inset: 0; z-index: 99999; background: white">Sign in again</div>
        <img name=body>""")])
    page.wait_for_selector("#cells .output .rich")
    expect(page.locator(".bar")).to_be_visible()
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
    cell = shown(page).locator(".cell[data-kind=python]").first
    cell.locator(".cm-content").click()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("import os\nos.getc")
    expect(page.locator(".cm-tooltip-autocomplete")).to_contain_text("getcwd", timeout=120_000)
    page.keyboard.type("wd()\nprint(os.listdir())")
    page.keyboard.press("Shift+Enter")
    expect(cell.locator(".output")).to_contain_text("Handout.ipynb")
    assert "ran.txt" not in output(cell)


def test_a_page_from_someone_else_waits_for_run_the_first_time(page):
    page.goto("#/about")
    pack = io.BytesIO()
    with zipfile.ZipFile(pack, "w") as z:
        z.writestr("Site/index.html", "<h1>Home</h1><script>console.log('it ran')</script><a href='more.html'>More</a>")
        z.writestr("Site/more.html", "<h1>More</h1>")
    page.locator("input[aria-label='Add files']").set_input_files([{"name": "Site.zip", "mimeType": "application/zip", "buffer": pack.getvalue()}])
    item(page, "Site").wait_for()
    here = "async (name) => { const { tree } = await import('/app/work.js'); location.hash = `#/f/${tree.inside(null).find((i) => i.name === name).id}`; }"
    page.evaluate(here, "index.html")
    made = page.locator(".site-canvas")
    expect(made).to_contain_text("until you press Run")
    # Typing in it is not running it.
    page.locator(".file-page .cm-content").click()
    page.keyboard.press("ControlOrMeta+End")
    page.keyboard.type("<p>Mine</p>")
    page.locator(".file-page .saved-note", has_text="Saved in this browser").wait_for()
    expect(made.locator("iframe")).to_have_count(0)
    run_site(page)
    expect(made.locator(".stream")).to_have_text("it ran\n")
    # A link in a page that runs is followed at once.
    made.frame_locator("iframe:not(.coming)").get_by_role("link", name="More").dispatch_event("click")
    expect(made.frame_locator("iframe:not(.coming)").get_by_role("heading")).to_have_text("More")
    # Once run, it shows as it opens, on another visit too.
    page.get_by_role("button", name="‹ index.html").click()
    expect(made.frame_locator("iframe:not(.coming)").get_by_role("heading")).to_have_text("Home")
    page.reload()
    expect(made.locator(".stream")).to_have_text("it ran\n")
    # The other page was only looked at from the first.
    page.evaluate(here, "more.html")
    expect(made).to_contain_text("until you press Run")


def test_a_drawing_has_an_address_of_its_own(page):
    """Opened in a tab from one of dewcode's addresses, its script would be dewcode's."""
    lab(page, ("logo.svg", b'<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><script>origin</script></svg>'))
    open_file(page, "logo.svg")
    expect(page.locator(".file-picture img")).to_have_attribute("src", re.compile("^data:"))


REACHING = {
    "the page around it": "() => parent.document.title",
    "the page at the top": "() => top.document.title",
    "the settings": "() => localStorage.getItem('dewcode:settings') || 'settings'",
    "what is kept for one visit": "() => String(sessionStorage.length)",
    "the cookies": "() => { document.cookie = 'a=1'; return document.cookie; }",
    "My work": "() => new Promise((yes, no) => { const asked = indexedDB.open('dewcode'); asked.onsuccess = () => yes('open'); asked.onerror = () => no(asked.error); })",
    "the databases there are": "() => indexedDB.databases().then((all) => all.map((one) => one.name).join())",
    "the copies kept for offline": "() => caches.keys().then((all) => all.join() || 'caches')",
    "the browser's own files": "() => navigator.storage.getDirectory().then((folder) => folder.kind)",
    "dewcode's files": "() => fetch('SITE' + 'app/config.js').then((answer) => answer.text())",
    "another address in dewcode's place": "() => { top.location.href = 'SITE' + '#/about'; return 'gone'; }",
    "a window of its own": "() => window.open('SITE').location.href",
    "what dewcode's tabs tell each other": "() => new Promise((yes, no) => { new BroadcastChannel('dewcode-work').onmessage = () => yes('heard'); setTimeout(() => no('nothing'), 1500); })",
}
# Refused indexedDB.databases(), Chrome often reports a second refusal, with no
# reason given, that no code can catch where it is made.
REACH = """
self.addEventListener("unhandledrejection", (e) => { if (e.reason === undefined) e.preventDefault(); });
Promise.all(Object.entries({%s}).map(async ([name, reach]) => {
  try { return "GOT " + name + ": " + await reach(); } catch (e) { return "kept from " + name; }
})).then((all) => console.log(all.join("\\n")))"""


@pytest.mark.parametrize("kind", ["web", "javascript"])
def test_code_in_a_page_or_in_javascript_cannot_read_other_work(page, site_url, kind):
    new_notebook(page)
    code = REACH % ",".join(f"{json.dumps(name)}: {way.replace('SITE', site_url)}" for name, way in REACHING.items())
    cell = add_cell(page, "web", "<h1>Hi</h1>", js=code) if kind == "web" else add_cell(page, "javascript", code)
    run(page, cell, timeout=10000)
    # A change in another tab, for the last of them to hear.
    page.evaluate("new BroadcastChannel('dewcode-work').postMessage('changed')")
    said = cell.locator(".output .stream")
    expect(said).to_contain_text("another address", timeout=10000)
    assert said.inner_text().splitlines() == [f"kept from {name}" for name in REACHING]
    assert page.url.startswith(site_url + "#/n/")
