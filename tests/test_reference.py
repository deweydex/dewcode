"""The Reference: its notes are well formed and their examples run; the sidebar
tab opens on the right language, finds, and inserts; the colour picker; the
page of its own. Also text cells, which now open only from their Edit button."""

import json
import re
import shutil
import sqlite3
import subprocess
from pathlib import Path

import pytest
from conftest import needs_python
from helpers import PYTHON_START, add_cell, new_notebook, output, run
from playwright.sync_api import expect

REFERENCE = Path(__file__).resolve().parent.parent / "reference"
FILES = {"python": "python.md", "sql": "sql.md", "javascript": "javascript.md", "web": "web.md"}
LANGS = {"python", "sql", "javascript", "html", "css"}


def parse(name):
    """The same shape app/reference.js reads: sections, entries, examples."""
    sections, fence, entry = [], None, None
    for line in (REFERENCE / name).read_text(encoding="utf-8").splitlines():
        if fence is not None:
            if line.strip() == "```":
                entry["examples"].append(fence)
                fence = None
            else:
                fence["lines"].append(line)
            continue
        if line.startswith("## "):
            sections.append({"title": line[3:].strip(), "entries": []})
        elif line.startswith("### "):
            entry = {"title": line[4:].strip(), "examples": [], "tool": None}
            sections[-1]["entries"].append(entry)
        elif m := re.match(r"^```(\w+)\s*(.*)$", line):
            fence = {"lang": m[1], "flags": m[2].split(), "lines": []}
        elif m := re.match(r"^::([\w-]+)\s*$", line):
            entry["tool"] = m[1]
    assert fence is None, f"{name}: a code fence is never closed"
    return sections


def examples(name, *langs):
    return [(e["title"], x) for s in parse(name) for e in s["entries"] for x in e["examples"] if x["lang"] in langs]


@pytest.mark.parametrize("name", FILES.values())
def test_every_entry_has_one_example_or_a_tool_in_a_known_language(name):
    sections = parse(name)
    assert sections
    for section in sections:
        assert section["entries"], f"{name}: {section['title']} has no entries"
        for entry in section["entries"]:
            langs = [x["lang"] for x in entry["examples"]]
            # One example, or in HTML & CSS a page's HTML and the JavaScript that drives it.
            pair = name == "web.md" and langs == ["html", "javascript"]
            assert pair or len(langs) + (entry["tool"] is not None) == 1, f"{name}: {entry['title']}"
            for x in entry["examples"]:
                assert x["lang"] in LANGS, f"{name}: {entry['title']} is in {x['lang']}"
                assert set(x["flags"]) <= {"norun"}
            assert entry["tool"] in (None, "colour-picker")


def test_the_sql_examples_run_each_on_a_new_database():
    for title, x in examples("sql.md", "sql"):
        db = sqlite3.connect(":memory:")
        try:
            db.executescript("\n".join(x["lines"]))
        except sqlite3.Error as exc:
            pytest.fail(f"{title}: {exc}")


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node to run the JavaScript examples")
def test_the_javascript_examples_run():
    for title, x in examples("javascript.md", "javascript"):
        # Each in a block of its own, as each cell keeps its let and const.
        done = subprocess.run(["node", "-e", "{\n" + "\n".join(x["lines"]) + "\n}"], capture_output=True, text=True, timeout=20)
        assert done.returncode == 0, f"{title}: {done.stderr}"


@needs_python
def test_the_python_examples_run(page):
    runnable = [[title, "\n".join(x["lines"])]
                for name in ("python.md", "sql.md")
                for title, x in examples(name, "python") if "norun" not in x["flags"]]
    assert len(runnable) > 30
    new_notebook(page)
    code = (
        "import json, matplotlib.pyplot as plt\n"
        f"examples = json.loads({json.dumps(json.dumps(runnable))})\n"
        "failed = []\n"
        "for title, source in examples:\n"
        "    space = {'__name__': '__main__', 'db': db, 'display': display}\n"
        "    try:\n"
        "        exec(source, space)\n"
        "    except Exception as exc:\n"
        "        failed.append(f'{title}: {type(exc).__name__}: {exc}')\n"
        "    plt.close('all')\n"
        "print('FAILED', failed)\n"
    )
    cell = run(page, add_cell(page, "python", code), timeout=PYTHON_START)
    assert "FAILED []" in output(cell), output(cell)


