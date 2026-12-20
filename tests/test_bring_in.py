"""Bringing work in and keeping it all: a .zip or a folder from the computer
opens as a plain folder of the student's, and Download all keeps My work as
one .zip that brings it all back."""

import datetime
import json
import re
import zipfile

from playwright.sync_api import expect
from test_folders import add_menu, item, named_notebook, new_folder, open_row, row_menu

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


def test_a_zip_opens_as_a_plain_folder_and_opening_it_again_asks(page, tmp_path):
    named_notebook(page, "Start")
    zipped = handout(tmp_path / "Week 3.zip")
    page.locator("#open-file").set_input_files(str(zipped))
    expect(page.locator(".toast")).to_contain_text("Opened Week 3: 1 notebook and 1 file. Left out 2 hidden files")
    open_row(page, "Week 3")
    expect(item(page, "Lab")).to_be_visible()
    open_row(page, "data")
    expect(item(page, "marks.csv")).to_be_visible()
    expect(item(page, ".DS_Store")).to_have_count(0)
    expect(item(page, "__MACOSX")).to_have_count(0)
    # Opened again: the same question as for files. Keep both is how a
    # student starts over from the teacher's copy.
    page.locator("#open-file").set_input_files(str(zipped))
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
    page.locator("#open-file").set_input_files(str(path))
    expect(page.locator(".toast")).to_contain_text("Opened data pack: 2 files.")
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
    expect(page.locator(".toast")).to_contain_text("Opened Project: 1 notebook and 1 file.")
    open_row(page, "Project")
    expect(item(page, "notes")).to_be_visible()
    open_row(page, "pages")
    expect(item(page, "index.html")).to_be_visible()
    expect(item(page, ".git")).to_have_count(0)
    assert page.errors == []


def test_download_all_keeps_my_work_and_brings_it_back(page, tmp_path):
    named_notebook(page, "Start")
    new_folder(page, "Week 2")
    page.locator("#open-file").set_input_files(str(handout(tmp_path / "Week 3.zip")))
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
    page.locator("#open-file").set_input_files(str(path))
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
