"""Whole tasks: a person's way through dewcode from one end to the other, in a
real browser with real Python. A few faults only show when one thing follows
another. (The sixth, a notebook made, run and downloaded with the keyboard
alone, is in test_accessibility.py.)"""

import contextlib
import json
import zipfile

from conftest import needs_python
from helpers import (
    PYTHON_START,
    add_cell,
    download_as,
    new_notebook,
    output,
    restart_python,
    run,
    set_code,
    shown,
    wait_for_notebook,
)
from mywork import add_files, item, made, new_folder, open_row, picture, title
from playwright.sync_api import expect
from realfolder import STAND_IN, files, keep_in_folder, look, saved, start, wait_text, window, write


def code(source):
    return {"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [], "source": source}


@contextlib.contextmanager
def another_computer(browser, site_url):
    """A page in a browser that has never opened dewcode."""
    context = browser.new_context(base_url=site_url, accept_downloads=True)
    try:
        yield context.new_page()
    finally:
        context.close()


def run_all(page, last):
    page.get_by_role("button", name="Run all").click()
    expect(shown(page).locator(".cell .cell-count").last).to_have_text(last, timeout=PYTHON_START)


@needs_python
def test_a_first_visit(page):
    # The cell in the intro is changed and run before anything else is read.
    page.goto("")
    first = page.locator("#intro")
    set_code(page, first.get_by_role("textbox", name="Python, a cell to try"), 'name = "Aoife"\nprint("Hello,", name)')
    first.get_by_role("button", name="Run").click()     # before Python has started
    expect(first.locator(".output")).to_have_text("Hello, Aoife", timeout=PYTHON_START)
    # The Tour under it, whose Python ran that, has none of its names.
    cell = page.locator("#cells .cell[data-kind='python']").first
    set_code(page, cell.locator(".cm-content"), '"name" in globals()')
    page.keyboard.press("Shift+Enter")
    expect(cell.locator(".output")).to_have_text("False")
    # What was typed goes along, and it is no longer a first visit.
    first.get_by_role("button", name="Carry on in my own notebook").click()
    wait_for_notebook(page)
    expect(shown(page).locator(".cell .cm-content")).to_have_text('name = "Aoife"print("Hello,", name)')
    expect(first).to_be_hidden()
    page.get_by_role("textbox", name="Notebook name").fill("My first notebook")
    run(page, shown(page).locator(".cell").first)
    run(page, add_cell(page, "python", "len(name)"))
    # The next day, dewcode opens at that notebook, as it was left.
    page.goto("about:blank")
    page.goto("")
    wait_for_notebook(page)
    expect(page.get_by_role("textbox", name="Notebook name")).to_have_value("My first notebook")
    assert [output(cell).strip() for cell in shown(page).locator(".cell").all()] == ["Hello, Aoife", "5"]
    assert page.errors == []


@needs_python
def test_a_class(page, browser, site_url, tmp_path):
    handout = tmp_path / "Week 3.zip"
    with zipfile.ZipFile(handout, "w") as z:
        z.writestr("Week 3/Lab.ipynb", json.dumps({"nbformat": 4, "nbformat_minor": 5, "metadata": {}, "cells": [
            {"cell_type": "markdown", "metadata": {}, "source": "# Marks"},
            code("import csv\nfrom helper import mean\nmarks = [int(row['mark']) for row in csv.DictReader(open('data/marks.csv'))]"),
            code("mean(marks)"), code("# Your answer: the highest mark\n")]}))
        z.writestr("Week 3/helper.py", "def mean(marks):\n    return sum(marks) / len(marks)\n")
        z.writestr("Week 3/data/marks.csv", "name,mark\nAoife,71\nSam,64\n")
    # The student opens what the teacher sent, runs it, and answers.
    page.goto("#/new")
    wait_for_notebook(page)
    add_files(page, [str(handout)])
    open_row(page, "Week 3")
    item(page, "Lab").locator(".tree-name").click()
    expect(page.locator(".nb-name:visible")).to_have_value("Lab")
    run_all(page, "[3]")
    assert "67.5" in output(shown(page).locator(".cell").nth(2))
    answer = shown(page).locator(".cell").nth(3)
    set_code(page, answer.locator(".cm-content"), "max(marks)")
    run(page, answer)
    page.get_by_role("button", name="Download or share").click()
    page.get_by_role("dialog", name="Download or share").get_by_label("Your name, for files you hand in").fill("Sam Okafor")
    handed_in = download_as(page, "and the files it uses (.zip)")
    assert handed_in.suggested_filename == "Sam Okafor - Week 3 - Lab.zip"
    path = tmp_path / handed_in.suggested_filename
    handed_in.save_as(path)
    # The teacher sees the answer without running anything, and gets it again.
    with another_computer(browser, site_url) as teacher:
        new_notebook(teacher)
        add_files(teacher, [str(path)])
        open_row(teacher, "Sam Okafor - Week 3 - Lab")
        item(teacher, "Lab").locator(".tree-name").click()
        expect(teacher.locator(".nb-name:visible")).to_have_value("Lab")
        answer = shown(teacher).locator(".cell").nth(3)
        assert output(answer).strip() == "71"
        run_all(teacher, "[3]")
        assert output(answer).strip() == "71"
    assert page.errors == []


@needs_python
def test_something_goes_wrong(page):
    new_notebook(page)
    marks = add_cell(page, "python", "marks = {'Aoife': 71}")
    total = add_cell(page, "python", "total = 0\nfor name in marks:\n    total += mraks[name]\ntotal")
    run(page, marks)
    run(page, total)
    error = total.locator(".output .error")
    expect(error).to_contain_text("mraks")
    expect(error).to_contain_text("line 3")
    expect(error).to_contain_text("Did you mean: 'marks'?")
    expect(error.locator(".hint")).to_contain_text("check the spelling")
    set_code(page, total.locator(".cm-content"), "total = 0\nfor name in marks:\n    total += marks[name]\ntotal")
    run(page, total)
    assert output(total).strip() == "71"
    # An endless loop is stopped, and what was worked out is still there.
    loop = add_cell(page, "python", "n = 0\nwhile n < 10:\n    total = total + 0")
    loop.locator(".run-button").click()
    page.wait_for_timeout(500)
    page.get_by_role("button", name="Stop", exact=True).click()
    expect(loop.locator(".output .error")).to_contain_text("Stopped", timeout=15_000)
    set_code(page, loop.locator(".cm-content"), "n = 0\nwhile n < 10:\n    n = n + 1\nn, total")
    run(page, loop)
    assert output(loop).strip() == "(10, 71)"
    # From the top, in a Python that has forgotten everything.
    restart_python(page)
    run_all(page, "[3]")
    assert output(loop).strip() == "(10, 71)"
    assert page.errors == []


def test_a_web_page(page, tmp_path):
    new_notebook(page)
    page.locator(".nb-name:visible").fill("Lab")
    new_folder(page, "images")
    (tmp_path / "cat.png").write_bytes(picture(12, 7))
    add_files(page, [str(tmp_path / "cat.png")], folder="images")
    cell = add_cell(page, "web", '<title>My cat</title>\n<h1>Cat</h1>\n<img src="images/cat.png" alt="A cat">',
                    css="h1 { color: rgb(1, 2, 3); }", js="document.querySelector('h1').textContent += '!';")

    def expect_whole(shown):
        expect(shown.get_by_role("heading")).to_have_text("Cat!")
        expect(shown.get_by_role("heading")).to_have_css("color", "rgb(1, 2, 3)")
        assert shown.get_by_role("img", name="A cat").evaluate("(i) => i.decode().then(() => i.naturalWidth)") == 12

    run(page, cell)
    expect_whole(cell.locator("iframe.web-frame").content_frame)
    cell.get_by_role("button", name="More for this cell").click()
    page.get_by_role("menuitem", name="Make a project of it").click()
    expect(title(page)).to_have_value("index.html")
    expect_whole(made(page))
    # All of it, on a computer that has no dewcode.
    with page.expect_download() as info:
        page.get_by_role("button", name="Download all").click()
    info.value.save_as(tmp_path / "site.zip")
    with zipfile.ZipFile(tmp_path / "site.zip") as z:
        z.extractall(tmp_path / "site")
    assert page.errors == []
    page.goto((tmp_path / "site" / "My work" / "My cat" / "index.html").as_uri())
    expect_whole(page)


def carry(here, there):
    """What a syncing program does with the folder: there becomes as it is here."""
    for path in files(here):
        if not path.endswith("/"):
            write(there, path, here.evaluate("(p) => disk.read(p)", path))


@needs_python
def test_two_computers(page, browser, site_url):
    page.add_init_script(STAND_IN)
    start(page, "Lab")
    run(page, add_cell(page, "python", 'open("marks.csv", "w").write("Aoife,71\\n")'))
    wait_text(page, "marks.csv", "Aoife")
    wait_text(page, "Lab.ipynb", "marks.csv")
    with another_computer(browser, site_url) as there:
        # At home: the same folder, in a dewcode that has never seen it.
        there.add_init_script(STAND_IN)
        there.goto("")
        carry(page, there)
        keep_in_folder(there)
        window(there).get_by_role("button", name="Use this folder").click()
        window(there).get_by_role("button", name="Done").click()
        item(there, "Lab").locator(".tree-name").click()
        wait_for_notebook(there)
        cell = run(there, add_cell(there, "python", 'open("marks.csv", "a").write("Bob,58\\n")\nopen("marks.csv").read()'))
        assert output(cell) == "'Aoife,71\\nBob,58\\n'"
        saved(there)
        wait_text(there, "marks.csv", "Bob")
        wait_text(there, "Lab.ipynb", "Bob")
        carry(there, page)
    # Back at the first, where the notebook was left open.
    look(page)
    expect(shown(page).locator(".cell")).to_have_count(2)
    expect(shown(page).locator(".cell .output").last).to_contain_text("Bob,58")
    assert output(run(page, add_cell(page, "python", 'len(open("marks.csv").readlines())'))) == "2"
    assert page.errors == []
