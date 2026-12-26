"""The notebook: every kind of cell, saving, keeping a copy, the panel."""

import json
from pathlib import Path

import pytest
from conftest import needs_python
from helpers import (
    PYTHON_START,
    add_cell,
    download_as,
    name_here,
    new_notebook,
    output,
    rename_here,
    restart_python,
    run,
    set_code,
    shown,
)
from mywork import add_files, item, row_menu, tree
from playwright.sync_api import expect


@needs_python
def test_python_cells_share_names_until_python_starts_again(page):
    new_notebook(page)
    first = run(page, add_cell(page, "python", 'print("hello")\nx = 41'))
    second = run(page, add_cell(page, "python", "x + 1"))
    assert output(first).strip() == "hello"
    assert output(second).strip() == "42"     # the last line shows itself
    expect(page.locator("#cells .cell-count")).to_have_text(["[1]", "[2]"])
    run(page, add_cell(page, "python", "x = 100"))
    page.locator(".bar-panel").get_by_role("button", name="Python", exact=True).click()
    page.get_by_role("button", name="Restart and run all").click()
    expect(page.locator("#cells .cell-count").last).to_have_text("[3]", timeout=PYTHON_START)
    expect(second.locator(".output")).to_have_text("42")     # x was 41 again, not 100


@needs_python
def test_a_notebook_keeps_its_names_behind_a_page_about_dewcode_and_one_other_notebook(page):
    def named(name):
        new_notebook(page)
        rename_here(page, name)
        run(page, add_cell(page, "python", f"here = '{name}'"))

    def says(code):
        return output(run(page, add_cell(page, "python", code))).strip()

    def back_to(name):
        tree(page).get_by_role("link", name=name, exact=True).click()
        expect(name_here(page)).to_have_value(name)

    named("One")
    loop = add_cell(page, "python", "import time\nfor n in range(30):\n    print(n)\n    time.sleep(0.1)")
    loop.locator(".run-button").click()
    expect(loop.locator(".output")).to_contain_text("1")
    page.goto("#/reference")
    page.get_by_role("link", name="Back to my notebook").click()
    expect(loop.locator(".output")).to_contain_text("29")    # it went on running meanwhile
    assert says("here") == "'One'"
    # Each of two notebooks has its own, and looking something up between them ends neither.
    named("Two")
    page.goto("#/about")
    back_to("One")
    assert says("here") == "'One'"
    back_to("Two")
    assert says("here") == "'Two'"
    # A third takes the place of the one left longest ago.
    named("Three")
    back_to("Two")
    assert says("here") == "'Two'"
    back_to("One")
    assert "NameError" in says("here")
    # Deleted while it waits, a notebook is not there to go back to.
    row_menu(page, "Two", "Delete")
    page.goto("#/about")
    page.get_by_role("link", name="Back to my notebook").click()
    expect(name_here(page)).to_have_value("One")
    expect(page.locator(".workbench")).to_have_count(1)


@needs_python
def test_names_are_suggested_and_listed_and_not_in_the_way(page):
    new_notebook(page)
    run(page, add_cell(page, "python", "import pandas as pd\nscores = pd.DataFrame({'a': [1, 2, 3]})\ntotal = 41"))
    # In Python's panel, the student's own names, and not what they imported.
    page.locator(".bar-panel").get_by_role("button", name="Python", exact=True).click()
    rows = page.locator(".var-table tr")
    expect(rows.filter(has_text="scores")).to_contain_text("3 rows, 1 column:")
    expect(rows.filter(has_text="total")).to_contain_text("41")
    assert "pd" not in [row.split()[0] for row in rows.all_inner_texts() if row.strip()]
    page.locator(".bar-panel").get_by_role("button", name="Python", exact=True).click()
    code = add_cell(page, "python", "").locator(".cm-content")
    offered = page.locator(".cm-tooltip-autocomplete li")
    code.click()
    page.keyboard.type("tot")
    expect(offered.first).to_have_text("total")
    # Typed in full, there is nothing to take, so Enter is a new line.
    page.keyboard.type("al")
    expect(offered).to_have_count(0)
    page.keyboard.press("Enter")
    page.keyboard.type("tot")
    expect(offered.first).to_have_text("total")
    page.keyboard.press("Escape")
    assert code.inner_text().split() == ["total", "tot"]
    # Asked for while Python is busy, a list doesn't open over what the reader goes on to.
    busy = add_cell(page, "python", "import time\ntime.sleep(2)")
    busy.locator(".run-button").click()
    code.click()
    page.keyboard.press("End")
    page.keyboard.type("a")
    name_here(page).click()
    expect(busy.locator(".cell-count")).to_have_text("[2]", timeout=30_000)
    page.wait_for_timeout(300)
    expect(offered).to_have_count(0)


