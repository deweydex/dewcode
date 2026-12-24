"""The notebook: every kind of cell, saving, keeping a copy, the panel."""

import json
import zipfile
from pathlib import Path

from conftest import needs_python
from helpers import (
    PYTHON_START,
    add_cell,
    download_as,
    new_notebook,
    open_settings,
    output,
    restart_python,
    run,
    wait_for_notebook,
)
from mywork import add_files, item, row_menu
from playwright.sync_api import expect


@needs_python
def test_python_cells_share_names_and_the_last_line_shows_itself(page):
    new_notebook(page)
    first = add_cell(page, "python", 'print("hello")\nx = 41')
    run(page, first)
    second = add_cell(page, "python", "x + 1")
    run(page, second)
    assert output(first).strip() == "hello"
    assert output(second).strip() == "42"
    assert first.locator(".cell-count").inner_text() == "[1]"
    assert second.locator(".cell-count").inner_text() == "[2]"


@needs_python
def test_names_are_suggested_where_they_help_and_not_in_the_way(page):
    new_notebook(page)
    run(page, add_cell(page, "python", "total = 41"))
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
    page.locator(".nb-name").click()
    expect(busy.locator(".cell-count")).to_have_text("[2]", timeout=30_000)
    page.wait_for_timeout(300)
    expect(offered).to_have_count(0)
    assert page.errors == []


@needs_python
def test_print_output_arrives_while_the_cell_is_still_running(page):
    new_notebook(page)
    cell = add_cell(page, "python", "import time\nfor i in range(3):\n    print('tick', i)\n    time.sleep(0.6)")
    run(page, add_cell(page, "python", "1"))  # Python is ready
    cell.locator(".run-button").click()
    page.wait_for_function("el => el.querySelector('.output').textContent.includes('tick 0')", arg=cell.element_handle(), timeout=5000)
    assert "tick 2" not in output(cell)
    page.wait_for_function("el => el.querySelector('.output').textContent.includes('tick 2')", arg=cell.element_handle(), timeout=10000)


@needs_python
def test_a_dataframe_shows_as_a_table_and_a_plot_without_show(page):
    new_notebook(page)
    table = add_cell(page, "python", "import pandas as pd\npd.DataFrame({'a': [1, 2], 'b': [3, 4]})")
    run(page, table)
    expect(table.locator(".output table")).to_have_count(1)
    plot = add_cell(page, "python", "import matplotlib.pyplot as plt\nplt.plot([1, 2, 3]);")
    run(page, plot)
    expect(plot.locator(".output img")).to_have_count(1)
    two = add_cell(page, "python", "plt.plot([1]); plt.show()\nplt.plot([2]);")
    run(page, two)
    expect(two.locator(".output img")).to_have_count(2)


@needs_python
def test_display_html_and_markdown_work_as_in_jupyter(page):
    new_notebook(page)
    cell = add_cell(page, "python", "from IPython.display import HTML, Markdown\ndisplay(HTML('<b id=\"bold\">bold</b>'))\ndisplay(Markdown('# Title'))\nNone")
    run(page, cell)
    assert cell.locator(".output b#bold").inner_text() == "bold"
    assert cell.locator(".output h1").inner_text() == "Title"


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
def test_input_waits_for_an_answer_typed_under_the_cell(page):
    new_notebook(page)
    cell = add_cell(page, "python", "name = input('Name? ')\nprint('Hello', name)")
    cell.locator(".run-button").click()
    field = cell.locator(".input-row input")
    field.wait_for(timeout=PYTHON_START)
    field.fill("Saoirse")
    field.press("Enter")
    page.wait_for_function("el => el.querySelector('.output').textContent.includes('Hello Saoirse')", arg=cell.element_handle())
    assert "Name? Saoirse" in output(cell)


@needs_python
def test_stop_interrupts_a_long_cell_and_keeps_python_names(page):
    new_notebook(page)
    keep = add_cell(page, "python", "kept = 'still here'")
    run(page, keep)
    loop = add_cell(page, "python", "while True:\n    pass")
    loop.locator(".run-button").click()
    page.wait_for_timeout(800)
    page.get_by_role("button", name="Stop").click()
    page.wait_for_function("el => el.querySelector('.cell-count').textContent === '[2]'", arg=loop.element_handle(), timeout=15000)
    assert "KeyboardInterrupt" in output(loop) or "Stopped" in output(loop)
    check = add_cell(page, "python", "kept")
    run(page, check)
    assert "still here" in output(check)