def open_reference(page):
    if not page.locator(".sidebar").is_visible():
        page.get_by_role("button", name="Reference", exact=True).click()
    else:
        page.get_by_role("tab", name="Reference").click()
    page.wait_for_selector(".ref-section")


def open_topic(page, title):
    """Opens a topic of the Reference by its name, and gives it."""
    topic = page.locator(".ref-entry:visible", has=page.locator("h4", has_text=re.compile(f"^{re.escape(title)}$")))
    topic.locator("summary").click()
    return topic


def test_the_reference_opens_on_the_current_cells_language_and_finds(page):
    new_notebook(page)
    add_cell(page, "sql", "SELECT 1;")
    open_reference(page)
    expect(page.locator(".ref-languages [aria-pressed=true]")).to_have_text("SQL")
    search = page.get_by_role("searchbox", name="Find in the SQL reference")
    search.fill("join")
    shown = page.locator(".ref-entry:visible")
    expect(shown.first).to_be_visible()
    for i in range(shown.count()):
        assert "join" in shown.nth(i).text_content().lower()
    search.fill("nothing has this word")
    expect(page.locator(".ref-none")).to_be_visible()
    search.fill("")
    # Once the reader picks a language it stays, whatever cell they are in.
    page.locator(".ref-languages button", has_text="JavaScript").click()
    page.get_by_role("tab", name="Settings").click()
    page.get_by_role("tab", name="Reference").click()
    expect(page.locator(".ref-languages [aria-pressed=true]")).to_have_text("JavaScript")


def test_insert_puts_an_example_in_the_current_cell_or_a_new_one(page):
    new_notebook(page)
    cell = add_cell(page, "python", "x = 1")
    open_reference(page)
    open_topic(page, "print()").get_by_role("button", name="Insert this example").click()
    editor = cell.locator(".cm-content")
    expect(editor).to_contain_text('x = 1name = "Aoife"print("Hello", name)', use_inner_text=False)
    assert page.locator(".cell").count() == 1

    # A CSS example while a Python cell is current makes a Web cell below.
    page.locator(".ref-languages button", has_text="HTML & CSS").click()
    open_topic(page, "Colour and background").get_by_role("button", name="Insert this example").click()
    expect(page.locator(".cell")).to_have_count(2)
    web = page.locator(".cell").nth(1)
    assert web.get_attribute("data-kind") == "web"
    expect(web.locator(".cell-kind")).to_have_text("Web")
    css = web.locator(".cm-content").nth(1)
    expect(css).not_to_be_empty()

    # The colour picker's hex goes into that cell's CSS, at the cursor.
    open_topic(page, "Picking a colour")
    page.locator(".colour-typed").fill("teal")
    page.get_by_role("button", name="Insert the hex code").click()
    expect(css).to_contain_text("#008080")
    expect(page.locator(".cell")).to_have_count(2)


def test_the_colour_picker_gives_each_form_and_the_nearest_name(page):
    page.goto("#/reference")
    page.locator(".ref-languages button", has_text="HTML & CSS").click()
    open_topic(page, "Picking a colour")
    typed = page.locator(".colour-typed")
    typed.fill("#2a7f62")
    forms = page.locator(".colour-forms")
    expect(forms).to_contain_text("rgb(42, 127, 98)")
    expect(forms).to_contain_text("hsl(160, 50%, 33%)")
    expect(forms).to_contain_text("Nearest name")
    expect(page.locator(".colour-sample")).to_contain_text("White text reads best")
    page.get_by_role("button", name="Copy the rgb() form").click()
    expect(page.locator(".toast")).to_have_text("Copied rgb(42, 127, 98)")
    assert page.evaluate("navigator.clipboard.readText()") == "rgb(42, 127, 98)"
    typed.fill("rebeccapurple")
    expect(forms).to_contain_text("#663399")
    typed.fill("not a colour")
    expect(typed).to_have_attribute("aria-invalid", "true")
    expect(forms).to_contain_text("#663399")