@needs_python
def test_tables_plots_and_what_display_is_given_are_drawn(page):
    new_notebook(page)

    def shown(code):
        return run(page, add_cell(page, "python", code)).locator(".output")

    expect(shown("import pandas as pd\npd.DataFrame({'a': [1, 2], 'b': [3, 4]})").locator("table")).to_have_count(1)
    expect(shown("import matplotlib.pyplot as plt\nplt.plot([1, 2, 3]);").locator("img")).to_have_count(1)
    expect(shown("plt.plot([1]); plt.show()\nplt.plot([2]);").locator("img")).to_have_count(2)
    given = shown("from IPython.display import HTML, Markdown, Math\ndisplay(HTML('<b id=\"bold\">bold</b>'))\n"
                  "display(Markdown('# Title'))\nMath(r'\\frac{1}{2}')")
    expect(given.locator("b#bold")).to_have_text("bold")
    expect(given.locator("h1")).to_have_text("Title")
    expect(given.locator(".katex")).to_have_count(1)
    expect(given).not_to_contain_text("Math(")


@needs_python
def test_an_error_shows_only_the_students_lines_and_a_hint(page):
    new_notebook(page)
    cell = add_cell(page, "python", "def area(r):\n    return 3.14 * radius ** 2\n\narea(2)")
    run(page, cell)
    text = output(cell)
    assert "NameError" in text
    assert "<cell 1>" in text and "line 2" in text
    assert "pyodide" not in text.lower() and "dewcode_runtime" not in text
    assert "doesn't know the name 'radius'" in cell.locator(".hint").inner_text()
    assert "failed" in cell.get_attribute("class")


@needs_python
def test_sql_cells_share_one_database_with_python(page):
    new_notebook(page)
    sql = add_cell(page, "sql", "CREATE TABLE t (n INTEGER, word TEXT);\nINSERT INTO t VALUES (1, 'one'), (2, 'two');\nSELECT * FROM t ORDER BY n;")
    run(page, sql)
    assert sql.locator(".output th").all_inner_texts() == ["n", "word"]
    expect(sql.locator(".output tbody tr")).to_have_count(2)
    py = add_cell(page, "python", "db.execute('SELECT COUNT(*) FROM t').fetchone()[0]")
    run(page, py)
    assert output(py).strip() == "2"
    missing = add_cell(page, "sql", "SELECT * FROM pupils;")
    run(page, missing)
    assert "no such table" in output(missing)
    assert "doesn't exist yet" in missing.locator(".hint").inner_text()