@needs_python
def test_stop_pressed_as_a_cell_starts_still_stops_it(page):
    # Stop can come before the cell's code has begun, while its imports are
    # still being found; it must wait for the code, not be lost on the way.
    new_notebook(page)
    run(page, add_cell(page, "python", "kept = 'still here'"))
    for _ in range(3):
        loop = add_cell(page, "python", "import json\nwhile True:\n    pass")
        loop.locator(".run-button").click()
        page.get_by_role("button", name="Stop").click()
        page.wait_for_function("el => el.querySelector('.cell-count').textContent !== ''", arg=loop.element_handle(), timeout=15000)
    check = add_cell(page, "python", "kept")
    run(page, check)
    assert "still here" in output(check)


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
    cell = page.locator(".cell")
    expect(cell.locator(".output")).to_have_text("from last week")
    for press in ("Run", "Run all"):
        page.locator("#main, .bar").get_by_role("button", name=press, exact=True).first.click()
        expect(cell.locator(".output")).to_contain_text("Python could not start")
        expect(cell.locator(".output")).to_contain_text("from last week")   # what it showed is not lost
        expect(cell.locator(".cell-count")).to_have_text("[3]")
        expect(page.locator(".stop")).to_be_hidden()
    page.get_by_role("group", name="Show the notebook as").get_by_role("button", name="File").click()
    page.locator(".file-cell .run-button").click()
    expect(page.locator(".file-cell .output")).to_contain_text("Python could not start")
    page.get_by_role("group", name="Show the notebook as").get_by_role("button", name="Cells").click()
    page.reload()
    expect(cell.locator(".output")).to_have_text("from last week")
    # Once it can be reached, Run is all it takes.
    cell.locator(".run-button").click()
    expect(cell.locator(".output")).to_contain_text("Python could not start")
    page.context.unroute("**/pyodide/**")
    run(page, cell)
    assert output(cell).strip() == "hello"
    assert page.errors == []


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
def test_variables_tab_lists_the_students_names(page):
    new_notebook(page)
    run(page, add_cell(page, "python", "import pandas as pd\nscores = pd.DataFrame({'a': [1, 2, 3]})\ncount = 3"))
    page.get_by_role("button", name="Variables", exact=True).click()
    rows = page.locator(".var-table tr").all_inner_texts()
    joined = "\n".join(rows)
    assert "scores" in joined and "3 rows, 1 column:" in joined
    assert "count" in joined
    assert "pd" not in [r.split("\n")[0] for r in rows]  # modules are left out


def test_text_cells_render_markdown_and_drop_anything_that_runs(page):
    new_notebook(page)
    cell = add_cell(page, "text", "# Notes\n\nSome **bold**.\n\n<img src=x onerror=\"window.hacked=1\"><script>window.hacked=2</script>")
    page.keyboard.press("Escape")
    assert cell.locator(".cell-prose h1").inner_text() == "Notes"
    assert cell.locator(".cell-prose strong").inner_text() == "bold"
    assert cell.locator(".cell-prose script").count() == 0
    assert cell.locator(".cell-prose img").get_attribute("onerror") is None
    assert page.evaluate("window.hacked") is None


def test_javascript_cells_keep_var_names_and_cannot_reach_the_page(page):
    new_notebook(page)
    first = add_cell(page, "javascript", "var n = 20;\nconsole.log('set');\nn + 1")
    run(page, first, timeout=10000)
    assert output(first).split() == ["set", "21"]
    second = add_cell(page, "javascript", "n * 2")
    run(page, second, timeout=10000)
    assert output(second).strip() == "40"
    snoop = add_cell(page, "javascript", "parent.document.title")
    run(page, snoop, timeout=10000)
    assert "Error" in output(snoop)


def test_stop_ends_a_javascript_cell_that_would_never_end(page):
    new_notebook(page)
    for endless in ("new Promise(() => {})", "while (true) {}"):
        run(page, add_cell(page, "javascript", "var n = 20"), timeout=10000)
        cell = add_cell(page, "javascript", f"console.log('begun');\n{endless}")
        cell.locator(".run-button").click()
        page.get_by_role("button", name="Stop").click()
        expect(page.get_by_role("button", name="Run all")).to_be_visible()
        expect(cell.locator(".output .error")).to_contain_text("Stopped")
        # JavaScript is there again, without the names it had.
        assert output(run(page, add_cell(page, "javascript", "typeof n"), timeout=10000)).strip() == "undefined"
    assert page.errors == []


