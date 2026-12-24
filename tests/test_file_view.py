"""File view: the notebook as one Python file, edited there and run whole."""

from conftest import needs_python
from helpers import PYTHON_START, add_cell, download_as, new_notebook, output, run
from playwright.sync_api import expect


def to_file(page):
    page.get_by_role("group", name="Show the notebook as").get_by_role("button", name="File").click()
    return page.locator(".file-cell .cm-content")


def to_cells(page):
    page.get_by_role("group", name="Show the notebook as").get_by_role("button", name="Cells").click()
    page.locator(".file-cell").wait_for(state="detached")


def cells(page):
    """The cells on the page: kind, id and first editor's text."""
    return page.locator(".cell").evaluate_all(
        "els => els.map(e => [e.dataset.kind, e.dataset.id, [...e.querySelector('.cm-content').querySelectorAll('.cm-line')].map(l => l.textContent).join('\\n')])")


def file_text(editor):
    return "\n".join(editor.locator(".cm-line").all_inner_texts())


def replace_line(page, line_text, new):
    """Click a line of the file and write over it."""
    page.locator(".file-cell .cm-line", has_text=line_text).first.click()
    page.keyboard.press("Home")
    page.keyboard.press("Shift+End")
    page.keyboard.insert_text(new)


def run_file(page):
    page.locator(".file-cell .run-button").click()
    expect(page.locator(".run-all")).to_be_hidden()
    expect(page.locator(".run-all")).to_be_visible(timeout=PYTHON_START)
    return output(page.locator(".file-cell"))


def test_there_and_back_changes_nothing(page):
    new_notebook(page)
    add_cell(page, "text", "# Marks\n\n%% a line that starts like a cell's")
    page.keyboard.press("Escape")
    add_cell(page, "python", "a = 1\n\n\nb = 2\n\n")
    add_cell(page, "python", "")
    add_cell(page, "sql", "select 1;\n\n-- done")
    add_cell(page, "web", "<p>Hi</p>", css="p { color: red }", js="1")
    before = cells(page)
    editor = to_file(page)
    text = file_text(editor)
    assert text.startswith("# %% [markdown]\n# # Marks\n#\n#%% a line")
    assert "# %% [css]\n# p { color: red }\n# %% [js]\n# 1" in text
    assert page.locator(".cm-section").count() == 7
    expect(page.locator(".file-skips")).to_contain_text("SQL and Web cells are comments")
    to_cells(page)
    assert cells(page) == before


def test_edits_in_the_file_come_back_as_cells_and_are_kept(page):
    new_notebook(page)
    add_cell(page, "python", "a = 1")
    add_cell(page, "text", "Some words.")
    page.keyboard.press("Escape")
    add_cell(page, "python", "c = 3")
    ids = [c[1] for c in cells(page)]
    to_file(page)
    replace_line(page, "a = 1", "a = 10")
    replace_line(page, "Some words", "# ## A heading")
    page.keyboard.press("ControlOrMeta+End")
    page.keyboard.insert_text("\n# %%\nd = 4")
    expect(page.locator(".column")).to_contain_text("A heading")
    to_cells(page)
    now = cells(page)
    assert [c[1] for c in now[:3]] == ids  # the same cells, edited
    assert [c[2] for c in now] == ["a = 10", "## A heading", "c = 3", "d = 4"]
    # Kept without going back to cells first.
    to_file(page)
    replace_line(page, "d = 4", "d = 5")
    expect(page.locator(".saved-note")).to_have_text("Saved in this browser")
    page.reload()
    page.locator(".cell").first.wait_for()
    assert [c[2] for c in cells(page)][3] == "d = 5"


def test_download_from_the_file_has_what_it_says(page, tmp_path):
    new_notebook(page)
    add_cell(page, "python", "a = 1")
    to_file(page)
    replace_line(page, "a = 1", "a = 99")
    path = tmp_path / "file.py"
    download_as(page, "(.py)").save_as(path)
    assert "# %%\na = 99" in path.read_text()


def test_the_bars_buttons_stay_clear_of_find(page):
    new_notebook(page)
    add_cell(page, "python", "a = 1")
    to_file(page)
    for width in (1280, 1200, 1024):
        page.set_viewport_size({"width": width, "height": 800})
        page.wait_for_timeout(200)
        more = page.get_by_role("button", name="More for this notebook").bounding_box()
        find = page.locator(".find").bounding_box()
        assert more["x"] + more["width"] <= find["x"] + 1, width


