"""Bringing work in and keeping it all: one notebook added on its own opens;
several things are added and said; a .zip or a folder from the computer
becomes a plain folder of the student's; files dropped on the page are added;
and Download all keeps My work as one .zip that brings it all back."""

import datetime
import json
import re
import zipfile

from conftest import needs_python
from helpers import add_cell, new_notebook, output, run, wait_for_notebook
from playwright.sync_api import expect
from test_folders import (
    add_files,
    add_menu,
    expect_inside,
    item,
    named_notebook,
    new_folder,
    notebook_here,
    open_row,
    row_menu,
)

NOTEBOOK = {"nbformat": 4, "nbformat_minor": 5, "metadata": {}, "cells": [
    {"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [], "source": ["import pandas as pd\n", "pd.read_csv('data/marks.csv')"]}]}


def handout(path):
    """A .zip as a teacher's computer makes one: a folder, with a Mac's
    leftovers beside it."""
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("Week 3/", "")
        z.writestr("Week 3/Lab.ipynb", json.dumps(NOTEBOOK))
        z.writestr("Week 3/data/marks.csv", "name,mark\nAoife,71\n")
        z.writestr("Week 3/.DS_Store", "x")
        z.writestr("__MACOSX/Week 3/._Lab.ipynb", "x")
    return path


def notebook_file(path, name=None):
    """An .ipynb on the computer; name: the one dewcode wrote inside it."""
    path.write_text(json.dumps({**NOTEBOOK, "metadata": {"dewcode": {"name": name}} if name else {}}))
    return str(path)


@needs_python
def test_a_notebook_added_over_an_unused_one_can_be_run(page, tmp_path):
    # The unused notebook goes as the added one opens, while Python starts.
    new_notebook(page)
    path = tmp_path / "Lab.ipynb"
    path.write_text(json.dumps({**NOTEBOOK, "cells": [{**NOTEBOOK["cells"][0], "source": ["print(6 * 7)"]}]}))
    add_files(page, [str(path)])
    expect(page.locator(".nb-name")).to_have_value("Lab")
    assert "42" in output(run(page, page.locator(".cell")))


def test_one_notebook_added_opens_and_several_things_are_added_and_said(page, tmp_path):
    named_notebook(page, "Start")
    # On its own, a notebook opens. A hand-in's file name, and the number a
    # browser gives a second download, are not part of its name.
    before = page.evaluate("location.hash")
    add_files(page, [notebook_file(tmp_path / "Sam Okafor - Week 3 - Lab (1).ipynb", name="Lab")])
    page.wait_for_function("h => location.hash !== h", arg=before)
    wait_for_notebook(page)
    expect(page.locator(".nb-name")).to_have_value("Lab")
    # A file renamed on the computer keeps its new name.
    add_files(page, [notebook_file(tmp_path / "Lab final.ipynb", name="Lab")])
    expect(page.locator(".nb-name")).to_have_value("Lab final")
    # Several things at once: the page stays, and a notice says what came, a
    # file that only looks like a notebook included.
    here = page.evaluate("location.hash")
    (tmp_path / "marks.csv").write_text("name,mark\n")
    (tmp_path / "broken.ipynb").write_text("<html>Please sign in</html>")
    add_files(page, [notebook_file(tmp_path / "Quiz.ipynb"), str(tmp_path / "marks.csv"), str(tmp_path / "broken.ipynb"),
                     str(handout(tmp_path / "Week 3.zip"))])
    said = page.locator(".toast")
    expect(said).to_contain_text("Week 3")
    expect(said).to_contain_text("1 notebook and 2 files to My work")
    expect(said).to_contain_text("broken.ipynb can't be read as a notebook")
    for name in ("Quiz", "marks.csv", "broken.ipynb", "Week 3"):
        expect(item(page, name)).to_be_visible()
    assert page.evaluate("location.hash") == here
    assert page.errors == []


def test_a_folders_own_add_files_puts_a_zip_in_that_folder(page, tmp_path):
    named_notebook(page, "Start")
    new_folder(page, "Term 1")
    notebook_here(page, "Term 1", "Notes")
    zipped = str(handout(tmp_path / "Week 3.zip"))
    # From the +, a handout goes at the top, whatever is on show.
    add_files(page, [zipped])
    expect(page.locator(".toast")).to_contain_text("Added Week 3 to My work")
    row_menu(page, "Week 3", "Delete")
    # From the folder's own menu, in the folder.
    add_files(page, [zipped], folder="Term 1")
    expect(page.locator(".toast")).to_contain_text("Added Week 3 to Term 1")
    expect_inside(page, "Term 1", ["Week 3", "Notes"])
    assert page.errors == []


def test_files_dropped_on_the_page_are_added_and_not_typed_into_a_cell(page):
    named_notebook(page, "Start")
    cell = add_cell(page, "python", "x = 1")
    data = page.evaluate_handle("""() => {
        const data = new DataTransfer();
        data.items.add(new File(["name,mark\\n"], "marks.csv", { type: "text/csv" }));
        return data;
    }""")
    code = cell.locator(".cm-content")
    for event in ("dragover", "drop"):
        code.dispatch_event(event, {"dataTransfer": data})
    expect(item(page, "marks.csv")).to_be_visible()
    expect(code).to_have_text("x = 1")
    assert page.errors == []


def test_a_zip_becomes_a_plain_folder_and_adding_it_again_asks(page, tmp_path):
    named_notebook(page, "Start")
    zipped = handout(tmp_path / "Week 3.zip")
    page.locator("#add-files").set_input_files(str(zipped))
    expect(page.locator(".toast")).to_contain_text("Added Week 3 to My work: 1 notebook and 1 file. Left out 2 hidden files")
    open_row(page, "Week 3")
    expect(item(page, "Lab")).to_be_visible()
    open_row(page, "data")
    expect(item(page, "marks.csv")).to_be_visible()
    expect(item(page, ".DS_Store")).to_have_count(0)
    expect(item(page, "__MACOSX")).to_have_count(0)
    # Added again: the same question as for files. Keep both is how a
    # student starts over from the teacher's copy.
    page.locator("#add-files").set_input_files(str(zipped))
    dialog = page.get_by_role("dialog", name="My work already has a folder called Week 3")
    dialog.get_by_role("button", name="Keep both").click()
    expect(item(page, "Week 3 2")).to_be_visible()
    assert page.errors == []


def test_a_zip_of_loose_files_is_named_for_the_zip(page, tmp_path):
    named_notebook(page, "Start")
    path = tmp_path / "data pack.zip"
    with zipfile.ZipFile(path, "w") as z:     # stored, not deflated
        z.writestr("a.csv", "x\n1\n")
        z.writestr("b.csv", "y\n2\n")
    page.locator("#add-files").set_input_files(str(path))
    expect(page.locator(".toast")).to_contain_text("Added data pack to My work: 2 files.")
    open_row(page, "data pack")
    expect(item(page, "a.csv")).to_be_visible()
    expect(item(page, "b.csv")).to_be_visible()
    assert page.errors == []


def test_a_folder_from_the_computer_is_copied_in_with_what_it_holds(page, tmp_path):
    named_notebook(page, "Start")
    project = tmp_path / "Project"
    (project / "pages").mkdir(parents=True)
    (project / "notes.ipynb").write_text(json.dumps(NOTEBOOK))
    (project / "pages" / "index.html").write_text("<p>hi</p>")
    (project / ".git").mkdir()
    (project / ".git" / "HEAD").write_text("ref")
    add_menu(page, "Add a folder…")
    page.locator("#add-folder").set_input_files(str(project))
    expect(page.locator(".toast")).to_contain_text("Added Project to My work: 1 notebook and 1 file.")
    open_row(page, "Project")
    expect(item(page, "notes")).to_be_visible()
    open_row(page, "pages")
    expect(item(page, "index.html")).to_be_visible()
    expect(item(page, ".git")).to_have_count(0)
    assert page.errors == []


def test_download_all_keeps_my_work_and_brings_it_back(page, tmp_path):
    named_notebook(page, "Start")
    new_folder(page, "Week 2")
    page.locator("#add-files").set_input_files(str(handout(tmp_path / "Week 3.zip")))
    expect(item(page, "Week 3")).to_be_visible()
    foot = page.locator(".library-foot")
    expect(foot.locator(".download-all")).to_contain_text("Last downloaded: never")
    with page.expect_download() as info:
        foot.get_by_role("button", name="Download all").click()
    today = datetime.date.today().isoformat()
    assert info.value.suggested_filename == f"My work - {today}.zip"
    path = tmp_path / "all.zip"
    info.value.save_as(path)
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        assert sorted(n for n in z.namelist() if not n.endswith("/")) == [
            "My work/Start.ipynb", "My work/Week 3/Lab.ipynb", "My work/Week 3/data/marks.csv"]
        assert "My work/Week 2/" in z.namelist()     # empty folders too
    expect(foot.locator(".download-all")).to_contain_text("Last downloaded: today")

    # A wiped browser: everything gone. The .zip brings it back where it was,
    # not inside a folder called My work.
    for name in ("Week 2", "Week 3", "Start"):
        row_menu(page, name, "Delete")
        expect(item(page, name)).to_have_count(0)
    page.locator("#add-files").set_input_files(str(path))
    for name in ("Start", "Week 2", "Week 3"):
        expect(item(page, name)).to_be_visible()
    expect(item(page, "My work")).to_have_count(0)
    open_row(page, "Week 3")
    open_row(page, "data")
    expect(item(page, "marks.csv")).to_be_visible()
    assert page.errors == []


def test_download_all_turns_rust_after_a_week_of_changes_and_never_interrupts(page):
    page.clock.install(time=datetime.datetime(2026, 9, 1, 9, 0))
    named_notebook(page, "Start")
    line = page.locator(".download-all .library-foot-note")
    expect(line).to_have_text("Last downloaded: never")
    page.clock.fast_forward(8 * 24 * 60 * 60 * 1000)
    page.reload()
    expect(line).to_have_text("Never downloaded, after a week of work")
    expect(page.locator(".download-all")).to_have_class(re.compile(r"\bstale\b"))
    expect(page.get_by_role("dialog")).to_have_count(0)
    # Downloaded, the line goes quiet; a week after the next change it turns again.
    with page.expect_download():
        page.locator(".download-all").click()
    expect(line).to_have_text("Last downloaded: today")
    expect(page.locator(".download-all")).not_to_have_class(re.compile(r"\bstale\b"))
    page.locator(".nb-name").fill("Start again")
    expect(item(page, "Start again")).to_be_visible()
    expect(page.locator(".saved-note")).to_have_text("Saved in this browser")
    page.clock.fast_forward(8 * 24 * 60 * 60 * 1000)
    page.reload()
    expect(line).to_have_text("Last downloaded: 8 days ago, changed since")
    expect(page.locator(".download-all")).to_have_class(re.compile(r"\bstale\b"))
    assert page.errors == []