def test_run_all_misses_no_cell_when_one_is_deleted_meanwhile(page):
    new_notebook(page)
    for code in ("'one'", "new Promise((done) => setTimeout(() => done('two'), 2000))", "'three'", "'four'"):
        add_cell(page, "javascript", code)
    page.get_by_role("button", name="Run all").click()
    first = page.locator(".cell").first
    expect(first.locator(".cell-count")).to_have_text("[1]")
    first.get_by_role("button", name="More for this cell").click()
    page.get_by_role("menuitem", name="Delete").click()
    expect(page.locator(".cell .output")).to_have_text(["two", "three", "four"])


def test_web_cells_render_their_page_in_a_sandboxed_frame(page):
    new_notebook(page)
    cell = add_cell(page, "web", "<h1 id='t'>Hi</h1>", css="h1 { color: rgb(1, 2, 3); }")
    run(page, cell, timeout=10000)
    frame = cell.locator("iframe.web-frame")
    assert "allow-same-origin" not in frame.get_attribute("sandbox")
    inner = frame.content_frame
    inner.locator("#t").wait_for()
    assert inner.locator("#t").evaluate("el => getComputedStyle(el).color") == "rgb(1, 2, 3)"


def test_a_pages_javascript_runs_in_it_and_its_prints_and_errors_show_below(page):
    new_notebook(page)
    js = "document.querySelector('h1').textContent = 'Changed';\nconsole.log('ready', 3);\nnoSuchThing();"
    cell = add_cell(page, "web", "<h1>Hi</h1>", js=js)
    run(page, cell, timeout=10000)
    inner = cell.locator("iframe.web-frame").content_frame
    expect(inner.locator("h1")).to_have_text("Changed")
    expect(cell.locator(".output .stream")).to_have_text("ready 3")
    expect(cell.locator(".output .error")).to_contain_text("noSuchThing")
    expect(cell.locator(".output .error")).to_contain_text("line 3")
    assert all("noSuchThing" in e for e in page.errors)  # the page's own error, and nothing of dewcode's


def test_a_page_downloads_as_one_file_or_three_that_open_in_a_browser(page, tmp_path):
    new_notebook(page)
    page.locator(".nb-name").fill("My site")
    cell = add_cell(page, "web", "<h1>Hello</h1>\n<p id='p'></p>", css="h1 { color: rgb(1, 2, 3); }",
                    js="document.getElementById('p').textContent = 'From the script';")
    for form, suffix in (("One file", ".html"), ("Separate files", ".zip")):
        cell.get_by_role("button", name="More for this cell").click()
        page.get_by_role("menuitem", name="Download the page…").click()
        with page.expect_download() as info:
            page.get_by_role("dialog", name="Download the page").get_by_role("button", name=form).click()
        assert info.value.suggested_filename == f"my-site-page-1{suffix}"
        path = tmp_path / f"page{suffix}"
        info.value.save_as(path)
        if suffix == ".zip":
            folder = tmp_path / "site"
            with zipfile.ZipFile(path) as z:
                assert z.testzip() is None
                assert sorted(z.namelist()) == ["index.html", "script.js", "style.css"]
                z.extractall(folder)
            path = folder / "index.html"
        page.goto(path.as_uri())
        expect(page).to_have_title("Hello")
        expect(page.locator("#p")).to_have_text("From the script")
        assert page.locator("h1").evaluate("el => getComputedStyle(el).color") == "rgb(1, 2, 3)"
        page.go_back()
        page.wait_for_selector(".cell")
        cell = page.locator(".cell").first


def test_work_saves_itself_and_is_listed_in_the_column(page):
    new_notebook(page)
    page.locator(".nb-name").fill("Week one")
    add_cell(page, "text", "Some notes")
    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    address = page.url
    page.goto("/")
    page.get_by_role("link", name="Week one").wait_for()
    page.goto(address)
    page.wait_for_selector(".cell")
    assert "Some notes" in page.locator(".cell").first.inner_text()


def test_an_edit_just_before_a_reload_is_kept(page):
    # Before the usual save, leaving the page writes what is unsaved at once;
    # a write the browser hadn't been told to commit was lost about one time
    # in thirty, so this reloads many times.
    new_notebook(page)
    add_cell(page, "python", "x = 0")
    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    code = page.locator(".cell .cm-content").first
    for i in range(40):
        code.click()
        page.keyboard.press("End")
        page.keyboard.type(str(i % 10))
        wanted = code.inner_text()
        page.reload()
        expect(code).to_have_text(wanted)
    assert page.errors == []