@needs_python
def test_a_running_cell_prints_asks_and_stops(page):
    new_notebook(page)
    run(page, add_cell(page, "python", "kept = 'still here'"))
    # What it prints shows as it goes, and what it asks is answered under it.
    cell = add_cell(page, "python", "import time\nfor i in range(3):\n    print('tick', i)\n    time.sleep(0.6)\n"
                                    "name = input('Name? ')\nprint('Hello', name)")
    cell.locator(".run-button").click()
    expect(cell.locator(".output")).to_contain_text("tick 0")
    assert "tick 2" not in output(cell)
    field = cell.locator(".input-row input")
    field.fill("Saoirse")
    field.press("Enter")
    expect(cell.locator(".output")).to_contain_text("Hello Saoirse")
    assert "Name? Saoirse" in output(cell)
    # Stop ends an endless loop.
    stop = page.get_by_role("button", name="Stop")
    loop = add_cell(page, "python", "print('begun')\nwhile True:\n    pass")
    loop.locator(".run-button").click()
    expect(loop.locator(".output")).to_contain_text("begun")
    stop.click()
    expect(loop.locator(".output .error")).to_contain_text("Stopped", timeout=15_000)
    # Stop can come before the cell's code has begun, while its imports are
    # still being found; it must wait for the code, not be lost on the way.
    for _ in range(3):
        loop = add_cell(page, "python", "import json\nwhile True:\n    pass")
        loop.locator(".run-button").click()
        stop.click()
        expect(loop.locator(".cell-count")).not_to_have_text("", timeout=15_000)
    # Python still has its names.
    assert "still here" in output(run(page, add_cell(page, "python", "kept")))


@needs_python
@pytest.mark.parametrize(("kind", "code"), [
    ("python", "n = 0\nwhile True:\n    n += 1\n    print('line', n)"),
    ("python", "import sys\nwhile True:\n    print()\n    print('oh', file=sys.stderr)"),
    ("javascript", "let n = 0;\nwhile (true) console.log('line', ++n);"),
])
def test_a_loop_that_prints_for_ever_can_be_stopped(page, kind, code):
    new_notebook(page)
    cell = add_cell(page, kind, code)
    cell.locator(".run-button").click()
    said = cell.locator(".output .note")
    expect(said).to_contain_text("If it isn't meant to go on, press Stop.", timeout=30_000)
    page.get_by_role("button", name="Stop").click(timeout=3_000)
    expect(cell.locator(".output .error")).to_contain_text("Stopped", timeout=5_000)
    assert cell.locator(".output").evaluate("(box) => box.scrollHeight > box.clientHeight && box.scrollTop + box.clientHeight >= box.scrollHeight - 1")   # at its foot
    assert len(output(cell)) < 150_000


@needs_python
def test_a_great_deal_of_printing_keeps_its_beginning_and_its_end(page):
    new_notebook(page)
    cell = run(page, add_cell(page, "python", "for n in range(40_000): print('line', n)\nprint('done')\n1 / 0"))
    expect(cell.locator(".output .stream")).to_have_count(2)
    first, last = cell.locator(".output .stream").all_inner_texts()
    assert first.startswith("line 0\nline 1\n")
    lines = last.splitlines()
    assert lines[-2:] == ["line 39999", "done"]
    assert all(line.startswith("line ") for line in lines[:-1])   # begins with a whole one
    expect(cell.locator(".output > *").last).to_contain_text("ZeroDivisionError")
    # The next run has all of its own, and one value has its limit too.
    set_code(page, cell.locator(".cm-content"), "print('few')\nlist(range(100_000))")
    run(page, cell)
    expect(cell.locator(".output .stream")).to_have_text("few\n")
    expect(cell.locator(".output .result")).to_contain_text("… and 588,890 more characters")


@needs_python
def test_the_newest_lines_go_on_moving_and_input_leaves_them_where_they_are(page):
    new_notebook(page)
    cell = add_cell(page, "python", "n = 0\ndef on():\n    global n\n    for _ in range(400_000):\n        n += 1\n        print('line', n)\non()\nname = input('Name? ')\non()")
    cell.locator(".run-button").click()
    newest = cell.locator('.output [data-end="moving"]')
    seen = {newest.text_content(timeout=15_000) for _ in range(2) if not page.wait_for_timeout(500)}
    assert len(seen) == 2
    field = cell.locator(".input-row input")
    field.fill("Ada", timeout=30_000)
    expect(newest).to_have_count(0)
    field.press("Enter")
    expect(cell.locator(".cell-count")).not_to_have_text("", timeout=30_000)
    _, before, after = cell.locator(".output .stream").all_inner_texts()
    assert before.endswith("line 400000\nName? Ada\n")
    assert after.endswith("line 800000\n")


