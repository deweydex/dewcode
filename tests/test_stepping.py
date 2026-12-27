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


def stepper(page):
    """What the panel has while stepping."""
    return page.get_by_role("group", name="Stepping through the cell")


def step_through(cell):
    cell.get_by_role("button", name="Step through").click()
    player = stepper(cell.page)
    expect(player).to_contain_text("Step 1 of")
    return player


def press(player, name):
    player.get_by_role("button", name=name, exact=True).click()


def marked(cell):
    """The line of code that has just run."""
    return cell.locator(".cm-line.step-line")


def names(player):
    """Each name, and the value it has now."""
    return {row.get_attribute("data-name"): row.locator(".step-value.now").inner_text() for row in player.locator("[data-name]").all()}


def test_a_run_is_gone_through_a_line_at_a_time(page):
    new_notebook(page)
    cell = add_cell(page, "python", PRICES)
    run(page, cell)
    player = step_through(cell)
    expect(marked(cell)).to_have_text("total = 0")
    for _ in range(5):
        press(player, "Next")
    expect(marked(cell)).to_have_text("    total = total + price")
    assert names(player) == {"total": "16", "price": "12"}
    expect(marked(cell)).to_have_attribute("data-beside", "total is 16, was 4")
    assert player.locator("[data-name=total] .step-value").all_inner_texts() == ["0", "4", "16", "23"]
    expect(player).to_contain_text("Turn 2 of 3")
    # What the cell printed is in its place, with what is still to come faint.
    expect(cell.locator(".step-output .step-later")).to_have_text("So far 16\nSo far 23\n")
    press(player, "Back")
    assert names(player) == {"total": "4", "price": "12"}
    # A value goes to the line that made it.
    player.get_by_role("button", name="23", exact=True).click()
    expect(player).to_contain_text("Step 9 of 11")
    expect(marked(cell)).to_have_text("    total = total + price")

    # On paper it is the cell, with all it showed.
    page.emulate_media(media="print")
    expect(player).to_be_hidden()
    expect(cell.locator(":scope > .cell-body > .output:not(.step-output)")).to_be_visible()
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
    assert cell.get_by_role("button", name="Step through").bounding_box()["x"] == left   # still under the pointer
    cell.get_by_role("button", name="Step through").click()
    expect(player).to_have_count(0)
    # Escape closes it from anywhere, and so does Run.
    step_through(cell)
    cell.get_by_role("button", name="Run", exact=True).click()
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
    player = stepper(page)
    # It is at the line that failed, though that is in the cell above.
    expect(player.locator(".step-error")).to_have_text("ZeroDivisionError: division by zero")
    expect(player.locator(".step-line.bad")).to_have_text("    return total / people")
    press(player, "Back")
    press(player, "Back")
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
        press(player, "Next")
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


def test_the_page_keeps_still_for_a_function_far_away(page):
    new_notebook(page)
    far = "\n".join(f"n{i} = 0" for i in range(60))
    cell = add_cell(page, "python", f"def double(n):\n    n = n * 2\n    return n\n\n{far}\nfor size in [3, 4]:\n    size = double(size)")
    run(page, cell)
    player = step_through(cell)
    page.keyboard.press("End")
    player.get_by_role("button", name="8", exact=True).click()   # the last line, in the second turn
    page.wait_for_timeout(700)
    was = page.evaluate("scrollY")
    for _ in range(3):
        press(player, "Back")
    # The line that called it waits in sight, and the function is in the panel.
    expect(player.locator(".step-code .step-line")).to_have_text("def double(n):")
    expect(cell.locator(".cm-line.step-waits")).to_be_in_viewport()
    assert player.locator("[data-name=n] .step-value").all_inner_texts() == ["4", "8"]
    assert page.evaluate("scrollY") == was
    press(player, "Finish double")
    expect(marked(cell)).to_have_text("    size = double(size)")
    assert page.evaluate("scrollY") == was


def test_the_panel_is_as_it_was_afterwards(page):
    new_notebook(page)
    cell = add_cell(page, "python", PRICES)
    run(page, cell)
    panel = page.locator("#panel")
    expect(panel).to_be_hidden()
    press(step_through(cell), "Close")
    expect(panel).to_be_hidden()
    # To look something up leaves the step where it is; to shut the panel ends it.
    player = step_through(cell)
    press(player, "Next")
    page.locator("[data-panel=reference]:visible").click()
    page.locator("[data-panel=python]:visible").click()
    expect(player).to_contain_text("Step 2 of 11")
    page.locator("[data-panel=python]:visible").click()
    expect(panel).to_be_hidden()
    expect(marked(cell)).to_have_count(0)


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


def test_a_drawing_being_stepped_through_stays_until_a_web_page_is_asked_for(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    drawing = add_cell(page, "python", SQUARE)
    run(page, drawing)
    web = add_cell(page, "web", "<h1>Tides</h1>")
    web.get_by_role("button", name="Show on the Canvas", exact=True).click()
    on_canvas = page.locator("#panel .site-canvas")
    expect(on_canvas).to_be_visible()
    player = step_through(drawing)
    expect(on_canvas).to_be_hidden()
    # To write in the Web cell isn't to ask for its page.
    web.locator(".cm-content").first.click()
    expect(player).to_be_visible()
    expect(on_canvas).to_be_hidden()
    web.get_by_role("button", name="Show the page on the Canvas").click()
    expect(on_canvas).to_be_visible()
    expect(player).to_have_count(0)
    expect(marked(drawing)).to_have_count(0)