def test_ipynb_and_py_copies_open_again_with_every_kind_of_cell(page, tmp_path):
    new_notebook(page)
    page.locator(".nb-name").fill("Round trip")
    add_cell(page, "python", "x = 1")
    add_cell(page, "text", "## A heading")
    add_cell(page, "sql", "SELECT 1;")
    add_cell(page, "javascript", "1 + 1")
    add_cell(page, "web", "<p>hi</p>", css="p { color: red; }", js="console.log('hi')")
    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    for suffix in (".ipynb", ".py"):
        copy = download_as(page, f"alone ({suffix})")
        path = tmp_path / copy.suggested_filename
        copy.save_as(path)
        if suffix == ".ipynb":
            data = json.loads(path.read_text())
            assert [c["cell_type"] for c in data["cells"]] == ["code", "markdown", "markdown", "markdown", "markdown"]
            assert data["cells"][2]["metadata"]["dewcode"]["kind"] == "sql"
        before = page.evaluate("location.hash")
        add_files(page, [str(path)])
        if suffix == ".py":     # added, a .py is a file: its own menu opens it as a notebook
            row_menu(page, path.name, "Open as a notebook")
        else:                   # the first is still there, so it asks
            page.get_by_role("dialog").get_by_role("button", name="Keep both").click()
        page.wait_for_function("h => location.hash !== h", arg=before)
        wait_for_notebook(page)
        page.wait_for_selector(".cell")
        kinds = [c.get_attribute("data-kind") for c in page.locator(".cell").all()]
        assert kinds == ["python", "text", "sql", "javascript", "web"], suffix
        # Beside the first, so with a number added: names in a folder differ.
        assert page.locator(".nb-name").input_value().startswith("Round trip ")
        web = page.locator(".cell[data-kind=web] .cm-content")
        assert web.nth(1).inner_text() == "p { color: red; }"
        assert web.nth(2).inner_text() == "console.log('hi')"


def test_a_cell_that_ran_in_another_program_says_when_it_has_changed(page, tmp_path):
    ran = {"cell_type": "code", "execution_count": 3, "metadata": {}, "source": "1 + 1", "outputs": []}
    path = tmp_path / "From Jupyter.ipynb"
    path.write_text(json.dumps({"nbformat": 4, "nbformat_minor": 5, "metadata": {}, "cells": [ran]}))
    new_notebook(page)
    add_files(page, [str(path)])
    cell = page.locator(".cell")
    expect(cell.locator(".cell-count")).to_have_text("[3]")
    cell.locator(".cm-content").click()
    page.keyboard.type("0")
    expect(cell.locator(".run-state")).to_have_text("Changed since it ran")


def test_the_html_copy_shows_the_notebook_runs_nothing_and_links_back(page, tmp_path):
    new_notebook(page)
    page.locator(".nb-name").fill("Snapshot")
    add_cell(page, "text", "## Results\n\nWhat the cells gave.")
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

    page.goto(path.as_uri())
    expect(page.get_by_role("heading", name="Snapshot")).to_be_visible()
    expect(page.get_by_role("heading", name="Results")).to_be_visible()
    expect(page.locator(".cell[data-kind=javascript] .output")).to_have_text("5")
    expect(page.locator(".cell[data-kind=javascript] .tok-keyword").first).to_have_text("var")
    expect(page.locator(".cell .kind")).to_have_text(["Text", "JavaScript", "Web"])
    assert page.locator(".cell[data-kind=web] iframe").get_attribute("sandbox") == ""
    page.get_by_role("link", name="Open in dewcode to run it").click()
    page.wait_for_selector(".cell")
    expect(page.locator(".nb-name")).to_have_value("Snapshot")
    expect(page.locator(".cell")).to_have_count(3)
    assert page.errors == []


def shared_notebook(page):
    """A notebook called Shared one, opened from its link as somebody else would:
    the notebook it was made from is deleted first. Returns the link."""
    new_notebook(page)
    page.locator(".nb-name").fill("Shared one")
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
    assert "from a link" in page.locator(".cell .cm-content").inner_text()
    page.wait_for_timeout(800)   # longer than a save waits
    assert "#/share/" in page.url
    expect(item(page, "Shared one")).to_have_count(0)


def test_running_a_shared_notebook_makes_it_your_own(page):
    link = shared_notebook(page)
    run(page, page.locator(".cell"))
    page.wait_for_url("**/#/n/*")
    expect(banner(page)).to_contain_text("This is your own copy now.")
    expect(item(page, "Shared one")).to_have_count(1)
    page.reload()
    expect(page.locator(".cell .output")).to_have_text("from a link")
    # The same link again, as next week: it leads back to the copy.
    page.goto(link)
    expect(banner(page)).to_contain_text("You already have a copy")
    banner(page).get_by_role("link", name="Open my copy").click()
    page.wait_for_url("**/#/n/*")
    expect(page.locator(".cell .output")).to_have_text("from a link")
    expect(item(page, "Shared one")).to_have_count(1)