@needs_python
def test_settings_says_what_happens_to_code_that_prints_without_end(page):
    new_notebook(page)
    loops = [add_cell(page, "python", "while True: print('again')"), add_cell(page, "javascript", "while (true) console.log('again');")]
    page.locator(".bar").get_by_role("button", name="Settings").click()
    choice = page.get_by_label("Endless printing")
    choice.select_option("Stop the code")
    for loop in loops:
        loop.locator(".run-button").click()
        expect(loop.locator(".output .note")).to_contain_text("so dewcode stopped it", timeout=15_000)
        expect(loop.locator(".output .error")).to_contain_text("Stopped")
        expect(page.locator(".stop")).to_be_hidden()
    choice.select_option("Show only the beginning")
    for loop in loops:
        loop.locator(".run-button").click()
        expect(loop.locator(".output .note")).to_contain_text("The rest isn't shown", timeout=15_000)
        page.get_by_role("button", name="Stop").click()
        expect(loop.locator(".output .error")).to_contain_text("Stopped")
        expect(loop.locator(".output .stream")).to_have_count(1)


@needs_python
def test_stop_ends_code_that_is_sleeping(page):
    new_notebook(page)
    run(page, add_cell(page, "python", "import time\nkept = 7"))
    stop = page.get_by_role("button", name="Stop")
    cell = add_cell(page, "python", "")
    # One long sleep, one short sleep after another, and a sleep inside a try.
    for code in ("time.sleep(60)", "while True:\n    print('.', end='')\n    time.sleep(0.02)",
                 "while True:\n    try:\n        time.sleep(0.5)\n    except Exception:\n        pass"):
        set_code(page, cell.locator(".cm-content"), "print('begun')\n" + code)
        cell.locator(".run-button").click()
        expect(cell.locator(".output")).to_contain_text("begun")   # printed before the wait is over
        page.wait_for_timeout(300)
        stop.click()
        expect(cell.locator(".output .error")).to_have_text("Stopped.", timeout=1500)
        expect(stop).to_be_hidden()
        assert "ignored" not in output(cell)
    # It is the same Python, and a sleep nobody stops is as long as it says.
    # monotonic(), because the computer may put the clock behind time() right meanwhile.
    set_code(page, cell.locator(".cm-content"), "began = time.monotonic()\ntime.sleep(0.5)\nprint(kept, 0.5 <= time.monotonic() - began < 0.9)")
    assert output(run(page, cell)).strip() == "7 True"


@needs_python
def test_python_that_cannot_load_is_explained_and_run_tries_again(page, tmp_path):
    # A school's network can block the site Python comes from.
    page.context.route("**/pyodide/**", lambda route: route.abort())
    ran = {"cell_type": "code", "execution_count": 3, "metadata": {}, "source": "print('hello')",
           "outputs": [{"output_type": "stream", "name": "stdout", "text": "from last week\n"}]}
    path = tmp_path / "Lab.ipynb"
    path.write_text(json.dumps({"nbformat": 4, "nbformat_minor": 5, "metadata": {}, "cells": [ran]}))
    new_notebook(page)
    add_files(page, [str(path)])
    cell = shown(page).locator(".cell")
    expect(cell.locator(".output")).to_have_text("from last week")
    for press in ("Run", "Run all"):
        page.locator("#main, .bar").get_by_role("button", name=press, exact=True).first.click()
        expect(cell.locator(".output")).to_contain_text("Python could not start")
        expect(cell.locator(".output")).to_contain_text("from last week")   # what it showed is not lost
        expect(cell.locator(".cell-count")).to_have_text("[3]")
        expect(page.locator(".stop")).to_be_hidden()
    page.reload()
    expect(cell.locator(".output")).to_have_text("from last week")
    # Once it can be reached, Run is all it takes.
    cell.locator(".run-button").click()
    expect(cell.locator(".output")).to_contain_text("Python could not start")
    page.context.unroute("**/pyodide/**")
    run(page, cell)
    assert output(cell).strip() == "hello"


