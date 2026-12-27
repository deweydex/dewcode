"""Every screen under axe's rules for accessibility, and the keyboard alone.

axe can say that a control has a name, and not whether the name helps. It can't
tell whether the order of things makes sense, or how a page sounds from start to
finish. Nobody has used dewcode with a screen reader yet, and that needs a
person. axe is in requirements-dev.txt, and no page of dewcode loads it.
"""

import json
from importlib.resources import files
from pathlib import Path

import pytest
from conftest import needs_python
from helpers import (
    PYTHON_START,
    add_cell,
    name_here,
    new_notebook,
    open_settings,
    press_in_page,
    run,
    set_code,
    shown,
    went_wrong_as_meant,
)
from mywork import (
    add_files,
    add_menu,
    item,
    lab,
    made,
    open_file,
    picture,
    row_menu,
    run_site,
    see_my_work,
    view,
    words,
)
from playwright.sync_api import expect

AXE = files("axe_playwright_python").joinpath("axe.min.js").read_text(encoding="utf-8")

# Every rule for WCAG 2.1 A and AA, and axe's own good practice, in the light
# look. The other looks differ in colour alone, so only those rules run again.
# High contrast is held to AAA.
EVERY_RULE = {"type": "tag", "values": ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]}
COLOUR = {"type": "rule", "values": ["color-contrast", "link-in-text-block"]}
STRONGER = {"type": "rule", "values": ["color-contrast-enhanced", "link-in-text-block"]}
LOOKS = [("light", "normal", EVERY_RULE), ("dark", "normal", COLOUR), ("light", "high", STRONGER), ("dark", "high", STRONGER)]

# What axe finds that is right as it is: the rule, where, and why.
RIGHT_AS_IT_IS = [
    ("label-content-name-mismatch", "[role=treeitem]", "a row of the column holds the rows inside it, and is called by its own name alone"),
    ("region", ".column-handle", "the column's edge stands between two landmarks, and says which one it moves"),
    ("region", "[role=menu]", "a menu is over the page while it is open, and gives the keyboard back to its button"),
    ("region", ".tip", "a tip is read with the control it describes, wherever it is on the page"),
    ("empty-table-header", ".output th", "pandas leaves the corner of a table empty, and what code makes is shown as it is"),
]

# The page inside a Web cell is the student's own, so frames are left out.
RUN_AXE = """async ([rules, right]) => {
  const { violations } = await axe.run({ runOnly: rules, iframes: false, resultTypes: ["violations"] });
  const allowed = (rule, at) => right.some(([id, where]) => id === rule && document.querySelector(at).matches(where));
  return violations.flatMap(({ id, nodes }) => nodes.filter((n) => !allowed(id, n.target[0]))
    .map((n) => `${id} at ${n.target[0]}\\n    ${n.html.slice(0, 200)}\\n    ${n.failureSummary.replace(/\\s+/g, " ")}`));
}"""


def faults(page, screen):
    """What axe finds on the page as it stands, in each look."""
    page.evaluate("(source) => { if (!window.axe) (0, eval)(source); }", AXE)
    found = []
    for theme, contrast, rules in LOOKS:
        page.emulate_media(color_scheme=theme, reduced_motion="reduce")
        page.evaluate("async (contrast) => (await import('/app/settings.js')).updateSettings({ contrast })", contrast)
        found += [f"{screen} ({theme}, {contrast} contrast): {fault}" for fault in page.evaluate(RUN_AXE, [rules, RIGHT_AS_IT_IS])]
    page.emulate_media(color_scheme="light", reduced_motion="reduce")
    for look in ("chalkboard", "paperback"):
        page.evaluate("async (look) => (await import('/app/settings.js')).updateSettings({ look, contrast: 'normal' })", look)
        found += [f"{screen} ({look}): {fault}" for fault in page.evaluate(RUN_AXE, [COLOUR, RIGHT_AS_IT_IS])]
    page.evaluate("async () => (await import('/app/settings.js')).updateSettings({ look: 'auto' })")
    return found


# ---------------------------------------------------------------- the screens
# Each walk goes from screen to screen in one page, naming each as it arrives.

SITE = b"""<link rel="stylesheet" href="look.css"><link rel="stylesheet" href="gone.css">
<h1 class="title">Hello</h1><script>console.log("hello"); wrong();</script>"""
LOOK = b"h1 { font-size: 40px; color: teal; }\n.tilte { margin: 0; }\n@media (max-width: 700px) { h1 { color: navy; } }\n"


def pages_about_dewcode(page):
    page.goto("")
    expect(page.locator("#intro .cm-content")).to_be_visible()
    yield "a first visit, with the Tour under it"
    for name in ("teach", "about", "reference"):
        page.goto(f"#/{name}")
        page.locator(f"[data-page={name}] h2").first.wait_for()
        yield name


