"""The canvas: a turtle's drawing opens beside the code that makes it, plays
there, and is kept under the cell. What the turtle does is in test_turtle.py."""

from conftest import needs_python
from helpers import add_cell, new_notebook, output, run, set_code, until
from mywork import lab, open_file
from playwright.sync_api import expect

SQUARE = "from turtle import *\nspeed('fastest')\ncolor('red')\npensize(20)\nfor side in range(4):\n    forward(100)\n    left(90)"
SLOW = SQUARE.replace("'fastest'", "1")

# How many of the canvas's dots are this colour, and where: [how many, left, right, top, bottom].
INK = """([r, g, b]) => {
  const canvas = document.querySelector(".canvas-pane canvas");
  const { data, width } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  const at = [];
  for (let i = 0; i < data.length; i += 4) if (data[i] === r && data[i + 1] === g && data[i + 2] === b) at.push([(i / 4) % width, Math.floor(i / 4 / width)]);
  const [xs, ys] = [at.map((p) => p[0]), at.map((p) => p[1])];
  const least = (all) => all.reduce((a, b) => Math.min(a, b), Infinity), most = (all) => all.reduce((a, b) => Math.max(a, b), -Infinity);
  return [at.length, least(xs), most(xs), least(ys), most(ys)];
}"""
RED = [255, 0, 0]


def canvas_button(page, name="Canvas"):
    return page.locator(".bar-panel").get_by_role("button", name=name, exact=True)


def drawn(page, words="A turtle drawing"):
    return page.locator("#panel .canvas-pane").get_by_role("img", name=words)


def play(page):
    return page.locator(".canvas-button")


