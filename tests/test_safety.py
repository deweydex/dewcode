"""Nothing in a notebook from someone else runs until Run is pressed, and what
runs then in a page or in JavaScript can't read the rest of the student's work.

A notebook can come from anyone, and the page it opens on also holds My work.
OPENED and CLICKED are ways that HTML can carry code; every one of them runs if
app/sanitize.js lets it through. REACHING is what code that runs could try;
every one of them gets something if its frame isn't closed off.
"""

from __future__ import annotations

import json

import pytest
from helpers import add_cell, new_notebook, run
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
REACH = """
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