def my_work(page):
    lab(page, ("marks.csv", b"name,mark\nAoife,71\n"), ("page.html", SITE), ("look.css", LOOK), ("notes.md", b"# Notes"), ("dot.png", picture(4, 4)))
    row_menu(page, "notes.md", "Delete")
    item(page, "Recently deleted").locator(".tree-row").click()
    yield "the column, with Recently deleted open"
    page.get_by_role("button", name="New notebook, folder or files").click()
    yield "the + menu"
    page.keyboard.press("Escape")
    row_menu(page, "Lab", "Move to…")
    yield "Move to"
    page.keyboard.press("Escape")
    row_menu(page, "Lab", "Rename")
    page.keyboard.type("a/b")
    page.keyboard.press("Enter")
    yield "a name that can't be used"
    page.keyboard.press("Escape")
    page.get_by_role("button", name="dewcode: the welcome page").click()
    yield "the welcome page, over a notebook"
    page.locator("#intro").get_by_role("button", name="Close").click()
    page.get_by_role("button", name="More for this notebook").click()
    page.get_by_role("menuitem", name="Download or share…").click()
    yield "Download or share"
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Keep in a folder…").click()
    yield "the guide to keeping work in a folder"
    page.keyboard.press("Escape")
    for action, window in (("start from an example", "Start from an example"), ("keys", "Keys"), ("give feedback", "Give feedback")):
        find_and_do(page, action)
        page.get_by_role("dialog", name=window).wait_for()
        yield f"the window {window}"
        page.keyboard.press("Escape")
    page.keyboard.press("Control+k")
    find = page.get_by_role("combobox", name="Find a notebook")
    for typed in ("", "lab", "zzzz"):
        find.fill(typed)
        yield f"Find, with {typed or 'nothing'} typed"
    find.fill("")
    page.keyboard.press("Escape")
    open_file(page, "marks.csv")
    yield "a file as a table"
    view(page, "Text")
    page.get_by_role("button", name="Reference").click()
    yield "a file as text, and the Reference beside it"
    open_file(page, "dot.png")
    yield "a picture"
    open_file(page, "page.html")
    yield "a page that waits for Run"
    run_site(page)
    expect(page.locator(".site-says")).to_contain_text("looks for .tilte")
    yield "a website, with what is missing from it"
    page.get_by_role("button", name="Point and change").click()
    press_in_page(made(page).get_by_role("heading"))
    page.get_by_role("tab", name="h1.title").wait_for()
    yield "the lines that one thing on the page comes from"
    open_file(page, "look.css")
    for size_or_colour in ("40px", "teal"):
        words(page, "look.css").locator(".knob", has_text=size_or_colour).click()
        page.get_by_role("slider").first.wait_for()
        yield f"a slider for {size_or_colour}"
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Laptop").click()
    yield "a website as a laptop shows it"
    add_menu(page, "New website")
    page.get_by_role("button", name="A small working page").wait_for()
    yield "a new website, with nothing in it"
    page.keyboard.type("<h1>Hi")
    page.locator(".site-tabs").get_by_role("tab", name="style.css").click()
    set_code(page, words(page, "style.css"), "h1 { color: teal; }")
    page.get_by_role("button", name="Add the line").wait_for()
    yield "a website with a line missing"
    went_wrong_as_meant(page, "wrong is not defined")
    page.set_viewport_size({"width": 390, "height": 800})
    yield "a narrow window"


def a_web_cell(page):
    new_notebook(page)
    cell = add_cell(page, "web", '<h1>Tides</h1>\n<p>High at 07:42</p>', "h1 { color: teal; }", 'console.log("hello"); fetch("tides.csv");')
    expect(cell.locator(".output .missing")).to_be_visible()
    yield "a Web cell with its page, and what is missing from it"
    cell.get_by_role("button", name="Point and change").click()
    press_in_page(cell.frame_locator("iframe.web-frame:not(.coming)").get_by_role("heading"))
    cell.get_by_role("tab", name="h1", exact=True).wait_for()
    yield "the lines of a Web cell that one thing on its page comes from"
    cell.get_by_role("button", name="Show on the Canvas", exact=True).click()
    page.get_by_role("button", name="Go to its cell").wait_for()
    yield "a Web cell's page on the Canvas"


