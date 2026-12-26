"""Folders that hold notebooks: My work in the column, the same tree Python
sees under /work. Moving, renaming and deleting there keeps work, and code
runs in its notebook's folder."""

import zipfile

import pytest
from conftest import needs_python
from helpers import add_cell, new_notebook, output, rename_here, restart_python, run, wait_for_notebook
from mywork import (
    add_files,
    add_menu,
    expect_inside,
    item,
    move_to,
    named_notebook,
    new_folder,
    notebook_here,
    open_row,
    row_menu,
    tree,
)
from playwright.sync_api import expect


def test_a_folder_holds_notebooks_and_new_ones_land_beside_the_one_on_show(page):
    named_notebook(page, "Lab 1")
    new_folder(page, "Week 3")
    notebook_here(page, "Week 3", "Lab 2")
    expect_inside(page, "Week 3", ["Lab 2"])
    expect(item(page, "Lab 2")).to_have_attribute("aria-current", "page")
    # A new notebook from + goes beside the one on show.
    before = page.evaluate("location.hash")
    add_menu(page, "New notebook")
    page.wait_for_function("h => location.hash.startsWith('#/n/') && location.hash !== h", arg=before)
    wait_for_notebook(page)
    rename_here(page, "Lab 3")
    expect(item(page, "Lab 3")).to_be_visible()
    expect_inside(page, "Week 3", ["Lab 2", "Lab 3"])
    # Kept after a reload, folders first, then notebooks.
    page.reload()
    expect(item(page, "Lab 3")).to_be_visible()
    top = tree(page).locator(":scope > [role=treeitem] > .tree-row .tree-name").all_inner_texts()
    assert top[:2] == ["Week 3", "Lab 1"]
    assert page.errors == []


def test_renaming_in_place_refuses_a_name_already_in_the_folder(page):
    named_notebook(page, "First")
    named_notebook(page, "Second")
    item(page, "First").focus()
    page.keyboard.press("F2")
    box = page.locator(".tree-rename")
    expect(box).to_be_focused()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("second")  # capitals aside, the same name
    page.keyboard.press("Enter")
    expect(page.locator(".tree-error")).to_contain_text("called Second.")
    page.keyboard.press("Escape")
    expect(item(page, "First")).to_be_visible()
    # A good name is taken, and the notebook's title follows it.
    item(page, "Second").focus()
    page.keyboard.press("F2")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("Lab two")
    page.keyboard.press("Enter")
    expect(item(page, "Lab two")).to_be_visible()
    expect(page.locator(".nb-name:visible")).to_have_value("Lab two")
    # The title can't take a name already there either; it is let go on leaving.
    page.locator(".nb-name:visible").fill("First")
    expect(page.locator(".name-note:visible")).to_be_visible()
    page.locator(".nb-name:visible").blur()
    expect(page.locator(".nb-name:visible")).to_have_value("Lab two")
    # And an empty title gives way to the last name.
    page.locator(".nb-name:visible").fill("  ")
    page.locator(".nb-name:visible").blur()
    expect(page.locator(".nb-name:visible")).to_have_value("Lab two")
    expect(page.locator(".name-note:visible")).to_have_count(0)
    expect(item(page, "Lab two")).to_be_visible()
    assert page.errors == []


def test_a_new_title_that_breaks_a_path_is_asked_about(page):
    named_notebook(page, "Marks")
    named_notebook(page, "Report")
    add_cell(page, "python", "words = open('Marks.ipynb').read()")
    page.wait_for_selector(".saved-note:visible:text('Saved in ')")
    item(page, "Marks").locator(".tree-name").click()
    title = page.locator(".nb-name:visible")
    expect(title).to_have_value("Marks")
    warning = page.get_by_role("dialog", name="This will break a path in your code")
    for answer, name in (("Cancel", "Marks"), ("Rename anyway", "Results")):
        rename_here(page, "Results")
        expect(warning).to_contain_text("Report finds Marks.ipynb")
        warning.get_by_role("button", name=answer).click()
        expect(title).to_have_value(name)
        expect(item(page, name)).to_be_visible()
    # Kept, with nothing else changed.
    page.reload()
    expect(title).to_have_value("Results")
    assert page.errors == []