def test_stop_pressed_before_python_has_started_takes_the_run_back(page):
    page.context.route("**/pyodide/**", lambda route: None)   # asked for, and never answered
    new_notebook(page)
    cell = add_cell(page, "python", "print('hello')")
    cell.locator(".run-button").click()
    page.get_by_role("button", name="Stop").click()
    expect(page.get_by_role("button", name="Run all")).to_be_visible()
    expect(cell.locator(".run-state")).to_have_text("Not run yet")
    assert output(cell) == ""


@needs_python
def test_a_cell_running_as_python_restarts_says_so_and_takes_no_number(page):
    new_notebook(page)
    loop = add_cell(page, "python", "print('begun')\nwhile True:\n    pass")
    loop.locator(".run-button").click()
    expect(loop.locator(".output")).to_contain_text("begun", timeout=PYTHON_START)
    restart_python(page)
    expect(loop.locator(".output .error")).to_contain_text("Stopped")
    expect(loop.locator(".output")).to_contain_text("begun")
    expect(loop.locator(".cell-count")).to_have_text("")
    after = run(page, add_cell(page, "python", "1 + 1"))
    expect(after.locator(".cell-count")).to_have_text("[1]")


@needs_python
def test_what_ran_before_python_restarted_says_so_until_it_runs_again(page):
    new_notebook(page)
    python = run(page, add_cell(page, "python", "a = 1"))
    sql = run(page, add_cell(page, "sql", "select 1"))
    script = run(page, add_cell(page, "javascript", "1 + 1"))
    restart_python(page)
    said = "Python has restarted since this ran"
    expect(python.locator(".run-state")).to_have_text(said)
    expect(sql.locator(".run-state")).to_have_text(said)
    expect(script.locator(".run-state")).not_to_have_text(said)   # JavaScript has its names still
    # Changed as well, it says that, which is the student's own doing.
    sql.locator(".cm-content").click()
    page.keyboard.type(" ")
    expect(sql.locator(".run-state")).to_have_text("Changed since it ran")
    python.locator(".run-button").click()
    expect(python).to_have_attribute("data-state", "ran", timeout=PYTHON_START)


def test_javascript_cells_keep_var_names_and_cannot_reach_the_page(page):
    new_notebook(page)
    first = add_cell(page, "javascript", "var n = 20;\nconsole.log('set');\nn + 1")
    run(page, first, timeout=10000)
    assert output(first).split() == ["set", "21"]
    second = add_cell(page, "javascript", "n * 2")
    run(page, second, timeout=10000)
    assert output(second).strip() == "40"
    # Names dewcode uses itself, and window's, are the student's to use.
    own = run(page, add_cell(page, "javascript", "var show = 1, send = 2;\nwindow.score = show + send;\nscore"), timeout=10000)
    assert output(own).strip() == "3"
    snoop = run(page, add_cell(page, "javascript", "document.title"), timeout=10000)
    assert "Error" in output(snoop) and "JavaScript tab of a Web cell" in output(snoop)
    storage = run(page, add_cell(page, "javascript", "new Promise((yes, no) => { const r = indexedDB.open('dewcode'); r.onsuccess = () => yes('opened'); r.onerror = no; })"), timeout=10000)
    assert "Error" in output(storage) and "opened" not in output(storage)


def test_stop_ends_a_javascript_cell_that_would_never_end(page):
    page.goto("#/tour")
    expect(name_here(page)).to_have_value("Tour")
    new_notebook(page)   # with the Tour waiting behind it, JavaScript and all
    for endless in ("new Promise(() => {})", "while (true) {}"):
        run(page, add_cell(page, "javascript", "var n = 20"), timeout=10000)
        cell = add_cell(page, "javascript", f"console.log('begun');\n{endless}")
        cell.locator(".run-button").click()
        page.get_by_role("button", name="Stop").click()
        expect(page.get_by_role("button", name="Run all")).to_be_visible()
        expect(cell.locator(".output .error")).to_contain_text("Stopped")
        # JavaScript is there again, without the names it had.
        assert output(run(page, add_cell(page, "javascript", "typeof n"), timeout=10000)).strip() == "undefined"


