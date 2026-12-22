"""Accessibility: what a rule can check, over the states a student meets, and
the main path walked with the keyboard alone.

The rules are axe-core's: WCAG 2.1 A and AA, and its best practices. They find
a part of what can go wrong; DESIGN.md, Accessibility, says what they don't.
axe-core comes from a package that requirements-dev.txt pins, for the tests
alone: no page of the site loads it.
"""

from __future__ import annotations

import json
import re
from importlib.resources import files

import pytest
from conftest import needs_python
from helpers import PYTHON_START, add_cell, new_notebook, open_settings, wait_for_notebook
from playwright.sync_api import expect
from test_folders import add_files, item, named_notebook, new_folder, notebook_here, open_row, row_menu

AXE = files("axe_playwright_python").joinpath("axe.min.js").read_text(encoding="utf-8")
OPTIONS = {
    "resultTypes": ["violations"],
    # A Web cell's page, in its frame, is the student's own and not dewcode's.
    "iframes": False,
}
EVERY_RULE = {**OPTIONS, "runOnly": ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]}
# The themes differ in their colours and in nothing else, so in the dark one
# only the rules about colour are run again. It halves the time.
COLOUR_RULES = {**OPTIONS, "runOnly": {"type": "rule", "values": ["color-contrast", "link-in-text-block"]}}

# What a rule finds and is right as it is: the rule, where, and why.
AS_IT_SHOULD_BE = [
    ("label-content-name-mismatch", "[role=treeitem]",
     "A row of the column's tree holds the rows inside it, and is called by its own name alone."),
    ("region", ".library-handle",
     "The column's edge is between two landmarks, the column and the page, and says which it moves (aria-controls)."),
    ("region", ".tip", "A tip is read with the control it describes (aria-describedby), wherever it is on the page."),
]
# Runs the rules on one part of the page and leaves out what AS_IT_SHOULD_BE allows.
RUN_AXE = """async ([part, rules, allowed]) => {
  const { violations } = await axe.run(part, rules);
  const right = (rule, node) => allowed.some(([id, where]) => id === rule && document.querySelector(node.target[0])?.matches(where));
  return violations.map((v) => ({ ...v, nodes: v.nodes.filter((n) => !right(v.id, n)) }));
}"""


class Axe:
    """Runs axe on the page as it stands and gathers what it finds, so one run
    of a test lists every fault in every state: the rule, the element, the
    state it was found in and what axe says would put it right."""

    def __init__(self, page):
        self.page = page
        self.found = {}   # (rule, element) -> [the first of them, the states they are in, how many]
        page.emulate_media(reduced_motion="reduce")   # so no colour is read part way through a change

    def check(self, state: str, within: str = "html"):
        """state: a name for how the page is now. within: the part of the page
        this state adds, where the rest is as it was when last checked."""
        self.page.evaluate("(source) => { if (!window.axe) (0, eval)(source); }", AXE)
        for theme, rules in (("light", EVERY_RULE), ("dark", COLOUR_RULES)):
            self.page.emulate_media(color_scheme=theme)
            for fault in self.page.evaluate(RUN_AXE, [within, rules, AS_IT_SHOULD_BE]):
                for node in fault["nodes"]:
                    # Forty cells with one fault are one line of the report, not forty.
                    element = re.sub(r'\s(id|data-[\w-]+|style|href|for|aria-(controls|labelledby|describedby))="[^"]*"', "", node["html"].split(">")[0] + ">")
                    first, states, times = self.found.setdefault((fault["id"], element), ({**node, "help": fault["help"]}, {}, []))
                    states[f"{state}, in {theme}"] = True
                    times.append(1)
        self.page.emulate_media(color_scheme="light")

    def report(self) -> str:
        lines = []
        for (rule, element), (first, states, times) in self.found.items():
            lines += [f"\n{rule}: {first['help']}", f"  element: {element}", f"  first at: {' '.join(map(str, first['target']))}",
                      f"  found {len(times)} times, in: {'; '.join(states)}", f"  {' '.join(first['failureSummary'].split())}"]
        return "\n".join(lines)