CELLS = [
    ("markdown", "text", "# Marks\n\nSome *words*, a [link](https://example.org), `code` and $x^2$.\n\n| Name | Mark |\n|---|---|\n| Aoife | 71 |"),
    ("code", "python", "import pandas as pd\npd.DataFrame({'mark': [71]})  # a table"),
    ("code", "python", "from ipywidgets import interact\n\n@interact(n=(1, 5), colour=['red', 'blue'], word='hi', loud=False)\ndef show(n, colour, word, loud):\n    print(word * n)"),
    ("markdown", "sql", "```sql\nSELECT 'Aoife' AS name, 71 AS mark -- a table\n```"),
    ("markdown", "javascript", "```javascript\nconst total = [1, 2].length; // a comment\nconsole.log(`${total}`, true);\n```"),
    ("markdown", "web", "```html\n<h1 class=\"top\">Hello</h1>\n```"),
    ("code", "python", "open('marks.csv')"),  # an error, and last, as Run all stops at one
]
EVERY_KIND = json.dumps({"nbformat": 4, "nbformat_minor": 5, "metadata": {}, "cells": [
    {"cell_type": kind, "source": source, "metadata": {"dewcode": {"kind": language}}, **({"outputs": [], "execution_count": None} if kind == "code" else {})}
    for kind, language, source in CELLS]}).encode()


def a_notebook(page):
    new_notebook(page)
    page.locator("input[aria-label='Add files']").set_input_files({"name": "Every kind.ipynb", "mimeType": "application/json", "buffer": EVERY_KIND})
    expect(shown(page).locator(".cell")).to_have_count(len(CELLS))
    yield "each kind of cell, not run"
    page.get_by_role("button", name="Run all").click()
    expect(shown(page).locator(".output .error")).to_be_visible(timeout=PYTHON_START)
    page.locator(".bar-panel").get_by_role("button", name="Python", exact=True).click()
    page.locator(".py-shell .cm-content").click()
    page.keyboard.type("1 / 0")
    page.keyboard.press("Enter")
    page.locator(".py-shell .error").wait_for()
    yield "each kind of cell with its output, the names and the shell"
    open_settings(page)
    yield "Settings"
    shown(page).locator(".cell-prose").first.dblclick()
    page.locator(".bar-panel").get_by_role("button", name="Reference").click()
    page.locator(".panel summary").first.click()
    yield "words being written, and the Reference beside them"
    page.get_by_role("button", name="More for this cell").first.click()
    yield "a cell's menu"
    page.keyboard.press("Escape")
    canvas = page.locator(".bar-panel").get_by_role("button", name="Canvas")
    canvas.click()
    yield "a canvas with nothing drawn on it"
    page.locator("#panel").get_by_role("button", name="Insert").click()
    page.keyboard.press("Control+Enter")
    page.locator(".canvas-button").wait_for(timeout=PYTHON_START)
    page.locator(".canvas-button").click()
    yield "a turtle's drawing"
    run(page, add_cell(page, "python", "import turtle\nturtle.onkey(turtle.bye, 'q')\nturtle.listen()"))
    yield "a note under code that ends too soon to hear a key"
    add_cell(page, "python", "import turtle\nturtle.onkey(turtle.bye, 'q')\nturtle.listen()\nturtle.done()")
    page.keyboard.press("Control+Enter")
    expect(page.locator(".canvas-says")).to_have_text("Listening for keys")
    yield "a turtle that listens for keys"
    page.keyboard.press("q")
    expect(page.locator(".canvas-says")).to_have_text("")
    run(page, add_cell(page, "python", "def double(n):\n    print(n)\n    return n * 2"))
    stepped = run(page, add_cell(page, "python", "for size in [3, 4]:\n    size = double(size)"))
    stepped.get_by_role("button", name="Step through").click()
    for _ in range(3):
        page.keyboard.press("ArrowRight")
    expect(page.locator(".step-code")).to_be_visible()
    yield "stepping, in a function from another cell"
    page.keyboard.press("Escape")
    chart = run(page, add_cell(page, "python", "import matplotlib.pyplot as plt\nplt.plot([1, 2])\nprint('A chart')"))
    chart.locator(".picture-show").click()
    expect(chart.locator(".picture-show")).to_have_text("On the Canvas")
    yield "a chart on the canvas, and under its cell"
    chart.get_by_role("button", name="More for this cell").click()
    page.get_by_role("menuitem", name="Show output on the Canvas").click()
    expect(chart.locator(".canvas-stub")).to_have_text("The output is on the Canvas")
    yield "all that a cell shows on the canvas"
    add_files(page, [{"name": "ages.py", "mimeType": "text/x-python", "buffer": b"print(ages)"}])
    see_my_work(page)
    page.get_by_role("tree").get_by_text("ages.py").click()
    page.locator(".file-cell .run-button").click()
    page.locator(".file-cell .error").wait_for(timeout=PYTHON_START)
    yield "a .py file with an error under it"


