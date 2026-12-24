"""Nothing in a notebook from someone else runs until Run is pressed.

A notebook can come from anyone, and the page it opens on also holds the rest
of the student's work. Each of these is a way that HTML can carry code; every
one of them runs if app/sanitize.js lets it through.
"""

from __future__ import annotations

import json

import pytest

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