@pytest.fixture
def axe(page):
    """Checks states as the test reaches them, and fails at its end with all that was found."""
    checker = Axe(page)
    yield checker
    assert not checker.found, f"axe found {len(checker.found)} faults\n{checker.report()}"


# A notebook with each kind of cell and each kind of output. One is hidden,
# and the last fails, so that Run all reaches the rest.
PICTURE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
TEXT = f"""# Marks

Some *words*, a [link](https://example.org), `code` and $x^2$.

## What to do

1. Read the table.
2. Draw it.

| Name | Mark |
|---|---|
| Aoife | 71 |

> A quotation.

$$\\frac{{1}}{{2}}$$

![A grey dot]({PICTURE})

```python
total = 0  # a comment
```
"""
CELLS = [
    ("text", TEXT, {}),
    ("python", "import pandas as pd\nmarks = pd.DataFrame({'name': ['Aoife'], 'mark': [71]})\nmarks", {}),
    ("python", "import matplotlib.pyplot as plt\nplt.plot([1, 4, 9])\nprint('drawn', 3 * 2.5, None)  # a comment", {}),
    ("python", "from ipywidgets import interact\n\n@interact(n=(1, 5), x=(0.0, 1.0), colour=['red', 'blue'], word='hi', shout=False)\n"
               "def show(n, x, colour, word, shout):\n    print(word * n, colour)", {}),
    ("python", "from ipywidgets import interact_manual\n\ndef again(n=3):\n    print(n)\n\ninteract_manual(again, n=(1, 5))", {}),
    ("sql", "SELECT name, mark FROM marks WHERE mark > 40 -- a comment", {}),
    ("javascript", "const total = [1, 2].reduce((a, b) => a + b, 0); // a comment\nconsole.log(`total ${total}`, true);", {}),
    ("web", "<h1 class=\"top\">Hello</h1>\n<p>A page</p>", {"css": "h1 { color: teal; }", "js": "console.log('ran');"}),
    ("python", "hidden = 1\nhidden", {"hideCode": True, "hideOutput": True}),
    ("python", "open('mraks.csv')", {}),
]


def as_ipynb() -> bytes:
    cells = []
    for kind, source, extra in CELLS:
        jupyter = {word: True for key, word in (("hideCode", "source_hidden"), ("hideOutput", "outputs_hidden")) if extra.get(key)}
        meta = {"dewcode": {"kind": kind, **{k: extra[k] for k in ("css", "js") if k in extra}}, **({"jupyter": jupyter} if jupyter else {})}
        if kind == "python":
            cells.append({"cell_type": "code", "execution_count": None, "metadata": meta, "outputs": [], "source": source})
        else:
            fence = {"sql": "sql", "javascript": "javascript", "web": "html"}.get(kind)
            cells.append({"cell_type": "markdown", "metadata": meta, "source": f"```{fence}\n{source}\n```" if fence else source})
    return json.dumps({"nbformat": 4, "nbformat_minor": 5, "metadata": {}, "cells": cells}).encode()


def open_every_kind(page):
    """The notebook of CELLS, opened from a file as a student would open one."""
    page.locator("#open-file, #add-files").set_input_files(files=[{"name": "Every kind.ipynb", "mimeType": "application/json", "buffer": as_ipynb()}])
    expect(page.locator(".nb-name")).to_have_value("Every kind")
    wait_for_notebook(page)
    expect(page.locator(".cell")).to_have_count(len(CELLS))


def find(page, typed):
    page.keyboard.press("ControlOrMeta+k")
    page.get_by_role("combobox", name="Find a notebook").fill(typed)
    expect(page.get_by_role("listbox", name="Results")).to_be_visible()


def leave_find(page):
    page.keyboard.press("Escape")
    page.keyboard.press("Escape")
    expect(page.get_by_role("listbox", name="Results")).to_be_hidden()


def test_axe_finds_nothing_on_a_first_visit_in_the_tour_or_in_the_reference(page, axe):
    page.goto("")
    expect(page.locator("#intro")).to_be_visible()
    expect(page.locator(".nb-name")).to_have_value("Tour")
    page.locator("#intro .intro-more > summary").click()
    axe.check("a first visit: the Tour, with the band open and all of About")
    page.goto("#/reference")
    expect(page.locator(".ref-section").first).to_be_visible()
    page.get_by_role("button", name="About dewcode").click()
    page.locator(".ref-entry summary").nth(2).click()
    axe.check("the Reference on its own page, a topic open")
    page.goto("#/n/none")
    page.wait_for_selector("h1:text('Not here')")
    axe.check("an address with no page")