def test_the_heading_and_the_cursor_carry_across(page):
    new_notebook(page)
    for n in range(12):
        add_cell(page, "python", "\n".join(f"line_{n}_{i} = {i}" for i in range(12)))
    add_cell(page, "text", "Before.\n\n## Far down")
    page.keyboard.press("Escape")
    page.evaluate("window.scrollTo(0, 0)")
    to_file(page)
    page.locator(".tree-headings [role=treeitem]", has_text="Far down").click()
    line = page.locator(".file-cell .cm-activeLine")
    expect(line).to_have_text("# ## Far down")
    expect(line).to_be_in_viewport()
    # From here the switch is out of sight; Find has the way back, to the same place.
    page.keyboard.press("ControlOrMeta+k")
    page.keyboard.insert_text("show as cells")
    page.keyboard.press("Enter")
    heading = page.locator(".cell.current .cell-prose h2")
    expect(heading).to_have_text("Far down")
    expect(heading).to_be_in_viewport()


@needs_python
def test_run_the_file_runs_it_whole_from_a_fresh_start(page):
    new_notebook(page)
    cell = run(page, add_cell(page, "python", "leftover = 1\nleftover"))
    assert output(cell).strip() == "1"
    cell_two = add_cell(page, "sql", "select 1;")
    editor = to_file(page)
    # A name the file makes too late is missing, whatever a cell made before.
    editor.click()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.insert_text("# %%\nimport os\nprint(os.path.basename(__file__))\n# %%\n5\nprint(leftover)\n# %%\nleftover = 1\n")
    text = run_file(page)
    assert ".py\n" in text.split("Traceback")[0]
    assert 'line 6, in <module>' in text and "<cell" not in text and "eval_code" not in text
    assert "A file runs from the top" in text
    page.get_by_role("button", name="Go to line 6").click()
    page.keyboard.insert_text("print('done')")
    expect(page.locator(".file-cell .run-state")).to_have_text("Changed since it ran")
    text = run_file(page)
    assert "done" in text and "5" not in text and "Traceback" not in text
    # Its names are Python's now, for the cells to go on with.
    to_cells(page)
    assert cell_two.count() == 0
    cell = run(page, add_cell(page, "python", "leftover + 1"))
    assert output(cell).strip() == "2"


@needs_python
def test_a_file_that_prints_nothing_says_why_and_input_and_stop_work(page):
    new_notebook(page)
    add_cell(page, "python", "x = 5\nx")
    editor = to_file(page)
    assert "needs print()" in run_file(page)
    editor.click()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.insert_text("name = input('Name? ')\nprint('Hello', name)\nwhile True:\n    pass")
    page.keyboard.press("Shift+Enter")
    field = page.locator(".file-cell .input-row input")
    field.fill("Ada")
    field.press("Enter")
    expect(page.locator(".file-cell .output")).to_contain_text("Hello Ada")
    page.locator(".stop").click()
    expect(page.locator(".file-cell .output")).to_contain_text("Stopped.")
    expect(page.locator(".run-all")).to_have_text("Run the file")


@needs_python
def test_a_cell_cut_and_pasted_in_the_file_moves_and_undo_puts_it_back(page):
    new_notebook(page)
    run(page, add_cell(page, "python", "print('one')"))
    add_cell(page, "python", "2")
    ids = [c[1] for c in cells(page)]
    to_file(page)
    page.locator(".file-cell .cm-line", has_text="# %%").first.click()
    page.keyboard.press("Home")
    for _ in range(3):
        page.keyboard.press("Shift+ArrowDown")
    page.keyboard.press("ControlOrMeta+x")
    page.keyboard.press("ControlOrMeta+End")
    page.keyboard.press("Enter")
    page.keyboard.press("ControlOrMeta+v")
    to_cells(page)
    assert [c[1] for c in cells(page)] == ids[::-1]
    assert output(page.locator(".cell").nth(1)).strip() == "one"
    to_file(page)
    replace_line(page, "print('one')", "print('two')")
    page.keyboard.press("ControlOrMeta+z")
    to_cells(page)
    assert [c[1] for c in cells(page)] == ids[::-1]
    expect(page.locator(".cell").nth(1).locator(".run-state")).not_to_have_text("Changed since it ran")


@needs_python
def test_an_edited_cell_keeps_its_output_and_the_others_are_untouched(page):
    new_notebook(page)
    run(page, add_cell(page, "python", "print('one')"))
    run(page, add_cell(page, "python", "print('two')"))
    to_file(page)
    replace_line(page, "print('one')", "print('three')")
    to_cells(page)
    first, second = page.locator(".cell").nth(0), page.locator(".cell").nth(1)
    assert output(first).strip() == "one" and output(second).strip() == "two"
    expect(first.locator(".run-state")).to_have_text("Changed since it ran")
    expect(second.locator(".run-state")).not_to_have_text("Changed since it ran")
