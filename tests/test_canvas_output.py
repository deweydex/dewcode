"""A cell's output on the canvas and not under it: which cells can, what goes
there and what doesn't, and that what is long scrolls."""

import json

import pytest
from conftest import needs_python
from helpers import add_cell, download_as, new_notebook, run, set_code
from playwright.sync_api import expect

THERE, UNDER = "Show output on the Canvas", "Show output under the cell"
BOX = "() => { const box = document.querySelector('.canvas-output'); return [Math.round(box.scrollTop), box.scrollHeight - box.clientHeight]; }"


@pytest.fixture
def notebook(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    return page


def choose(page, cell, name):
    cell.locator(".cell-more").click()
    page.get_by_role("menuitem", name=name, exact=True).click()


def there(page):
    """What a cell shows, on the canvas."""
    return page.locator("#panel .canvas-output")


def stub(cell):
    """The line in place of what a cell shows, when that is on the canvas."""
    return cell.locator(".canvas-stub")


@needs_python
def test_all_that_a_cell_shows_can_be_on_the_canvas_and_what_is_wrong_stays_with_the_code(notebook):
    page = notebook
    cell = run(page, add_cell(page, "python", "import pandas\nprint('Three pets')\ndisplay(pandas.DataFrame({'pet': ['Tom', 'Rex', 'Joy']}))\n1 / 0"))
    choose(page, cell, THERE)
    # What is there already goes, and nothing has to run again.
    expect(there(page)).to_contain_text("Three pets")
    expect(there(page).locator("table")).to_be_visible()
    expect(there(page)).not_to_contain_text("ZeroDivisionError")
    expect(cell.locator(".output")).to_contain_text("ZeroDivisionError")
    expect(cell.locator(".output")).not_to_contain_text("Three pets")
    expect(stub(cell)).to_have_text("The output is on the Canvas")
    # So does what comes from now on, in place of what was there.
    set_code(page, cell.locator(".cm-content"), "import matplotlib.pyplot as plt\nplt.plot([1, 2])\nprint('A chart')")
    run(page, cell)
    expect(there(page).locator("img")).to_be_visible()
    expect(there(page)).not_to_contain_text("Three pets")
    expect(cell.locator(".output")).to_be_empty()
    set_code(page, cell.locator(".cm-content"), "print('A last line')\n1 / 0")
    run(page, cell)
    expect(there(page)).to_have_text("A last line\n", use_inner_text=False)
    expect(cell.locator(".output > *")).to_have_count(1)
    expect(cell.locator(".output > .error")).to_contain_text("ZeroDivisionError")

    # It is kept with the notebook, in a file too.
    download = download_as(page, "alone (.ipynb)")
    with open(download.path(), encoding="utf-8") as file:
        assert json.load(file)["cells"][0]["metadata"]["dewcode"]["output"] == "canvas"
    page.reload()
    expect(stub(cell)).to_have_text("Show the output on the Canvas")
    stub(cell).click()
    expect(there(page)).to_contain_text("A last line")
    expect(stub(cell)).to_have_text("The output is on the Canvas")

    # And back, above what is wrong.
    choose(page, cell, UNDER)
    expect(cell.locator(".output > *").first).to_have_text("A last line\n", use_inner_text=False)
    expect(cell.locator(".output > .error")).to_be_visible()
    expect(stub(cell)).to_be_hidden()
    expect(page.locator(".canvas-empty")).to_be_visible()


@needs_python
def test_long_text_scrolls_from_its_beginning_and_follows_code_that_goes_on(notebook):
    page = notebook
    cell = add_cell(page, "python", "for line in range(20_000):\n    print('line', line)")
    choose(page, cell, THERE)
    run(page, cell, timeout=180_000)
    expect(there(page)).to_contain_text("line 19999")
    down, most = page.evaluate(BOX)
    assert most > 100_000
    # Code that goes on is followed, as in a terminal, but not away from what is being read.
    set_code(page, cell.locator(".cm-content"), "import time\nfor line in range(90):\n    print('line', line)\n    time.sleep(0.03)")
    cell.locator(".run-button").click()
    expect(there(page)).to_contain_text("line 60")
    down, most = page.evaluate(BOX)
    assert down > 0 and most - down < 60
    there(page).hover()
    page.mouse.wheel(0, -10_000)
    expect(there(page)).to_contain_text("line 89")
    assert page.evaluate(BOX)[0] == 0
    # And to its very end, when it is over.
    run(page, cell)
    expect(there(page)).to_contain_text("line 89")
    page.wait_for_function(f"() => {{ const [down, most] = ({BOX})(); return most > 0 && most - down < 2; }}")
    # What is all there at once is read from its beginning.
    set_code(page, cell.locator(".cm-content"), "import time\ntime.sleep(0.6)   # as a library takes to load\nfor line in range(200):\n    print('line', line)")
    run(page, cell)
    expect(there(page)).to_contain_text("line 199")
    assert page.evaluate(BOX)[0] == 0


@needs_python
def test_a_question_is_asked_on_the_canvas_which_opens_for_it(notebook):
    page = notebook
    cell = add_cell(page, "python", "name = input('Your name? ')\nprint('Hello', name)")
    choose(page, cell, THERE)
    expect(page.locator("#panel")).to_be_hidden()   # there is nothing to show yet
    page.set_viewport_size({"width": 900, "height": 800})   # where the panel covers the code
    cell.locator(".run-button").click()
    question = there(page).get_by_role("textbox")
    expect(question).to_be_focused(timeout=180_000)
    page.keyboard.type("Mai")
    page.keyboard.press("Enter")
    expect(there(page)).to_contain_text("Hello Mai")
    # The way back from there, past the panel.
    page.get_by_role("button", name="From cell [1]").click()
    expect(page.locator("#panel")).to_be_hidden()
    expect(cell.locator(".cm-content")).to_be_focused()
    # Without a question it doesn't cover the code: the line under it says where to look.
    set_code(page, cell.locator(".cm-content"), "print('Quiet')")
    run(page, cell)
    expect(stub(cell)).to_have_text("Show the output on the Canvas")
    expect(page.locator("#panel")).to_be_hidden()


@needs_python
def test_the_canvas_has_one_cells_things_and_the_others_come_back(notebook):
    page = notebook
    first = add_cell(page, "python", "for number in range(100):\n    print(number)")
    choose(page, first, THERE)
    run(page, first)
    there(page).evaluate("(box) => { box.scrollTop = 500; }")
    page.wait_for_function("() => document.querySelector('.canvas-output').scrollTop === 500")
    # Tables from SQL too, and the panel opens again though it was put away: this is where to look.
    page.locator(".bar-panel").get_by_role("button", name="Canvas", exact=True).click()
    second = add_cell(page, "sql", "SELECT 'two' AS word;")
    choose(page, second, THERE)
    run(page, second)
    expect(there(page).locator("table")).to_contain_text("two")
    expect(stub(first)).to_have_text("Show the output on the Canvas")
    expect(stub(second)).to_have_text("The output is on the Canvas")
    stub(first).click()
    expect(there(page)).to_contain_text("99")
    assert page.evaluate(BOX)[0] == 500   # where the reader had got to
    expect(stub(second)).to_have_text("Show the output on the Canvas")
    page.get_by_role("button", name="From cell [1]").click()
    expect(first.locator(".cm-content")).to_be_focused()
    # A cell that is cleared, deleted or of another kind has nothing there.
    first.get_by_role("button", name="Clear").click()
    expect(page.locator(".canvas-empty")).to_be_visible()
    expect(stub(first)).to_be_hidden()
    stub(second).click()
    second.locator(".cell-kind").click()
    page.get_by_role("menuitem", name="Text", exact=True).click()
    expect(page.locator(".canvas-empty")).to_be_visible()
    second.locator(".cell-more").click()
    expect(page.get_by_role("menuitem", name=THERE)).to_have_count(0)


@needs_python
def test_a_drawing_has_the_text_of_its_cell_under_it(notebook):
    page = notebook
    cell = add_cell(page, "python", "from turtle import *\nspeed(0)\nfor side in range(4):\n    forward(100)\n    left(90)\n    print('side', side)")
    choose(page, cell, THERE)
    run(page, cell)
    easel = page.locator("#panel .canvas-around")
    expect(easel).to_be_visible()
    expect(there(page)).to_contain_text("side 3")
    assert easel.bounding_box()["y"] + easel.bounding_box()["height"] <= there(page).bounding_box()["y"] + 1
    expect(there(page).locator("img")).to_be_hidden()   # the drawing itself is above
    # Once another cell has drawn, its picture takes the drawing's place.
    run(page, add_cell(page, "python", "reset()\ncircle(50)"))
    stub(cell).click()
    expect(easel).to_be_hidden()
    expect(there(page).locator("img")).to_be_visible()


@needs_python
def test_text_that_comes_under_a_drawing_leaves_it_the_keyboard(notebook):
    page = notebook
    cell = add_cell(page, "python", "import turtle\n\ndef say():\n    print('heard')\n\nturtle.onkey(say, 'a')\nturtle.listen()\nturtle.done()")
    choose(page, cell, THERE)
    cell.locator(".run-button").click()
    expect(page.locator(".canvas-says")).to_have_text("Listening for keys", timeout=180_000)
    for times in (1, 2, 3):
        page.keyboard.press("a")
        expect(there(page)).to_have_text("heard\n" * times, use_inner_text=False)
    expect(page.get_by_role("group", name="The drawing")).to_be_focused()
    page.get_by_role("button", name="Stop", exact=True).first.click()
    expect(cell).to_have_attribute("data-state", "ran")


@needs_python
def test_controls_go_on_working_when_what_a_cell_shows_moves(notebook):
    page = notebook
    cell = run(page, add_cell(page, "python", "from ipywidgets import interact\n\n@interact(number=(1, 9))\ndef double(number=2):\n    print(number * 2)"))
    choose(page, cell, THERE)
    there(page).locator("input[type=range]").press("ArrowRight")
    expect(there(page).locator(".widget-output")).to_have_text("6")
    choose(page, cell, UNDER)
    cell.locator("input[type=range]").press("ArrowRight")
    expect(cell.locator(".widget-output")).to_have_text("8")


@needs_python
def test_a_printed_notebook_has_what_the_canvas_has(notebook):
    page = notebook
    cell = add_cell(page, "python", "print('on paper too')")
    choose(page, cell, THERE)
    run(page, cell)
    page.evaluate("() => { window.addEventListener('beforeprint', () => { window.printed = document.querySelector('.cell .output').textContent; }); }")
    page.pdf()
    assert page.evaluate("window.printed") == "on paper too\n"
    expect(there(page)).to_have_text("on paper too")
    expect(cell.locator(".output")).to_be_empty()


def test_only_code_that_runs_in_python_has_the_choice(notebook):
    page = notebook
    for kind, has in (("python", 1), ("sql", 1), ("javascript", 0), ("text", 0)):
        cell = add_cell(page, kind, "1")
        page.keyboard.press("Escape")
        cell.locator(".cell-more").click()
        expect(page.get_by_role("menuitem", name="Duplicate")).to_be_visible()
        expect(page.get_by_role("menuitem", name=THERE)).to_have_count(has)
        page.keyboard.press("Escape")


@needs_python
def test_a_loop_that_prints_for_ever_has_its_newest_lines_in_sight_there(notebook):
    page = notebook
    cell = add_cell(page, "python", "n = 0\nwhile True:\n    n += 1\n    print('line', n)")
    choose(page, cell, THERE)
    cell.locator(".run-button").click()
    expect(there(page).locator('[data-end="moving"]')).to_be_visible(timeout=15_000)
    scrolled, most = page.evaluate(BOX)
    assert scrolled >= most - 1 > 0
    page.get_by_role("button", name="Stop").click(timeout=3_000)
    expect(cell.locator(".output .error")).to_contain_text("Stopped", timeout=5_000)