@needs_python
def test_axe_finds_nothing_in_a_notebook_with_every_kind_of_cell(page, axe):
    new_notebook(page)
    open_every_kind(page)
    axe.check("every kind of cell, none run")
    page.get_by_role("button", name="Run all").click()
    expect(page.locator(".output .error .missing")).to_be_visible(timeout=PYTHON_START)
    expect(page.get_by_role("button", name="Run all")).to_be_visible()
    axe.check("every kind of cell run: a table, a plot, interact()'s controls, a page and an error")
    cells = page.locator(".cell")
    cells.nth(0).get_by_role("button", name="Edit").click()
    axe.check("a text cell being edited", within=".cell.current")
    web = cells.nth(7)
    web.get_by_role("tab", name="CSS").click()
    axe.check("a Web cell in tabs", within=".cell.current")
    web.get_by_role("button", name="Side by side").click()
    axe.check("a Web cell side by side", within=".cell.current")
    web.get_by_role("button", name="Show as tabs").click()

    for name in ("Variables", "Reference", "Settings"):
        page.locator(".masthead").get_by_role("button", name=name).click()
        expect(page.get_by_role("tab", name=name)).to_have_attribute("aria-selected", "true")
        if name == "Reference":
            page.locator(".sidebar .ref-entry summary").first.click()
        axe.check(f"the panel on {name}", within="#sidebar")
        axe.check(f"the bar with the panel on {name}", within=".masthead")
    page.get_by_role("button", name="Close the sidebar").click()

    cells.nth(1).locator(".cm-content").click()
    for opener, state in (("More for this cell", "a cell's menu"), ("Python cell: change its kind", "the menu of kinds"), ("Run more", "the menu beside Run")):
        cells.nth(1).get_by_role("button", name=opener).click()
        axe.check(state, within=".menu")
        page.keyboard.press("Escape")
    page.locator(".python-chip").click()
    axe.check("Python's menu", within=".menu")
    page.get_by_role("menuitem", name="Restart Python").click()
    expect(page.locator(".widget.stale").first).to_be_visible()
    axe.check("after Restart Python: controls that wait for their cell, and outputs that may not match")

    asking = add_cell(page, "python", "name = input('Your name? ')\nname")
    asking.locator(".run-button").click()
    expect(asking.locator(".input-row input")).to_be_visible(timeout=PYTHON_START)
    axe.check("input() waiting, and Stop in the bar")
    asking.locator(".input-row input").fill("Aoife")
    page.keyboard.press("Enter")
    expect(page.get_by_role("button", name="Run all")).to_be_visible()
    asking.locator(".cm-content").click()
    page.keyboard.press("ControlOrMeta+End")
    page.keyboard.type("\nna")
    expect(page.locator(".cm-tooltip-autocomplete")).to_be_visible()
    axe.check("suggestions while typing", within=".cell.current")
    page.keyboard.press("Escape")
    page.keyboard.press("ControlOrMeta+f")
    axe.check("Find and replace in a cell", within=".cell.current")
    page.keyboard.press("Escape")

    page.get_by_role("button", name="File", exact=True).click()
    page.get_by_role("button", name="Run the file").first.click()
    expect(page.locator(".file-cell .output .error")).to_be_visible(timeout=PYTHON_START)
    axe.check("File view, run, with an error")


