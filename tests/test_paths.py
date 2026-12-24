"""Paths, taught by the interface: wherever the page shows a place, it also
shows the path code would use to reach it, relative to the notebook first."""

from conftest import needs_python
from helpers import add_cell, output, run
from playwright.sync_api import expect
from test_folders import add_files, item, named_notebook, new_folder, notebook_here, open_row, row_menu, tree


def lab_beside_week_2(page, tmp_path):
    """Week 2 holds marks.csv; Week 3 holds the notebook Lab, which is on show."""
    named_notebook(page, "Start")
    new_folder(page, "Week 2")
    new_folder(page, "Week 3")
    marks = tmp_path / "marks.csv"
    marks.write_text("name,mark\nAoife,71\n")
    add_files(page, [str(marks)], folder="Week 2")
    notebook_here(page, "Week 3", "Lab")
    open_row(page, "Week 2")
    expect(item(page, "marks.csv")).to_be_visible()


def test_the_page_shows_where_code_runs_and_the_menu_copies_paths(page, tmp_path):
    lab_beside_week_2(page, tmp_path)
    expect(page.locator(".nb-where")).to_have_text("/work/Week 3/")
    expect(page.locator(".library-head .work-root")).to_have_text("/work")
    name = item(page, "marks.csv").locator(".tree-name")
    expect(name).to_have_attribute("data-tip", "From Lab: ../Week 2/marks.csv. In full: /work/Week 2/marks.csv")
    # Each Copy path item shows what it copies; choosing one copies it.
    item(page, "marks.csv").locator(":scope > .tree-row .library-more").click()
    expect(page.get_by_role("menuitem", name="Copy path from Lab ../Week 2/marks.csv")).to_be_visible()
    expect(page.get_by_role("menuitem", name="Copy full path /work/Week 2/marks.csv")).to_be_visible()
    page.get_by_role("menuitem", name="Copy path from Lab").click()
    expect(page.locator(".toast")).to_have_text("Copied ../Week 2/marks.csv")
    # Moved, the notebook's code runs somewhere else, and the line says so.
    row_menu(page, "Lab", "Move to…")
    page.get_by_role("dialog").get_by_label("My work").check()
    page.get_by_role("dialog").get_by_role("button", name="Move").click()
    expect(page.locator(".nb-where")).to_have_text("/work/")
    item(page, "marks.csv").locator(":scope > .tree-row .library-more").click()
    expect(page.get_by_role("menuitem", name="Copy path from Lab Week 2/marks.csv")).to_be_visible()
    assert page.errors == []


def test_a_row_dragged_into_code_types_its_path(page, tmp_path):
    lab_beside_week_2(page, tmp_path)
    cell = add_cell(page, "python", "df = pd.read_csv()")
    editor = cell.locator(".cm-content")
    # Into a Python cell, the path comes as a string.
    item(page, "marks.csv").locator(":scope > .tree-row").drag_to(editor)
    expect(editor).to_contain_text('"../Week 2/marks.csv"')
    # Into a Web cell's HTML, bare.
    web = add_cell(page, "web", '<img src="">')
    html = web.locator(".cm-content").first
    item(page, "marks.csv").locator(":scope > .tree-row").drag_to(html)
    expect(html).to_contain_text("../Week 2/marks.csv")
    expect(html).not_to_contain_text('""../')
    assert page.errors == []


def pick(page):
    """Choose the highlighted completion. For 75 ms after the list opens or
    changes, the editor takes Enter as a new line, not a choice, so a quick
    student does not pick by accident; wait that out first."""
    page.wait_for_timeout(150)
    page.keyboard.press("Enter")


def test_a_string_offers_the_files_reachable_from_here(page, tmp_path):
    lab_beside_week_2(page, tmp_path)
    cell = add_cell(page, "python", "")
    cell.locator(".cm-content").click()
    page.keyboard.type('open("../W')
    options = page.locator(".cm-tooltip-autocomplete li")
    expect(options).to_have_text(["Week 2/", "Week 3/"])
    pick(page)
    page.keyboard.type("m")
    expect(options).to_have_text(["marks.csv"])
    pick(page)
    expect(cell.locator(".cm-content")).to_contain_text('open("../Week 2/marks.csv")')
    # Outside a string, names are Python's to offer, not the folder's.
    page.keyboard.press("End")
    page.keyboard.press("Enter")
    page.keyboard.type("Wee")
    expect(page.locator(".cm-tooltip-autocomplete li", has_text="Week 2/")).to_have_count(0)
    assert page.errors == []


@needs_python
def test_a_missing_file_says_where_python_looked_and_where_the_file_is(page, tmp_path):
    lab_beside_week_2(page, tmp_path)
    cell = add_cell(page, "python", "print(open('marks.csv').read())")
    run(page, cell)
    missing = cell.locator(".error .missing")
    expect(missing).to_contain_text("Lab looked for marks.csv in /work/Week 3/, but it is in /work/Week 2/.")
    expect(missing).to_contain_text('From Lab, its path is "../Week 2/marks.csv".')
    # Python's own message stays, unchanged, above.
    expect(cell.locator(".error pre")).to_contain_text("FileNotFoundError")
    missing.get_by_role("button", name="Copy that path").click()
    expect(page.locator(".toast")).to_have_text("Copied ../Week 2/marks.csv")
    missing.get_by_role("button", name="Move it here").click()
    expect(missing).to_contain_text("Moved marks.csv to /work/Week 3/. Run it again.")
    open_row(page, "Week 3")
    expect(item(page, "Week 3").locator("[role=treeitem]", has_text="marks.csv")).to_be_visible()
    run(page, cell)
    assert "Aoife,71" in output(cell)
    # A name found nowhere says so, and where to add it.
    nowhere = add_cell(page, "python", "open('survey.csv')")
    run(page, nowhere)
    expect(nowhere.locator(".error .missing")).to_contain_text("and there is nothing called survey.csv in My work.")
    assert tree(page).count() == 1
    assert page.errors == []
