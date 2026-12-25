"""The shell, under the names in the panel: a line of Python on the names the
cells have made, with nothing of it in the notebook."""

import pytest
from conftest import needs_python
from helpers import PYTHON_START, add_cell, new_notebook, restart_python, run, shown
from playwright.sync_api import expect

pytestmark = needs_python


@pytest.fixture
def shell(page):
    """A notebook with one cell run, and the shell open beside it."""
    new_notebook(page)
    run(page, add_cell(page, "python", "names = ['Aoife', 'Bo']"))
    page.locator(".bar-panel").get_by_role("button", name="Python", exact=True).click()
    return page.locator(".py-shell")


def enter(page, line):
    page.locator(".py-shell .cm-content").click()
    page.keyboard.type(line)
    page.keyboard.press("Enter")


def answers(shell):
    return shell.locator(".output")


def test_a_line_answers_from_the_cells_names_and_stays_out_of_the_notebook(page, shell):
    enter(page, "len(names)")
    expect(answers(shell)).to_have_text(["2"], timeout=PYTHON_START)
    enter(page, "first = names[0]")
    expect(page.locator(".var-table")).to_contain_text("first")
    page.keyboard.type("first")   # the keyboard has stayed in the shell
    page.keyboard.press("Enter")
    expect(answers(shell)).to_have_text(["2", "", "'Aoife'"])
    expect(shown(page).locator(".cell")).to_have_count(1)
    expect(page.locator("#cells .cell-count")).to_have_text("[1]")
    assert "first" not in page.locator("#cells").inner_text()


def test_lines_typed_ahead_are_answered_in_order(page, shell):
    for line in ("import time; time.sleep(2)", "n = 5", "n * 2"):
        enter(page, line)
    expect(answers(shell)).to_have_text(["", "", "10"], timeout=PYTHON_START)
    expect(page.get_by_role("button", name="Stop")).to_be_hidden()


def test_a_block_goes_on_until_a_blank_line(page, shell):
    enter(page, "for n in names:")
    page.keyboard.type("print(n)")
    page.keyboard.press("Enter")
    expect(answers(shell)).to_have_count(0)
    page.keyboard.press("Enter")
    expect(answers(shell)).to_have_text(["Aoife\nBo"], timeout=PYTHON_START)


def test_the_up_arrow_brings_back_a_line_to_mend(page, shell):
    enter(page, "len(name)")
    expect(answers(shell)).to_contain_text(["NameError"], timeout=PYTHON_START)
    expect(answers(shell)).to_contain_text(["<shell 1>"])
    page.keyboard.type("half")
    line = page.locator(".py-shell .cm-content")
    page.keyboard.press("Escape")
    page.keyboard.press("ArrowUp")
    expect(line).to_have_text("len(name)")
    page.keyboard.press("ArrowDown")
    expect(line).to_have_text("half")


def test_input_is_answered_in_the_shell_and_a_long_line_can_be_stopped(page, shell):
    enter(page, "input('Who? ')")
    page.get_by_label("Who?").fill("Cai")
    page.keyboard.press("Enter")
    expect(answers(shell).last).to_contain_text("'Cai'")
    enter(page, "while True: pass")
    page.get_by_role("button", name="Stop").click()
    expect(answers(shell).last).to_contain_text("Stopped.")
    enter(page, "len(names)")
    expect(answers(shell).last).to_have_text("2")


def test_python_starting_again_is_said_in_the_shell(page, shell):
    enter(page, "names")
    expect(answers(shell)).to_have_text(["['Aoife', 'Bo']"], timeout=PYTHON_START)
    restart_python(page)
    expect(shell).to_contain_text("Python started again")
    enter(page, "names")
    expect(answers(shell).last).to_contain_text("NameError", timeout=PYTHON_START)


def test_the_shell_is_as_tall_as_it_was_dragged_to(page, shell):
    edge = page.get_by_role("separator", name="Shell height")
    before = shell.bounding_box()["height"]
    box = edge.bounding_box()
    page.mouse.move(box["x"] + 50, box["y"] + 5)
    page.mouse.down()
    page.mouse.move(box["x"] + 50, box["y"] - 75)
    page.mouse.up()
    dragged = shell.bounding_box()["height"]
    assert abs(dragged - before - 80) <= 2
    edge.focus()
    page.keyboard.press("ArrowDown")
    assert abs(shell.bounding_box()["height"] - dragged + 16) <= 1
    page.reload()
    page.locator(".bar-panel").get_by_role("button", name="Python", exact=True).click()
    assert abs(shell.bounding_box()["height"] - dragged + 16) <= 1
    assert page.errors == []


def test_a_file_opened_from_the_notebook_shows_the_notebooks_python(page, shell):
    column = page.locator("#column")
    run(page, add_cell(page, "python", "open('a.txt', 'w').write('words');"))
    column.get_by_role("link", name="a.txt").click()
    python = page.locator(".bar-panel").get_by_role("button", name="Python", exact=True)
    python.click()
    expect(page.locator(".var-table:visible")).to_contain_text("names")
    expect(page.get_by_role("button", name="Restart and run all")).to_have_count(0)
    page.locator(".bar-back").click()
    expect(page.locator(".var-table:visible")).to_contain_text("names")
    expect(page.get_by_role("button", name="Restart and run all")).to_be_visible()
    assert page.errors == []
