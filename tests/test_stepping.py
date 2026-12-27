"""Stepping through what a cell did: forward, back, or playing by itself, with
the code, the names, what was printed and the drawing as they were then.
What each step holds is checked in test_steps.py and rules/steps.test.js."""

import re

from conftest import needs_python
from helpers import add_cell, new_notebook, open_settings, output, run
from mywork import lab, open_file
from playwright.sync_api import expect
from test_canvas import INK, RED, SQUARE

pytestmark = needs_python

PRICES = "total = 0\nfor price in [4, 12, 7]:\n    total = total + price\n    print('So far', total)"


def step_through(cell):
    cell.get_by_role("button", name="Step through").click()
    player = cell.get_by_role("group", name="Stepping through this cell")
    expect(player).to_contain_text("1 of")
    return player


def press(player, name):
    player.get_by_role("button", name=name, exact=True).click()


def marked(cell):
    """The line of code that has just run."""
    return cell.locator(".cm-line.step-line")


def names(player):
    return {row.locator("th").inner_text(): row.locator("td").evaluate("(td) => td.firstChild.textContent") for row in player.locator("tr", has=player.page.locator("th")).all()}


def test_a_run_is_gone_through_a_line_at_a_time(page):
    new_notebook(page)
    cell = add_cell(page, "python", PRICES)
    run(page, cell)
    player = step_through(cell)
    expect(marked(cell)).to_have_text("total = 0")
    for _ in range(5):
        press(player, "Forward a step")
    expect(marked(cell)).to_have_text("    total = total + price")
    assert names(player) == {"total": "16", "price": "12"}
    expect(marked(cell)).to_have_attribute("data-beside", "total is 16, was 4")
    expect(player.locator(".output")).to_have_text("So far 4\n")
    press(player, "Back a step")
    assert names(player) == {"total": "4", "price": "12"}

    # On paper it is the cell, with all it showed.
    page.emulate_media(media="print")
    expect(player).to_be_hidden()
    expect(cell.locator(":scope > .cell-body > .output")).to_be_visible()
    page.emulate_media(media="screen")

    # Played, it goes on by itself to the end, and there it stops.
    page.evaluate("async () => (await import('/app/settings.js')).updateSettings({ stepPace: 100 })")
    press(player, "Play")
    expect(player).to_contain_text("11 of 11")
    expect(player.get_by_role("button", name="Play", exact=True)).to_be_visible()

    # Closed, the cell is as it was, with the keyboard where it was opened from.
    press(player, "Close")
    expect(player).to_have_count(0)
    expect(cell.get_by_role("button", name="Step through")).to_be_focused()
    left = cell.get_by_role("button", name="Step through").bounding_box()["x"]
    step_through(cell)
    assert player.get_by_role("button", name="Step through").bounding_box()["x"] == left   # still under the pointer
    press(player, "Step through")
    expect(player).to_have_count(0)
    # Escape closes it from anywhere, and so does Run.
    step_through(cell)
    press(player, "Run")
    expect(cell.locator(".cell-count")).to_have_text("[2]")
    expect(player).to_have_count(0)
    step_through(cell)
    page.get_by_role("heading", name="My work").click()
    page.keyboard.press("Escape")
    expect(player).to_have_count(0)
    expect(marked(cell)).to_have_count(0)
    assert output(cell).split("\n")[:3] == ["So far 4", "So far 16", "So far 23"]

    # To type is to close it too, and what is typed is kept.
    step_through(cell)
    cell.locator(".cm-content").click()
    page.keyboard.press("Control+End")
    page.keyboard.type("\n# more")
    expect(player).to_have_count(0)
    expect(cell.locator(".cm-content")).to_contain_text("# more")


def test_an_error_can_be_stepped_back_from(page):
    new_notebook(page)
    run(page, add_cell(page, "python", "def share(total, people):\n    return total / people"))
    cell = add_cell(page, "python", "for people in [2, 0]:\n    share(10, people)")
    run(page, cell)
    cell.get_by_role("button", name="Step back from here").click()
    player = cell.get_by_role("group", name="Stepping through this cell")
    # It is at the line that failed, though that is in the cell above.
    expect(player.locator(".step-error")).to_have_text("ZeroDivisionError: division by zero")
    expect(player.locator(".step-line.bad")).to_have_text("    return total / people")
    press(player, "Back a step")
    press(player, "Back a step")
    assert names(player)["people"] == "0"


def test_a_drawing_is_as_it_was_at_that_step(page):
    new_notebook(page)
    cell = add_cell(page, "python", SQUARE)
    run(page, cell)
    page.wait_for_function(f"() => ({INK})({RED})[0] > 0")
    whole = page.evaluate(INK, RED)[0]
    player = step_through(cell)
    page.wait_for_function(f"() => ({INK})({RED})[0] === 0")
    for _ in range(8):   # as far as the second side
        press(player, "Forward a step")
    page.wait_for_function(f"() => {{ const ink = ({INK})({RED})[0]; return ink > 0 && ink < {whole * 0.7}; }}")
    press(player, "Close")
    page.wait_for_function(f"() => ({INK})({RED})[0] >= {whole * 0.99}")


def test_the_line_is_in_sight_in_code_longer_than_the_window(page):
    new_notebook(page)
    cell = add_cell(page, "python", "\n".join(f"n{i} = {i}" for i in range(80)))
    run(page, cell)
    step_through(cell)
    page.keyboard.press("End")
    expect(marked(cell)).to_have_text("n79 = 79")
    expect(marked(cell)).to_be_in_viewport()


def test_it_can_be_turned_off(page):
    new_notebook(page)
    cell = add_cell(page, "python", "people = 0\nprint(10 / people)")
    run(page, cell)
    player = step_through(cell)
    open_settings(page)
    setting = page.get_by_role("checkbox", name="Step through")
    expect(setting).to_be_checked()
    setting.uncheck()
    ways_in = cell.get_by_role("button", name=re.compile("Step (through|back)"))
    expect(player).to_have_count(0)
    expect(ways_in).to_have_count(0)
    run(page, cell)
    expect(cell.locator(".error")).to_contain_text("ZeroDivisionError")
    expect(ways_in).to_have_count(0)
    setting.check()
    run(page, cell)
    expect(ways_in).to_have_count(2)


def test_a_py_file_is_stepped_through_too(page):
    lab(page, ("sums.py", PRICES.encode()))
    open_file(page, "sums.py")
    page.locator(".run-all:visible").click()
    program = page.locator(".file-cell")
    player = step_through(program)
    page.keyboard.press("End")
    assert names(player) == {"total": "23", "price": "7"}