def test_run_all_misses_no_cell_when_one_is_deleted_meanwhile(page):
    new_notebook(page)
    for code in ("'one'", "new Promise((done) => setTimeout(() => done('two'), 2000))", "'three'", "'four'"):
        add_cell(page, "javascript", code)
    page.get_by_role("button", name="Run all").click()
    first = shown(page).locator(".cell").first
    expect(first.locator(".cell-count")).to_have_text("[1]")
    first.get_by_role("button", name="More for this cell").click()
    page.get_by_role("menuitem", name="Delete").click()
    expect(shown(page).locator(".cell .output")).to_have_text(["two", "three", "four"])


def test_a_cell_that_ran_in_another_program_says_when_it_has_changed(page, tmp_path):
    ran = {"cell_type": "code", "execution_count": 3, "metadata": {}, "source": "1 + 1", "outputs": []}
    path = tmp_path / "From Jupyter.ipynb"
    path.write_text(json.dumps({"nbformat": 4, "nbformat_minor": 5, "metadata": {}, "cells": [ran]}))
    new_notebook(page)
    add_files(page, [str(path)])
    cell = shown(page).locator(".cell")
    expect(cell.locator(".cell-count")).to_have_text("[3]")
    cell.locator(".cm-content").click()
    page.keyboard.type("0")
    expect(cell.locator(".run-state")).to_have_text("Changed since it ran")


def test_the_html_copy_shows_the_notebook_runs_nothing_and_links_back(page, tmp_path):
    new_notebook(page)
    rename_here(page, "Snapshot")
    add_cell(page, "text", "## Results\n\nWhat the cells gave: $e^{i\\pi} + 1 = 0$.")
    js = add_cell(page, "javascript", "var total = 2 + 3;\ntotal")
    run(page, js)
    add_cell(page, "web", "<p class='hi'>hello</p>", css=".hi { color: red; }")
    download = download_as(page, "(.html)")
    path = tmp_path / "copy.html"
    download.save_as(path)
    assert download.suggested_filename == "Snapshot.html"
    text = path.read_text()
    assert "<script" not in text.lower()  # nothing in it runs
    assert "Content-Security-Policy" in text
    assert "<math" in text and "katex.css" not in text  # maths a browser draws by itself

    page.goto(path.as_uri())
    expect(page.get_by_role("heading", name="Snapshot")).to_be_visible()
    expect(page.get_by_role("heading", name="Results")).to_be_visible()
    expect(page.locator(".cell[data-kind=javascript] .output")).to_have_text("5")
    expect(page.locator(".cell[data-kind=javascript] .tok-keyword").first).to_have_text("var")
    expect(page.locator(".cell .kind")).to_have_text(["Text", "JavaScript", "Web"])
    assert page.locator(".cell[data-kind=web] iframe").get_attribute("sandbox") == ""
    page.get_by_role("link", name="Open in dewcode to run it").click()
    page.wait_for_selector(".cell")
    expect(name_here(page)).to_have_value("Snapshot")
    expect(shown(page).locator(".cell")).to_have_count(3)


def shared_notebook(page):
    """A notebook called Shared one, opened from its link as somebody else would:
    the notebook it was made from is deleted first. Deleting it opens the Tour,
    which can be waiting behind, hidden. Returns the link."""
    new_notebook(page)
    rename_here(page, "Shared one")
    add_cell(page, "javascript", "console.log('from a link')")
    page.get_by_role("button", name="Download or share").click()
    page.locator("dialog button", has_text="Copy a link").click()
    page.wait_for_selector("dialog :text('Link copied.')")
    link = page.evaluate("navigator.clipboard.readText()")
    assert "#/share/" in link
    page.locator("dialog").get_by_role("button", name="Close").click()
    row_menu(page, "Shared one", "Delete")
    expect(item(page, "Shared one")).to_have_count(0)
    page.goto(link)
    expect(banner(page)).to_contain_text("Someone shared this notebook with you.")
    return link


def banner(page):
    return page.get_by_role("region", name="Shared notebook")