@needs_python
def test_a_drawing_opens_beside_the_code_and_is_kept_under_the_cell(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    cell = add_cell(page, "python", SLOW)
    expect(page.locator("#panel")).to_be_hidden()
    page.keyboard.press("Control+Enter")
    expect(play(page)).to_have_text("Skip to the end", timeout=180_000)
    # The student goes on typing where they were, with all their code in sight.
    expect(cell.locator(".cm-content")).to_be_focused()
    assert cell.bounding_box()["x"] + cell.bounding_box()["width"] <= page.locator("#panel").bounding_box()["x"] + 1
    # The turtle is on its way, and the finished picture doesn't tell the ending.
    until(page, f"() => ({INK})({RED})[0] > 200")
    picture = cell.locator(".output img")
    expect(picture).to_be_hidden()
    part = page.evaluate(INK, RED)[0]
    play(page).click()
    expect(play(page)).to_have_text("Draw again")
    expect(picture).to_be_visible()
    expect(picture).to_have_attribute("alt", "Picture: A turtle drawing: 4 lines")
    whole, left, right, top, bottom = page.evaluate(INK, RED)
    assert whole > part and abs((right - left) - (bottom - top)) <= 2
    play(page).click()
    expect(play(page)).to_have_text("Skip to the end")
    until(page, f"(whole) => ({INK})({RED})[0] < whole", whole)

    # Kept with the notebook, without running anything again.
    page.wait_for_timeout(800)
    page.reload()
    expect(cell.locator(".output img")).to_be_visible()
    expect(page.locator("#panel")).to_be_hidden()
    assert page.errors == []


@needs_python
def test_the_canvas_stays_away_once_put_away_and_comes_back_from_the_reference(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    cell = run(page, add_cell(page, "python", SQUARE))
    expect(drawn(page)).to_be_visible()
    # Looking something up is not putting it away.
    canvas_button(page, "Reference").click()
    run(page, cell)
    expect(drawn(page)).to_be_visible()
    # Going back to watch the names is, and so is shutting it.
    canvas_button(page, "Python").click()
    run(page, cell)
    expect(page.get_by_role("complementary", name="Python")).to_be_visible()
    canvas_button(page).click()
    canvas_button(page).click()
    run(page, cell)
    expect(cell.locator(".output img")).to_be_visible()   # at once: there is no turtle to wait for
    expect(page.locator("#panel")).to_be_hidden()
    # Opened again, it has the drawing, to its end.
    canvas_button(page).click()
    expect(drawn(page)).to_be_visible()
    until(page, f"() => ({INK})({RED})[0] > 1000")
    # On a window where the panel would cover the code, the picture is enough.
    canvas_button(page).click()
    page.set_viewport_size({"width": 900, "height": 800})
    canvas_button(page).click()
    canvas_button(page).click()
    run(page, cell)
    expect(page.locator("#panel")).to_be_hidden()
    assert page.errors == []


@needs_python
def test_the_shell_goes_on_with_the_drawing_and_keeps_the_keyboard(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    run(page, add_cell(page, "python", "from turtle import *\nspeed(0)\ncolor('red')\nforward(100)"))
    expect(drawn(page)).to_be_visible()
    canvas_button(page, "Python").click()
    line = page.locator(".py-shell").get_by_role("textbox", name="A line").last
    set_code(page, line, "left(90); forward(100)")
    page.keyboard.press("Enter")
    # Its picture is there, the shell still in front, ready for the next line.
    expect(page.locator(".py-shell img")).to_have_attribute("alt", "Picture: A turtle drawing: 2 lines")
    expect(line).to_be_focused()
    canvas_button(page).click()
    until(page, f"() => {{ const [, left, right, top, bottom] = ({INK})({RED}); return right - left > 150 && bottom - top > 150; }}")   # there, and up
    assert page.errors == []


@needs_python
def test_a_slider_changes_the_drawing_as_it_moves(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    cell = run(page, add_cell(page, "python", "from ipywidgets import interact\nfrom turtle import *\n\n@interact(sides=(3, 9))\ndef shape(sides=4):\n    color('red')\n    for side in range(sides):\n        forward(60)\n        left(360 / sides)"))
    expect(drawn(page, "A turtle drawing: 4 lines")).to_be_visible()
    cell.locator("input[type=range]").focus()
    page.keyboard.press("ArrowRight")
    # Straight to its end: the slider is to be seen to answer.
    expect(drawn(page, "A turtle drawing: 5 lines")).to_be_visible()
    expect(play(page)).to_have_text("Draw again")
    expect(cell.locator("input[type=range]")).to_be_focused()
    expect(cell.locator(".output img")).to_have_attribute("alt", "Picture: A turtle drawing: 5 lines")
    assert page.errors == []


@needs_python
def test_stop_stops_the_turtle_as_well_as_the_code(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    cell = add_cell(page, "python", "from turtle import *\ncolor('red')\nwhile True:\n    forward(90)\n    left(91)\n    total = sum(range(50_000))")
    cell.locator(".run-button").click()
    page.wait_for_function(f"() => document.querySelector('.canvas-pane canvas') && ({INK})({RED})[0] > 50", timeout=180_000)
    page.get_by_role("button", name="Stop", exact=True).first.click()
    expect(cell.locator(".output")).to_contain_text("Stopped")
    expect(play(page)).to_have_text("Draw again", timeout=1000)
    expect(cell.locator(".output img")).to_be_visible()
    assert page.errors == []


@needs_python
def test_a_drawing_left_part_way_is_finished_on_coming_back(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    cell = add_cell(page, "python", SLOW)
    cell.locator(".run-button").click()
    expect(play(page)).to_have_text("Skip to the end", timeout=180_000)
    notebook = page.evaluate("location.hash")
    page.goto("#/features")
    expect(page.locator(".about-page")).to_be_visible()
    page.wait_for_timeout(300)
    page.goto(notebook)
    expect(play(page)).to_have_text("Draw again", timeout=1000)
    expect(cell.locator(".output img")).to_be_visible()
    until(page, f"() => ({INK})({RED})[0] > 1000")
    assert page.errors == []


@needs_python
def test_a_python_file_draws_too(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    lab(page, ("square.py", SQUARE.encode()))
    open_file(page, "square.py")
    page.locator(".run-all:visible").click()
    expect(drawn(page, "A turtle drawing: 4 lines")).to_be_visible(timeout=180_000)
    until(page, f"() => ({INK})({RED})[0] > 1000")
    assert page.errors == []


@needs_python
def test_with_less_movement_the_drawing_is_there_at_once(page):
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    cell = run(page, add_cell(page, "python", SLOW))
    expect(play(page)).to_have_text("Draw again", timeout=1000)
    expect(cell.locator(".output img")).to_be_visible()


@needs_python
def test_an_empty_canvas_offers_something_to_draw(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    cell = add_cell(page, "python", "")
    canvas_button(page).click()
    page.get_by_role("button", name="More to draw").click()
    expect(page.get_by_role("heading", name="Drawing with a turtle")).to_be_in_viewport()
    canvas_button(page).click()
    page.get_by_role("complementary", name="Canvas").get_by_role("button", name="Insert").click()
    run(page, cell)
    expect(drawn(page, "A turtle drawing: 36 lines")).to_be_visible()
    assert "Error" not in output(cell)
    assert page.errors == []