def test_a_folder_downloads_from_its_own_menu(page):
    named_notebook(page, "Lab")
    new_folder(page, "Week 3")
    row_menu(page, "Week 3", "Download (.zip)")
    expect(page.locator(".toast")).to_contain_text("Week 3 is empty")
    new_folder(page, "data", inside="Week 3")
    notebook_here(page, "Week 3", "Lab 3")
    with page.expect_download() as download:
        row_menu(page, "Week 3", "Download (.zip)")
    assert download.value.suggested_filename == "Week 3.zip"
    with zipfile.ZipFile(download.value.path()) as inside:
        assert sorted(inside.namelist()) == ["Week 3/Lab 3.ipynb", "Week 3/data/"]
    assert page.errors == []


def test_move_to_and_dragging_move_and_a_name_already_there_is_a_question(page):
    named_notebook(page, "Lab 1")
    new_folder(page, "Week 3")
    new_folder(page, "Week 4")
    move_to(page, "Lab 1", "Week 3")
    expect_inside(page, "Week 3", ["Lab 1"])
    # Dragging moves; a notebook of the same name in the folder asks first.
    notebook_here(page, "Week 4", "Lab 1")
    item(page, "Week 4").locator(":scope > [role=group] [role=treeitem]").first.locator(".tree-row").drag_to(item(page, "Week 3").locator(":scope > .tree-row"))
    question = page.get_by_role("dialog", name="Week 3 already has a notebook called Lab 1")
    question.get_by_role("button", name="Keep both").click()
    expect(question).to_be_hidden()
    # A second Lab 1 is Lab 1 2, not Lab 2, which would read as the next lab.
    expect(item(page, "Lab 1 2")).to_be_visible()
    expect_inside(page, "Week 3", ["Lab 1", "Lab 1 2"])
    # A folder can't go inside itself.
    row_menu(page, "Week 3", "Move to…")
    dialog = page.get_by_role("dialog", name="Move Week 3 to…")
    expect(dialog.get_by_label("Week 3", exact=True)).to_have_count(0)
    dialog.get_by_role("button", name="Cancel").click()
    assert page.errors == []


def test_deleting_goes_to_recently_deleted_with_undo_and_put_back(page):
    named_notebook(page, "Keep")
    new_folder(page, "Week 3")
    notebook_here(page, "Week 3", "Lab")
    page.goto("#/")
    expect(page.locator(".nb-name:visible")).to_have_value("Lab")
    # Deleting the folder takes the notebook on show with it; Undo brings both back.
    item(page, "Week 3").focus()
    page.keyboard.press("Delete")
    toast = page.locator(".toast")
    expect(toast).to_contain_text("Week 3")
    expect(page.locator(".nb-name:visible")).to_have_value("Keep")
    toast.get_by_role("button", name="Undo").click()
    expect(item(page, "Week 3")).to_be_visible()
    # Deleted again, it waits in Recently deleted, whole.
    row_menu(page, "Week 3", "Delete")
    trash = open_row(page, "Recently deleted")
    expect(trash.get_by_role("treeitem", name="Week 3")).to_be_visible()
    trash.get_by_role("button", name="Put back Week 3").click()
    expect(item(page, "Week 3")).to_be_visible()
    expect_inside(page, "Week 3", ["Lab"])
    expect(item(page, "Recently deleted")).to_have_count(0)
    # Delete now is for good, after asking.
    row_menu(page, "Keep", "Delete")
    open_row(page, "Recently deleted")
    row_menu(page, "Keep", "Delete now")
    page.get_by_role("dialog").get_by_role("button", name="Delete for good").click()
    expect(item(page, "Recently deleted")).to_have_count(0)
    page.reload()
    expect(item(page, "Keep")).to_have_count(0)
    assert page.errors == []


def test_the_keyboard_goes_on_from_the_next_row_after_a_delete(page):
    for name in ("Alpha", "Gamma", "Beta"):   # Beta is on show, and stays
        named_notebook(page, name)
    item(page, "Alpha").focus()
    page.keyboard.press("Delete")
    expect(item(page, "Beta")).to_be_focused()
    item(page, "Gamma").focus()
    page.keyboard.press("Delete")
    expect(item(page, "Recently deleted")).to_be_focused()
    # Find opened before the delete is through keeps the keyboard.
    item(page, "Beta").evaluate("""(row) => {
        const press = (key, ctrlKey) => row.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey, bubbles: true, cancelable: true }));
        press("Delete", false); press("k", true);
    }""")
    expect(item(page, "Beta")).to_have_count(0)
    page.wait_for_timeout(200)
    expect(page.locator(".find-input")).to_be_focused()
    assert page.errors == []