def test_looking_at_a_shared_notebook_keeps_nothing(page):
    shared_notebook(page)
    banner(page).get_by_role("button", name="Dismiss").click()
    expect(banner(page)).to_have_count(0)
    assert "from a link" in shown(page).locator(".cell .cm-content").inner_text()
    page.wait_for_timeout(800)   # longer than a save waits
    assert "#/share/" in page.url
    expect(item(page, "Shared one")).to_have_count(0)


def test_running_a_shared_notebook_makes_it_your_own(page):
    link = shared_notebook(page)
    run(page, shown(page).locator(".cell"))
    page.wait_for_url("**/#/n/*")
    expect(banner(page)).to_contain_text("This is your own copy now.")
    expect(item(page, "Shared one")).to_have_count(1)
    page.reload()
    expect(shown(page).locator(".cell .output")).to_have_text("from a link")
    # The same link again, as next week: it leads back to the copy.
    page.goto(link)
    expect(banner(page)).to_contain_text("You already have a copy")
    banner(page).get_by_role("link", name="Open my copy").click()
    page.wait_for_url("**/#/n/*")
    expect(shown(page).locator(".cell .output")).to_have_text("from a link")
    expect(item(page, "Shared one")).to_have_count(1)


def test_typing_in_a_shared_notebook_keeps_every_letter_and_the_cursor(page):
    shared_notebook(page)
    expect(page.locator(".saved-note:visible")).to_have_text("Not saved yet")
    shown(page).locator(".cell .cm-content").click()
    page.keyboard.press("ControlOrMeta+End")
    top = shown(page).locator(".cell").bounding_box()["y"]
    page.keyboard.type("\nlet week = 'typed as the copy was being made'", delay=8)
    expect(page.locator(".saved-note:visible")).to_have_text("Saved in this browser")
    expect(banner(page)).to_contain_text("This is your own copy now.")
    assert shown(page).locator(".cell").bounding_box()["y"] == top   # nothing moved under the typing
    page.keyboard.type(" // and after")
    expect(page.locator(".saved-note:visible")).to_have_text("Saving…")
    expect(page.locator(".saved-note:visible")).to_have_text("Saved in this browser")
    page.reload()
    expect(shown(page).locator(".cell .cm-content")).to_contain_text("let week = 'typed as the copy was being made' // and after")
    expect(item(page, "Shared one")).to_have_count(1)


def test_a_shared_notebook_can_be_saved_before_anything_is_done(page):
    shared_notebook(page)
    with page.expect_download() as info:
        banner(page).get_by_role("button", name="Save as a file").click()
    assert info.value.suggested_filename == "Shared one.ipynb"
    assert "from a link" in Path(info.value.path()).read_text()
    assert "#/share/" in page.url
    banner(page).get_by_role("button", name="Save to My work").click()
    page.wait_for_url("**/#/n/*")
    expect(item(page, "Shared one")).to_have_count(1)
    expect(banner(page).get_by_role("button", name="Dismiss")).to_be_focused()


def test_a_shared_notebook_that_cannot_be_kept_says_so(page):
    shared_notebook(page)
    banner(page).get_by_role("button", name="Dismiss").click()
    page.evaluate("""() => { IDBDatabase.prototype.transaction = function () { throw new Error("no room"); }; }""")
    run(page, shown(page).locator(".cell"))
    expect(banner(page)).to_contain_text("couldn't be saved to My work")
    expect(banner(page).get_by_role("button", name="Save as a file")).to_be_visible()
    expect(shown(page).locator(".cell .output")).to_have_text("from a link")


