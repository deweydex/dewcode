"""Folders that hold notebooks: My work in the column, the same tree Python
sees under /work. Moving, renaming and deleting there keeps work, and code
runs in its notebook's folder."""

from conftest import needs_python
from helpers import add_cell, new_notebook, output, restart_python, run, wait_for_notebook
from playwright.sync_api import expect


def tree(page):
    return page.get_by_role("tree", name="My work")


def item(page, name):
    return tree(page).get_by_role("treeitem", name=name, exact=True)


def add_menu(page, choice):
    page.get_by_role("button", name="New notebook, folder or files").click()
    page.get_by_role("menuitem", name=choice).click()


def row_menu(page, name, choice):
    item(page, name).locator(":scope > .tree-row .column-more").click()
    page.get_by_role("menuitem", name=choice, exact=True).click()


def named_notebook(page, name):
    new_notebook(page)
    page.locator(".nb-name").fill(name)
    expect(item(page, name)).to_be_visible()
    page.wait_for_selector(".saved-note:text('Saved in ')")


def new_folder(page, name, inside=None):
    if inside:
        row_menu(page, inside, "New folder here")
    else:
        add_menu(page, "New folder")
    box = page.locator(".tree-rename")
    expect(box).to_be_focused()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type(name)
    page.keyboard.press("Enter")
    expect(item(page, name)).to_be_visible()


def notebook_here(page, folder, name):
    before = page.evaluate("location.hash")
    row_menu(page, folder, "New notebook here")
    page.wait_for_function("h => location.hash !== h && location.hash.startsWith('#/n/')", arg=before)
    wait_for_notebook(page)
    page.locator(".nb-name").fill(name)
    expect(tree(page).locator("[aria-current=page] > .tree-row .tree-name")).to_have_text(name)
    page.wait_for_selector(".saved-note:text('Saved in ')")


def add_files(page, files, folder=None):
    with page.expect_file_chooser() as chooser:
        if folder:
            row_menu(page, folder, "Add files here…")
        else:
            add_menu(page, "Add files…")
    chooser.value.set_files(files)


def open_row(page, name):
    row = item(page, name)
    if row.get_attribute("aria-expanded") != "true":
        row.locator(":scope > .tree-row").click()
    expect(row).to_have_attribute("aria-expanded", "true")
    return row


def move_to(page, name, folder, anyway=False):
    row_menu(page, name, "Move to…")
    page.get_by_role("dialog").get_by_label(folder).check()
    page.get_by_role("dialog").get_by_role("button", name="Move").click()
    if anyway:
        page.get_by_role("dialog", name="This will break a path in your code").get_by_role("button", name="Move anyway").click()
    expect(page.get_by_role("dialog")).to_have_count(0)


def expect_inside(page, folder, names):
    """The names directly inside a folder, as the tree shows them, in order."""
    expect(item(page, folder).locator(":scope > [role=group] > [role=treeitem] > .tree-row .tree-name")).to_have_text(names)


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
    page.locator(".nb-name").fill("Lab 3")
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
    expect(page.locator(".nb-name")).to_have_value("Lab two")
    # The title can't take a name already there either; it is let go on leaving.
    page.locator(".nb-name").fill("First")
    expect(page.locator(".name-note")).to_be_visible()
    page.locator(".nb-name").blur()
    expect(page.locator(".nb-name")).to_have_value("Lab two")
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
    expect(page.locator(".nb-name")).to_have_value("Lab")
    # Deleting the folder takes the notebook on show with it; Undo brings both back.
    item(page, "Week 3").focus()
    page.keyboard.press("Delete")
    toast = page.locator(".toast")
    expect(toast).to_contain_text("Week 3")
    expect(page.locator(".nb-name")).to_have_value("Keep")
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
    expect(page.locator(".nb-name")).to_have_value("Alpha")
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
    # A .ipynb added is a notebook.
    nb = tmp_path / "Given.ipynb"
    nb.write_text('{"cells": [{"cell_type": "markdown", "metadata": {}, "source": ["# Hello"]}], "metadata": {}, "nbformat": 4, "nbformat_minor": 5}')
    add_files(page, [str(nb)])
    expect(item(page, "Given")).to_be_visible()
    assert page.errors == []


def test_moving_a_file_that_code_names_warns_first(page, tmp_path):
    new_notebook(page)
    page.locator(".nb-name").fill("Lab")
    add_cell(page, "python", "rows = open('data.csv').read()")
    page.wait_for_selector(".saved-note:text('Saved in ')")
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