@pytest.mark.parametrize("walk", [pages_about_dewcode, my_work, a_web_cell, pytest.param(a_notebook, marks=needs_python)])
def test_axe_finds_nothing_wrong_on_any_screen(page, walk):
    found = [fault for screen in walk(page) for fault in faults(page, screen)]
    assert not found, "\n".join(found)


# ---------------------------------------------------------------- the keyboard

def tab_to(page, control, most=12):
    """Press Tab until this control has the keyboard."""
    for _ in range(most):
        page.keyboard.press("Tab")
        if control.evaluate("(at) => at === document.activeElement"):
            return
    raise AssertionError(f"Tab was pressed {most} times and didn't reach {control}")


def find_and_do(page, words):
    page.keyboard.press("ControlOrMeta+k")
    page.keyboard.type(words)
    expect(page.locator(".find-action[aria-selected=true], .find-answer[aria-selected=true]")).to_be_visible()
    page.keyboard.press("Enter")


@needs_python
def test_a_notebook_is_made_run_and_downloaded_by_keyboard_alone(page):
    # On a slow connection, where the Tour hasn't come yet.
    page.add_init_script("const get = window.fetch; window.fetch = (what, ...how) => String(what).includes('tour.ipynb') ? new Promise(() => {}) : get(what, ...how);")
    page.goto("")
    expect(page.locator("#intro .cm-content")).to_be_visible()
    find_and_do(page, "new notebook")
    shown(page).locator(".starters").wait_for()
    expect(page.locator("#cells .cm-content")).to_be_focused()  # ready to be written in
    page.keyboard.type("print(6 * 7)")
    page.keyboard.press("Escape")  # Tab alone indents
    tab_to(page, page.get_by_role("button", name="Run", exact=True))
    page.keyboard.press("Enter")
    expect(shown(page).locator(".cell .output")).to_contain_text("42", timeout=PYTHON_START)
    find_and_do(page, "download")
    page.get_by_role("dialog").wait_for()
    with page.expect_download() as download:
        page.keyboard.press("Enter")
    assert "print(6 * 7)" in Path(download.value.path()).read_text(encoding="utf-8")


def test_a_cells_tools_show_on_hover_and_on_focus_and_tab_reaches_them(page):
    new_notebook(page)
    add_cell(page, "python", "x = 1")
    add_cell(page, "python", "y = 2")
    cell = shown(page).locator(".cell").first  # not the one being worked on
    tools = [cell.locator(".cell-grip"), cell.locator(".cell-kind"), cell.locator(".cell-more")]
    page.mouse.move(0, 0)
    page.emulate_media(reduced_motion="reduce")
    expect(tools[0]).to_have_css("opacity", "0")
    cell.hover()
    for tool in tools:
        expect(tool).to_have_css("opacity", "1")
    page.mouse.move(0, 0)
    name_here(page).focus()
    for tool in tools:
        tab_to(page, tool)
        expect(tool).to_have_css("opacity", "1")


def test_the_keyboard_is_never_dropped_at_the_top_of_the_page(page):
    page.goto("")
    page.keyboard.press("a")   # somebody can't wait for it to open
    expect(page.get_by_role("heading", name="Tour", exact=True)).to_be_visible()
    page.keyboard.press("Tab")
    expect(page.get_by_role("link", name="Skip to the page")).to_be_focused()
    page.keyboard.press("Enter")
    expect(page.locator("main")).to_be_focused()
    new_notebook(page)
    more = add_cell(page, "python", "x = 1").locator(".cell-more")
    add_cell(page, "text", "Some words")
    page.keyboard.press("Escape")  # finishes writing
    expect(shown(page).locator(".cell-prose")).to_be_focused()
    # A menu, a window, Find and the panel each go back to where they were opened.
    for opened in ("Enter", "ControlOrMeta+k"):
        more.focus()
        page.keyboard.press(opened)
        expect(more).not_to_be_focused()
        page.keyboard.press("Escape")
        expect(more).to_be_focused()
    find_and_do(page, "download")
    page.get_by_role("dialog").wait_for()
    page.keyboard.press("Escape")
    expect(more).to_be_focused()
    settings = page.locator(".bar").get_by_role("button", name="Settings")
    settings.focus()
    page.keyboard.press("Enter")
    expect(page.locator("#panel")).to_be_focused()
    tab_to(page, page.get_by_label("Find a setting"))
    page.keyboard.press("Escape")
    expect(page.locator("#panel")).to_be_hidden()
    expect(settings).to_be_focused()
    # What was pressed goes with the cell, and the next cell is there.
    more.focus()
    page.keyboard.press("Enter")
    page.keyboard.press("ArrowUp")
    page.keyboard.press("Enter")
    expect(shown(page).locator(".cell")).to_have_count(1)
    expect(shown(page).locator(".cell .cell-more")).to_be_focused()