@needs_python
def test_an_address_asked_for_twice_opens_one_page(page):
    page.goto("#/about")   # no notebook yet, so none waits behind this one
    link = shared_notebook(page)
    page.evaluate("(link) => { location.hash = '#/about'; location.hash = '#/tour'; location.hash = new URL(link).hash; }", link)
    expect(banner(page)).to_be_visible()
    page.wait_for_timeout(500)   # longer than a second page takes to open
    assert page.evaluate("[...document.querySelectorAll('.nb-name')].filter((name) => name.value === 'Shared one').length") == 1
    # A page left open and out of sight of dewcode would keep a Python of its
    # own: there is one for each page dewcode has, the Tour's too if it had
    # opened. The page before this one takes a moment to stop its Python.
    def one_for_each_page():
        return sum(worker.url.endswith("engine/worker.js") for worker in page.workers) == page.locator(".workbench").count()
    for _ in range(50):
        if one_for_each_page():
            break
        page.wait_for_timeout(100)
    assert one_for_each_page()


@needs_python
def test_python_goes_on_when_a_shared_notebook_becomes_your_own(page):
    shared_notebook(page)
    first = add_cell(page, "python", "kept = 41")
    page.wait_for_url("**/#/n/*")
    run(page, first)
    second = add_cell(page, "python", "import os\nkept + 1, os.path.exists('Shared one.ipynb')")
    run(page, second)
    assert output(second).strip() == "(42, True)"


def test_a_cells_menu_moves_copies_adds_and_deletes_and_undo_brings_it_back(page):
    page.context.grant_permissions(["clipboard-read", "clipboard-write"])
    new_notebook(page)
    add_cell(page, "python", "a = 1")
    add_cell(page, "python", "b = 2")
    cells = shown(page).locator(".cell")

    def choose(n, *words):
        cells.nth(n).get_by_role("button", name="More for this cell").click()
        for word in words:
            page.get_by_role("menuitem", name=word, exact=True).click()

    choose(1, "Move up")
    expect(cells.locator(".cm-content")).to_have_text(["b = 2", "a = 1"])
    choose(0, "Duplicate")
    expect(cells.locator(".cm-content")).to_have_text(["b = 2", "b = 2", "a = 1"])
    choose(2, "Copy the code")
    assert page.evaluate("navigator.clipboard.readText()") == "a = 1"
    choose(0, "Delete")
    expect(cells.locator(".cm-content")).to_have_text(["b = 2", "a = 1"])
    page.locator(".toast button", has_text="Undo").click()
    expect(cells.locator(".cm-content")).to_have_text(["b = 2", "b = 2", "a = 1"])
    choose(0, "Add a cell below…", "SQL")
    expect(cells).to_have_count(4)
    expect(cells.nth(1)).to_have_attribute("data-kind", "sql")


def test_shift_enter_runs_and_moves_on_but_never_adds_an_empty_cell_after_an_empty_one(page):
    new_notebook(page)
    first = add_cell(page, "javascript", "1 + 1")
    add_cell(page, "javascript", "2 + 2")
    cells = shown(page).locator(".cell")
    first.locator(".cm-content").click()
    page.keyboard.press("Shift+Enter")
    expect(first.locator(".output")).to_have_text("2")
    expect(cells).to_have_count(2)  # in a middle cell it moves to the next
    page.keyboard.press("Shift+Enter")
    expect(cells).to_have_count(3)  # at the end, after a cell with code, a new one follows
    page.keyboard.press("Shift+Enter")
    expect(cells).to_have_count(3)  # but not after an empty one


@needs_python
def test_code_left_running_in_another_notebook_is_named_and_can_be_stopped(page):
    new_notebook(page)
    rename_here(page, "Counting")
    loop = add_cell(page, "python", "print('begun')\nwhile True:\n    pass")
    loop.locator(".run-button").click()
    expect(loop.locator(".output")).to_contain_text("begun", timeout=PYTHON_START)
    notice = page.locator(".toast", has_text="Counting is still running.")
    page.goto("#/about")
    expect(notice).to_be_visible()
    # Back in the notebook, its own Stop is there instead.
    page.get_by_role("link", name="Back to my notebook").click()
    expect(notice).to_have_count(0)
    new_notebook(page)
    notice.get_by_role("button", name="Stop").click()
    expect(notice).to_have_count(0)
    tree(page).get_by_role("link", name="Counting").click()
    expect(loop.locator(".output .error")).to_contain_text("Stopped")
    expect(page.get_by_role("button", name="Run all")).to_be_visible()