def test_the_tree_answers_the_keyboard(page):
    named_notebook(page, "Alpha")
    new_folder(page, "Week 3")
    notebook_here(page, "Week 3", "Inside")
    item(page, "Week 3").focus()
    page.keyboard.press("ArrowLeft")  # closes it
    expect(item(page, "Week 3")).to_have_attribute("aria-expanded", "false")
    page.keyboard.press("ArrowRight")  # opens it
    expect(item(page, "Week 3")).to_have_attribute("aria-expanded", "true")
    page.keyboard.press("ArrowRight")  # into it
    expect(item(page, "Inside")).to_be_focused()
    page.keyboard.press("End")
    expect(item(page, "Alpha")).to_be_focused()
    page.keyboard.press("Enter")
    expect(page.locator(".nb-name:visible")).to_have_value("Alpha")
    item(page, "Alpha").focus()
    page.keyboard.press("w")  # type-ahead
    expect(item(page, "Week 3")).to_be_focused()
    # One row of the tree is in the Tab order.
    assert tree(page).locator("[role=treeitem][tabindex='0']").count() == 1
    assert page.errors == []


def test_adding_a_file_with_a_name_already_there_asks(page, tmp_path):
    new_notebook(page)
    data = tmp_path / "data.csv"
    data.write_text("a,b\n1,2\n")
    add_files(page, [str(data)])
    expect(item(page, "data.csv")).to_be_visible()
    add_files(page, [str(data)])
    question = page.get_by_role("dialog", name="My work already has a file called data.csv")
    question.get_by_role("button", name="Keep both").click()
    expect(item(page, "data 2.csv")).to_be_visible()
    add_files(page, [str(data)])
    page.get_by_role("dialog").get_by_role("button", name="Replace it").click()
    open_row(page, "Recently deleted")
    expect(item(page, "Recently deleted").get_by_role("treeitem", name="data.csv")).to_be_visible()
    assert page.errors == []


def test_moving_a_file_that_code_names_warns_first(page, tmp_path):
    new_notebook(page)
    rename_here(page, "Lab")
    add_cell(page, "python", "rows = open('data.csv').read()")
    page.wait_for_selector(".saved-note:visible:text('Saved in ')")
    data = tmp_path / "data.csv"
    data.write_text("a\n1\n")
    add_files(page, [str(data)])
    new_folder(page, "Week 3")
    row_menu(page, "data.csv", "Move to…")
    page.get_by_role("dialog").get_by_label("Week 3").check()
    page.get_by_role("dialog").get_by_role("button", name="Move").click()
    warning = page.get_by_role("dialog", name="This will break a path in your code")
    expect(warning).to_contain_text("Lab")
    warning.get_by_role("button", name="Cancel").click()
    expect(tree(page).locator(":scope > [role=treeitem]", has_text="data.csv")).to_be_visible()
    assert page.errors == []


@pytest.mark.parametrize("side, name, wider", [("#column", "Column width", 1), ("#panel", "Panel width", -1)])
def test_each_side_is_as_wide_as_it_is_dragged_and_stays_so(page, side, name, wider):
    new_notebook(page)
    if side == "#panel":
        page.get_by_role("button", name="Reference", exact=True).click()
    edge = page.get_by_role("separator", name=name)

    def width():
        return page.locator(side).bounding_box()["width"]

    before = width()
    edge.focus()
    for _ in range(4):
        page.keyboard.press("ArrowRight" if wider > 0 else "ArrowLeft")
    assert width() == before + 64
    # Dragged, it follows the pointer.
    box = edge.bounding_box()
    x = box["x"] + box["width"] / 2
    page.mouse.move(x, 300)
    page.mouse.down()
    page.mouse.move(x - 30 * wider, 300, steps=3)
    page.mouse.up()
    assert width() == before + 34
    # Kept, and the column is drawn at that width from the start, not widened
    # once it is built.
    # (The script runs in every frame, cells' frames too, which have no column.)
    page.add_init_script("""document.addEventListener("DOMContentLoaded", () => {
      const column = document.getElementById("column");
      if (column) window.firstWidth = column.getBoundingClientRect().width; })""")
    page.reload()
    if side == "#panel":
        page.get_by_role("button", name="Reference", exact=True).click()
    else:
        expect(page.locator(side)).to_be_visible()
        assert abs(page.evaluate("window.firstWidth") - before - 34) < 2
    assert abs(width() - before - 34) < 2
    # A double-click goes back to the width it came with.
    edge.dblclick()
    assert width() == before
    assert page.errors == []