def test_typing_in_a_shared_notebook_keeps_every_letter_and_the_cursor(page):
    shared_notebook(page)
    page.locator(".cell .cm-content").click()
    page.keyboard.press("ControlOrMeta+End")
    page.keyboard.type("\nlet week = 'typed as the copy was being made'", delay=8)
    expect(page.locator(".saved-note")).to_have_text("Saved in this browser")
    page.keyboard.type(" // and after")
    expect(page.locator(".saved-note")).to_have_text("Saving…")
    expect(page.locator(".saved-note")).to_have_text("Saved in this browser")
    page.reload()
    expect(page.locator(".cell .cm-content")).to_contain_text("let week = 'typed as the copy was being made' // and after")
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
    run(page, page.locator(".cell"))
    expect(banner(page)).to_contain_text("couldn't be saved to My work")
    expect(banner(page).get_by_role("button", name="Save as a file")).to_be_visible()
    expect(page.locator(".cell .output")).to_have_text("from a link")


@needs_python
def test_python_goes_on_when_a_shared_notebook_becomes_your_own(page):
    shared_notebook(page)
    first = add_cell(page, "python", "kept = 41")
    page.wait_for_url("**/#/n/*")
    run(page, first)
    second = add_cell(page, "python", "import os\nkept + 1, os.path.exists('Shared one.ipynb')")
    run(page, second)
    assert output(second).strip() == "(42, True)"


def test_cells_can_be_moved_duplicated_deleted_and_brought_back(page):
    new_notebook(page)
    add_cell(page, "python", "a = 1")
    add_cell(page, "python", "b = 2")
    cells = page.locator(".cell")
    cells.nth(1).locator("button[aria-label='More for this cell']").click()
    page.locator(".menu button", has_text="Move up").click()
    assert cells.nth(0).locator(".cm-content").inner_text() == "b = 2"
    cells.nth(0).locator("button[aria-label='More for this cell']").click()
    page.locator(".menu button", has_text="Duplicate").click()
    expect(cells).to_have_count(3)
    cells.nth(0).locator("button[aria-label='More for this cell']").click()
    page.locator(".menu button", has_text="Delete").click()
    expect(cells).to_have_count(2)
    page.locator(".toast button", has_text="Undo").click()
    expect(cells).to_have_count(3)


def test_the_panel_edge_can_be_dragged_and_moved_by_keyboard(page):
    page.set_viewport_size({"width": 1400, "height": 900})
    new_notebook(page)
    page.get_by_role("button", name="Reference", exact=True).click()
    panel = page.locator("#panel")
    start = panel.bounding_box()["width"]
    handle = page.get_by_role("separator", name="Panel width")
    box = handle.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + 200)
    page.mouse.down()
    page.mouse.move(box["x"] - 100, box["y"] + 200, steps=5)
    page.mouse.up()
    wider = panel.bounding_box()["width"]
    assert abs(wider - (start + 100)) < 12
    handle.focus()
    page.keyboard.press("ArrowRight")
    assert panel.bounding_box()["width"] < wider
    page.reload()
    page.wait_for_selector(".cell, .empty-notebook")
    page.get_by_role("button", name="Reference", exact=True).click()
    assert abs(page.locator("#panel").bounding_box()["width"] - (wider - 16)) < 12


def test_settings_change_the_theme_and_accent_from_the_panel(page):
    new_notebook(page)
    open_settings(page)
    page.locator(".segmented[aria-label=Theme] button", has_text="Dark").click()
    page.get_by_role("button", name="Heather").click()
    assert page.locator("html").get_attribute("data-theme") == "dark"
    assert page.locator("html").get_attribute("data-accent") == "heather"
    page.get_by_role("button", name="Reset all settings").click()
    assert page.locator("html").get_attribute("data-theme") is None


def test_shift_enter_runs_and_moves_on_but_never_adds_an_empty_cell_after_an_empty_one(page):
    new_notebook(page)
    first = add_cell(page, "javascript", "1 + 1")
    add_cell(page, "javascript", "2 + 2")
    cells = page.locator(".cell")
    first.locator(".cm-content").click()
    page.keyboard.press("Shift+Enter")
    expect(first.locator(".output")).to_have_text("2")
    expect(cells).to_have_count(2)  # in a middle cell it moves to the next
    page.keyboard.press("Shift+Enter")
    expect(cells).to_have_count(3)  # at the end, after a cell with code, a new one follows
    page.keyboard.press("Shift+Enter")
    expect(cells).to_have_count(3)  # but not after an empty one