def test_axe_finds_nothing_in_the_column_find_or_the_windows(page, axe, tmp_path):
    csv = tmp_path / "marks.csv"
    csv.write_text("name,mark\nAoife,71\n")
    page.goto("#/new")
    page.locator(".empty-notebook").wait_for()
    axe.check("a new notebook, the first")
    named_notebook(page, "Start")
    named_notebook(page, "Spare")
    new_folder(page, "Week 2")
    add_files(page, [str(csv)], "Week 2")
    add_files(page, [str(csv)])
    new_folder(page, "Week 3")
    notebook_here(page, "Week 3", "Lab")
    add_cell(page, "text", "# One\n\n## Two\n\nWords.")
    add_cell(page, "python", 'marks = open("../Week 2/marks.csv").read()\nnotes = open("notes.txt")')
    for name in ("One", "Two"):
        named_notebook(page, name)
        add_cell(page, "javascript", "1")
        page.wait_for_selector(".saved-note:text('Saved in ')")
    row_menu(page, "Spare", "Delete")
    page.get_by_role("tree", name="My work").get_by_role("link", name="Lab").click()
    expect(page.locator(".nb-name")).to_have_value("Lab")
    open_row(page, "Recently deleted")
    axe.check("the column: Recent, folders, a file, headings, Recently deleted, and a notice with Undo")

    def window(name):
        box = page.get_by_role("dialog", name=name)
        expect(box).to_be_visible()
        return box

    item(page, "Lab").locator(":scope > .tree-row .library-more").click()
    axe.check("a row's menu", within=".menu")
    page.get_by_role("menuitem", name="Move to…").click()
    window("Move Lab to…").get_by_label("My work").check()
    axe.check("Move to", within="dialog")
    page.get_by_role("button", name="Move", exact=True).click()
    window("This will break a path in your code")
    axe.check("a move that breaks a path", within="dialog")
    page.keyboard.press("Escape")
    item(page, "Week 3").focus()
    page.keyboard.press("F2")
    page.locator(".tree-rename").fill("Week 2")
    page.keyboard.press("Enter")
    expect(page.locator(".tree-error")).not_to_be_empty()
    axe.check("a rename that can't be used", within="#library")
    page.keyboard.press("Escape")
    row_menu(page, "Week 2", "Rename")
    page.keyboard.press("Escape")
    add_files(page, [str(csv)], "Week 2")
    window("Week 2 already has a file called marks.csv")
    axe.check("a name that is there already", within="dialog")
    page.keyboard.press("Escape")

    page.get_by_role("button", name="Download or share").click()
    window("Download or share Lab").get_by_label("Lab and the files it uses").check()
    axe.check("Download or share", within="dialog")
    page.keyboard.press("Escape")
    foot = page.locator(".library-foot")
    foot.get_by_role("button", name="Keep in a folder…").click()
    window("Keep your work in a folder")
    axe.check("Keep in a folder", within="dialog")
    page.keyboard.press("Escape")
    foot.get_by_role("button", name="Help").click()
    page.get_by_role("menuitem", name="Keys").click()
    window("Keys")
    axe.check("Keys", within="dialog")
    page.keyboard.press("Escape")
    foot.get_by_role("button", name="Install dewcode").click()
    window("Install dewcode")
    axe.check("how to install", within=".feedback")
    page.keyboard.press("Escape")
    foot.get_by_role("button", name="Give feedback").click()
    window("Give feedback")
    axe.check("Give feedback", within=".feedback")
    page.keyboard.press("Escape")

    find(page, "marks")
    axe.check("Find with results", within=".masthead")
    page.get_by_role("combobox").fill("save")
    axe.check("Find with an answer", within=".masthead")
    page.get_by_role("combobox").fill("")
    axe.check("Find with every action", within=".masthead")
    page.get_by_role("combobox").fill("zzz")
    axe.check("Find with nothing found", within=".masthead")
    leave_find(page)


def test_axe_finds_nothing_on_a_narrow_window(page, axe):
    new_notebook(page)
    page.locator(".nb-name").fill("Lab")
    add_cell(page, "text", "# One\n\nWords.")
    add_cell(page, "javascript", "1 + 1")
    page.set_viewport_size({"width": 900, "height": 700})
    axe.check("a narrow window")
    page.get_by_role("button", name="Show your notebooks and files").click()
    axe.check("a narrow window with the column over the page")
    page.keyboard.press("Escape")
    open_settings(page)
    axe.check("a narrow window with the panel over the page")
    page.get_by_role("button", name="Close the sidebar").click()
    find(page, "lab")
    axe.check("a narrow window with Find open", within=".masthead")
    leave_find(page)
    page.set_viewport_size({"width": 390, "height": 800})
    expect(page.locator(".small-screen-note")).to_be_visible()
    axe.check("a phone")
