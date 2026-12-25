"""A .py file runs in its own page: whole, from nothing each time, with what it
shows under it and a shell on the names it has made."""

import re

import pytest
from conftest import needs_python
from helpers import PYTHON_START, add_cell, output, run, set_code
from mywork import held, item, lab, open_file, title, words
from playwright.sync_api import expect

pytestmark = needs_python


def program(page):
    return page.locator(".file-cell")


def shows(page):
    return program(page).locator(".output")


def run_file(page):
    """Press Run, and wait until the file has run. Gives what it showed."""
    page.locator(".run-all:visible").click()
    expect(page.locator(".run-all:visible")).to_be_visible(timeout=PYTHON_START)
    return output(program(page))


def write(page, name, code):
    set_code(page, words(page, name), code)


def enter(page, line):
    page.locator(".py-shell .cm-content").click()
    page.keyboard.type(line)
    page.keyboard.press("Enter")


@pytest.fixture
def ages(page):
    """ages.py open, beside a module and a table it uses."""
    lab(page, ("ages.py", b"import csv\nfrom tools import older\nages = [int(row['age']) for row in csv.DictReader(open('class.csv'))]\nprint(older(ages))\nages\n"),
        ("tools.py", b"def older(ages):\n    return [n + 1 for n in ages]\n"), ("class.csv", b"name,age\nAoife,19\nBo,24\n"))
    open_file(page, "ages.py")
    return page


def test_a_file_runs_with_the_files_beside_it_and_the_shell_has_its_names(ages):
    page = ages
    assert run_file(page).strip() == "[20, 25]"   # and not the last line's value
    expect(program(page).locator(".run-state")).to_contain_text("ms")
    page.locator(".bar-panel").get_by_role("button", name="Python", exact=True).click()
    expect(page.locator(".var-table")).to_contain_text("ages")
    enter(page, "max(ages)")
    expect(page.locator(".py-shell .output")).to_have_text(["24"], timeout=PYTHON_START)
    enter(page, "extra = 1")
    expect(page.locator(".var-table")).to_contain_text("extra")
    assert b"extra" not in held(page, "ages.py") and b"max" not in held(page, "ages.py")
    # Run again: from nothing, and the shell says so.
    run_file(page)
    expect(page.locator(".var-table")).not_to_contain_text("extra")
    expect(page.locator(".py-shell")).to_contain_text("The file ran again")


def test_each_run_starts_from_nothing_and_reads_its_modules_as_they_are(ages):
    page = ages
    run_file(page)
    open_file(page, "tools.py")
    write(page, "tools.py", "def older(ages):\n    return [n + 10 for n in ages]\n")
    open_file(page, "ages.py")
    assert run_file(page).strip() == "[29, 34]"
    write(page, "ages.py", "open('tools.py', 'w').write('def older(n): return n * 100')\nimport tools\nprint(tools.older(2))")
    assert "200" in run_file(page)
    write(page, "ages.py", "import tools\nprint(tools.older(3))\nprint(ages)")
    text = run_file(page)
    assert "300" in text and "name 'ages' is not defined" in text
    # Nor does a plot's style stay for the next.
    write(page, "ages.py", "import matplotlib.pyplot as plt\nprint(plt.rcParams['lines.linewidth'])\nplt.rcParams['lines.linewidth'] = 9")
    assert run_file(page) == run_file(page) != ""


def test_an_error_names_the_line_and_goes_to_it_and_input_and_stop_work(ages):
    page = ages
    write(page, "ages.py", "name = input('Name? ')\nprint('Hello', name)\nprint(nmae)")
    page.keyboard.press("Shift+Enter")
    field = program(page).locator(".input-row input")
    field.fill("Ada", timeout=PYTHON_START)
    field.press("Enter")
    expect(shows(page)).to_contain_text("Hello Ada")
    expect(shows(page)).to_contain_text('File "ages.py", line 3')
    expect(shows(page)).not_to_contain_text("dewcode_runtime")
    page.get_by_role("button", name="Go to line 3").click()
    page.keyboard.insert_text("while True: pass")
    expect(program(page).locator(".run-state")).to_have_text("Changed since it ran")
    page.keyboard.press("Shift+Enter")
    field.fill("Bo")
    field.press("Enter")
    page.locator(".stop").click()
    expect(shows(page)).to_contain_text("Stopped.")
    write(page, "ages.py", "x = 5\nx")
    assert "needs print()" in run_file(page)


def test_an_error_in_a_module_shows_the_module_s_line(ages):
    page = ages
    write(page, "ages.py", "from tools import older\nolder(3)")
    text = run_file(page)
    assert re.search(r'File "ages\.py", line 2.*File "/work/[^"]*tools\.py", line 2', text, re.S)


def test_the_notebook_behind_keeps_its_names_and_each_sees_what_the_other_writes(page):
    lab(page, ("make.py", b"x = 'the file'\nopen('made.txt', 'w').write(x)\n"))
    run(page, add_cell(page, "python", "x = 'the notebook'"))
    open_file(page, "make.py")
    run_file(page)
    expect(item(page, "made.txt")).to_be_visible()
    page.locator(".bar-back").click()
    cell = run(page, add_cell(page, "python", "print(x, open('made.txt').read())"))
    assert output(cell).strip() == "the notebook the file"
    run(page, add_cell(page, "python", "open('made.txt', 'w').write('the notebook again');"))
    open_file(page, "make.py")
    write(page, "make.py", "print(open('made.txt').read())")
    assert run_file(page).strip() == "the notebook again"


def test_a_file_renamed_to_py_can_run_and_one_renamed_from_it_can_t(page):
    lab(page, ("notes.txt", b"print('ran')"))
    open_file(page, "notes.txt")
    expect(page.locator(".run-all:visible")).to_have_count(0)
    title(page).fill("notes.py")
    page.keyboard.press("Enter")
    assert run_file(page).strip() == "ran"
    title(page).fill("notes.txt")
    page.keyboard.press("Enter")
    expect(page.locator(".run-all:visible")).to_have_count(0)
    expect(words(page, "notes.txt")).to_have_text("print('ran')")