@needs_python
def test_python_and_my_work_hold_the_same_files(page, tmp_path):
    named_notebook(page, "Start")
    new_folder(page, "Week 3")
    (tmp_path / "data.csv").write_text("a,b\n1,2\n")
    add_files(page, [str(tmp_path / "data.csv")], folder="Week 3")
    notebook_here(page, "Week 3", "Lab")

    def python(code):
        return output(run(page, add_cell(page, "python", code))).strip()

    # Code runs in its notebook's folder, and sees all of My work.
    assert python("import os\nprint(os.getcwd(), open('data.csv').read().split(), sorted(os.listdir('..')))") == (
        "/work/Week 3 ['a,b', '1,2'] ['Start.ipynb', 'Week 3']")
    # Its own .ipynb can be read, not written.
    assert python("import json\nprint(len(json.load(open('Lab.ipynb'))['cells']))\ntry:\n    open('Lab.ipynb', 'w')\n"
                  "except PermissionError:\n    print('read-only')").split() == ["2", "read-only"]

    # What code writes is there at once, to import too.
    assert python("os.makedirs('out')\nopen('out/result.txt', 'w').write('done')\n"
                  "open('helper.py', 'w').write('def twice(n):\\n    return 2 * n\\n')\nimport helper\nhelper.twice(21)") == "42"
    open_row(page, "Week 3")
    open_row(page, "out")
    for name in ("helper.py", "result.txt"):
        expect(item(page, name)).to_be_visible()
    # Deleted by code: in Recently deleted, like a delete in the column.
    python("os.remove('helper.py')")
    expect(item(page, "Week 3").get_by_role("treeitem", name="helper.py")).to_have_count(0)
    open_row(page, "Recently deleted")
    expect(item(page, "Recently deleted").get_by_role("treeitem", name="helper.py")).to_be_visible()

    # Moved in the column: Python has it there. Moving the notebook moves
    # where its code runs.
    move_to(page, "data.csv", "My work", anyway=True)    # a cell names it
    assert python("print(os.path.exists('data.csv'), os.path.exists('../data.csv'))") == "False True"
    move_to(page, "Lab", "My work", anyway=True)
    assert python("print(os.getcwd(), os.path.exists('data.csv'))") == "/work True"
    move_to(page, "Lab", "Week 3", anyway=True)
    # The folder Python is in is renamed: the files are still beside the code.
    assert python("print(os.getcwd())") == "/work/Week 3"
    row_menu(page, "Week 3", "Rename")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("Week three")
    page.keyboard.press("Enter")
    expect(page.locator(".nb-where:visible")).to_have_text("/work/Week three/")
    assert python("print(os.getcwd(), sorted(os.listdir()))") == "/work/Week three ['Lab.ipynb', 'out']"

    # Kept: after a restart, Python starts from what was kept.
    restart_python(page)
    assert python("import os\nprint(open('out/result.txt').read(), os.path.exists('helper.py'))") == "done False"
    assert page.errors == []


def test_with_no_other_folder_move_says_how_to_make_one(page):
    named_notebook(page, "Lab")
    row_menu(page, "Lab", "Move to…")
    window = page.get_by_role("dialog", name="Move Lab to…")
    expect(window).to_contain_text("There is no other folder yet.")
    expect(window.get_by_role("button", name="Cancel")).to_be_focused()


def test_a_long_title_is_shown_whole(page):
    named_notebook(page, "Short")
    title = page.locator(".nb-name:visible")
    one_line = title.bounding_box()["height"]
    name = "Week 3 lab: reading a file of marks and drawing them, with a second part for those who finish early"
    title.fill(name.replace(" and ", "\nand "))   # as pasted from two lines
    title.press("Enter")
    expect(title).to_have_value(name)
    assert title.bounding_box()["height"] > one_line * 1.5
    assert title.evaluate("(el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1")