def test_the_column_is_as_wide_as_it_is_dragged_and_stays_so(page):
    new_notebook(page)
    edge = page.get_by_role("separator", name="Column width")
    before = page.locator("#column").bounding_box()["width"]
    edge.focus()
    for _ in range(4):
        page.keyboard.press("ArrowRight")
    after = page.locator("#column").bounding_box()["width"]
    assert after == before + 64
    # Dragged, it follows the pointer.
    box = edge.bounding_box()
    x = box["x"] + box["width"] / 2
    page.mouse.move(x, 300)
    page.mouse.down()
    page.mouse.move(x - 30, 300, steps=3)
    page.mouse.up()
    after -= 30
    assert page.locator("#column").bounding_box()["width"] == after
    # Kept, and drawn at that width from the start, not widened once the
    # column is built.
    # (The script runs in every frame, cells' frames too, which have no column.)
    page.add_init_script("""document.addEventListener("DOMContentLoaded", () => {
      const column = document.getElementById("column");
      if (column) window.firstWidth = column.getBoundingClientRect().width; })""")
    page.reload()
    expect(page.locator("#column")).to_be_visible()
    assert abs(page.evaluate("window.firstWidth") - after) < 2
    assert abs(page.locator("#column").bounding_box()["width"] - after) < 2
    # A double-click goes back to the width it came with.
    edge.dblclick()
    assert page.locator("#column").bounding_box()["width"] == before
    assert page.errors == []


@needs_python
def test_code_runs_in_its_notebooks_folder_and_sees_the_tree(page, tmp_path):
    named_notebook(page, "Start")
    new_folder(page, "Week 3")
    data = tmp_path / "data.csv"
    data.write_text("a,b\n1,2\n")
    add_files(page, [str(data)], folder="Week 3")
    notebook_here(page, "Week 3", "Lab")
    cell = add_cell(page, "python", "import os\nprint(os.getcwd())\nprint(open('data.csv').read().splitlines()[1])\nprint(sorted(os.listdir('/work')))")
    run(page, cell)
    lines = output(cell).splitlines()
    assert lines[0] == "/work/Week 3"
    assert lines[1] == "1,2"
    assert "Start.ipynb" in lines[2] and "Week 3" in lines[2]
    # Its own .ipynb can be read, not written.
    own = add_cell(page, "python", "import json\nprint(len(json.load(open('Lab.ipynb'))['cells']))\ntry:\n    open('Lab.ipynb', 'w')\nexcept PermissionError:\n    print('read-only')")
    run(page, own)
    assert output(own).split() == ["2", "read-only"]
    assert page.errors == []


@needs_python
def test_what_code_writes_and_deletes_is_kept_and_imports_from_its_folder(page):
    new_notebook(page)
    cell = add_cell(page, "python", "import os\nos.makedirs('out', exist_ok=True)\nwith open('out/result.txt', 'w') as f:\n    f.write('done')\nwith open('helper.py', 'w') as f:\n    f.write('def twice(n):\\n    return 2 * n\\n')\nimport helper\nhelper.twice(21)")
    run(page, cell)
    assert output(cell).strip() == "42"
    expect(item(page, "helper.py")).to_be_visible()
    expect(item(page, "out")).to_be_visible()
    open_row(page, "out")
    expect(item(page, "result.txt")).to_be_visible()
    # Deleted by code: in Recently deleted, like a delete in the column.
    gone = add_cell(page, "python", "os.remove('helper.py')")
    run(page, gone)
    expect(item(page, "helper.py")).to_have_count(0)
    open_row(page, "Recently deleted")
    expect(item(page, "Recently deleted").get_by_role("treeitem", name="helper.py")).to_be_visible()
    # Kept: after a restart, Python starts from what was kept.
    restart_python(page)
    check = add_cell(page, "python", "import os\nprint(open('out/result.txt').read(), os.path.exists('helper.py'))")
    run(page, check)
    assert "done False" in output(check)
    assert page.errors == []


@needs_python
def test_a_move_in_the_column_reaches_python_at_once(page):
    named_notebook(page, "Lab")
    first = add_cell(page, "python", "open('notes.txt', 'w').write('hi')")
    run(page, first)
    expect(item(page, "notes.txt")).to_be_visible()
    new_folder(page, "Week 3")
    move_to(page, "notes.txt", "Week 3", anyway=True)  # the first cell names it
    check = add_cell(page, "python", "import os\nprint(os.path.exists('notes.txt'), open('Week 3/notes.txt').read())")
    run(page, check)
    assert output(check).strip() == "False hi"
    # Moving the notebook moves where its code runs.
    move_to(page, "Lab", "Week 3", anyway=True)  # the second cell names Week 3/notes.txt
    where = add_cell(page, "python", "print(os.getcwd(), open('notes.txt').read())")
    run(page, where)
    assert output(where).strip() == "/work/Week 3 hi"
    assert page.errors == []


@needs_python
def test_renaming_the_folder_a_notebook_is_in_keeps_its_files_beside_its_code(page):
    named_notebook(page, "Start")
    new_folder(page, "Week 3")
    notebook_here(page, "Week 3", "Lab")
    run(page, add_cell(page, "python", "import os\nopen('marks.csv', 'w').write('Aoife,71')\nos.makedirs('data')\nos.chdir('data')"))
    row_menu(page, "Week 3", "Rename")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("Week three")
    page.keyboard.press("Enter")
    expect(page.locator(".nb-where")).to_have_text("/work/Week three/")
    cell = run(page, add_cell(page, "python", "print(os.getcwd(), sorted(os.listdir()), sorted(os.listdir('..')))"))
    assert output(cell).strip() == "/work/Week three ['Lab.ipynb', 'data', 'marks.csv'] ['Start.ipynb', 'Week three']"
    assert page.errors == []