def test_the_reference_page_shows_every_language_with_copy_but_no_insert(page):
    page.goto("#/reference")
    for ref_id, label in (("python", "Python"), ("sql", "SQL"), ("javascript", "JavaScript"), ("web", "HTML & CSS")):
        page.locator(".ref-languages button", has_text=label).click()
        sections = parse(FILES[ref_id])
        expect(page.locator(".ref-section")).to_have_count(len(sections))
        # Every topic's name is in view, under its section's name.
        expect(page.locator(".ref-entry summary h4")).to_have_count(sum(len(s["entries"]) for s in sections))
        # Every example is coloured as a cell would colour it.
        assert page.locator(".ref-code span[class^=tok-]").count() > 10
    # Closed topics hide their buttons from roles, so count them as elements.
    assert page.locator("button[aria-label='Insert this example']").count() == 0
    assert page.locator("button[aria-label='Copy this example']").count() > 0


def test_a_text_cell_opens_only_from_its_edit_button(page):
    new_notebook(page)
    cell = add_cell(page, "text", "# Notes\n\nWords to point at.")
    button = cell.locator(".text-toggle")
    expect(button).to_have_text("Display")
    button.click()
    expect(cell).to_have_class(re.compile(r"\brendered\b"))
    expect(button).to_have_text("Edit")
    expect(cell.locator(".cell-prose")).to_be_focused()

    # Clicking the words selects them; the cell stays written out.
    words = cell.locator(".cell-prose p").bounding_box()
    page.mouse.move(words["x"] + 2, words["y"] + words["height"] / 2)
    page.mouse.down()
    page.mouse.move(words["x"] + 80, words["y"] + words["height"] / 2, steps=5)
    page.mouse.up()
    expect(cell).to_have_class(re.compile(r"\brendered\b"))
    assert page.evaluate("getSelection().toString()").startswith("Words")

    button.click()
    expect(cell).not_to_have_class(re.compile(r"\brendered\b"))
    expect(button).to_have_text("Display")
    expect(cell.locator(".cm-content")).to_be_focused()

    # From the keyboard, Enter on the words opens them too.
    page.keyboard.press("Escape")
    cell.locator(".cell-prose").focus()
    page.keyboard.press("Enter")
    expect(cell.locator(".cm-content")).to_be_focused()


def test_searching_puts_the_section_named_first_then_the_topics_named(page):
    page.goto("#/reference")
    search = page.get_by_role("searchbox", name="Find in the Python reference")
    search.fill("list")
    groups = page.locator(".ref-results .ref-section h3")
    # The section called Lists, whole, before anything that only mentions lists.
    expect(groups.first).to_have_text("Lists")
    expect(page.locator(".ref-named .ref-entry")).to_have_count(4)
    expect(groups.nth(1)).to_have_text("Also with \u201clist\u201d")
    # Of the rest, a topic named for it comes before one that only says it,
    # each with its section's name.
    first = page.locator(".ref-also .ref-entry").first
    expect(first.locator("h4")).to_have_text("for over a list")
    expect(first.locator(".ref-where")).to_have_text("Loops")
    # A topic found only in its example's code shows only when nothing else is:
    # nearly every example says print().
    search.fill("print")
    expect(page.locator(".ref-results .ref-entry h4").first).to_have_text("print()")
    assert page.locator(".ref-results .ref-entry").count() < 6
    # A word is found where a word starts: "list" is not in "enlist".
    search.fill("ist")
    expect(page.locator(".ref-none")).to_be_visible()
    # Enter opens the first topic found; clearing the search keeps it open, in its place.
    search.fill("sorting")
    search.press("Enter")
    topic = page.locator(".ref-entry[open]")
    expect(topic.locator("summary")).to_be_focused()
    search.fill("")
    expect(page.locator(".ref-index")).to_be_visible()
    expect(page.locator(".ref-index .ref-entry[open] h4")).to_have_text("Sorting")
    assert page.errors == []
