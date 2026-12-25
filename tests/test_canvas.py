"""The canvas: a turtle's drawing opens beside the code that makes it, plays
there, and is kept under the cell. What the turtle does is in test_turtle.py."""

import pytest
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


def tool(page, name):
    return page.locator(".canvas-tools").get_by_role("button", name=name)


def red_box(page):
    """How wide and high the red of the drawing is, in px."""
    _, left, right, top, bottom = page.evaluate(INK, RED)
    return right - left + 1, bottom - top + 1


def about(px):
    """An edge can fall part way across a dot."""
    return pytest.approx(px, abs=2)


def rest(page):
    """Wait for two frames, so that the canvas shows what it was last asked for."""
    page.evaluate("async () => { for (let n = 0; n < 2; n++) await new Promise(requestAnimationFrame); }")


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
    until(page, f"() => {{ const [, left, right, top, bottom] = ({INK})({RED}); return right - left > 80 && bottom - top > 80; }}")   # there, and up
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
def test_twice_as_far_looks_twice_as_far(page):
    page.set_viewport_size({"width": 1920, "height": 1000})
    new_notebook(page)
    cell = add_cell(page, "python", "")
    wide = {}
    for far in (100, 200, 400, 1600):
        set_code(page, cell.locator(".cm-content"), f"from turtle import *\nspeed(0)\nhideturtle()\ncolor('red')\npensize(10)\nfor side in range(4):\n    forward({far})\n    left(90)")
        run(page, cell)
        expect(drawn(page)).to_be_visible()
        until(page, f"() => ({INK})({RED})[0] > 100")
        rest(page)
        wide[far] = red_box(page)[0]
    assert [wide[far] for far in (100, 200, 400)] == [about(110), about(210), about(410)]
    # With no room for it, all of it is in sight, and the percentage says so.
    assert 500 < wide[1600] < page.locator(".canvas-pane canvas").bounding_box()["width"]
    assert 0 < int(tool(page, "Show the whole drawing").inner_text().rstrip("%")) < 50
    assert page.errors == []


@needs_python
def test_looking_closer_with_the_mouse_the_buttons_and_the_keys(page):
    page.set_viewport_size({"width": 1920, "height": 1000})
    new_notebook(page)
    code = "from turtle import *\nspeed(0)\nhideturtle()\ncolor('red')\ndot(40)"
    cell = add_cell(page, "python", code)
    run(page, cell)
    for _ in range(5):
        add_cell(page, "python", "\n" * 9)
    whole = tool(page, "Show the whole drawing")
    until(page, f"() => ({INK})({RED})[0] > 100")
    box = page.locator(".canvas-pane canvas").bounding_box()
    middle = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(*middle)

    def after(act):
        act()
        rest(page)
        return red_box(page)[0]

    # The wheel is the page's, as it is over anything else.
    was = page.evaluate("scrollY")
    page.mouse.wheel(0, -200)
    page.wait_for_function("(was) => scrollY < was", arg=was)
    assert red_box(page)[0] == about(40) and whole.inner_text() == "100%"
    # With Ctrl it looks closer, and the page stays.
    was = page.evaluate("scrollY")
    page.keyboard.down("Control")
    page.mouse.wheel(0, -100)
    page.keyboard.up("Control")
    until(page, f"() => {{ const [, left, right] = ({INK})({RED}); return right - left > 48; }}")
    assert page.evaluate("scrollY") == was
    assert after(whole.click) == about(40)
    assert after(tool(page, "Zoom in").click) == about(50) and whole.inner_text() == "125%"
    assert after(tool(page, "Zoom out").click) == about(40)
    # Dragging moves it, and the keyboard stays with the student's code.
    cell.locator(".cm-content").click()
    left, top = page.evaluate(INK, RED)[1], page.evaluate(INK, RED)[3]
    page.mouse.move(*middle)
    page.mouse.down()
    page.mouse.move(middle[0] + 90, middle[1] - 70, steps=4)
    page.mouse.up()
    rest(page)
    moved = page.evaluate(INK, RED)
    assert (moved[1] - left, moved[3] - top) == (about(90), about(-70))
    page.keyboard.type("#")
    assert "#" in cell.locator(".cm-content").inner_text()
    # All of it from the keyboard.
    page.get_by_role("group", name="The drawing").focus()
    assert after(lambda: page.keyboard.press("0")) == about(40)
    assert after(lambda: page.keyboard.press("+")) == about(50)
    assert after(lambda: page.keyboard.press("-")) == about(40)
    left = page.evaluate(INK, RED)[1]
    after(lambda: page.keyboard.press("ArrowRight"))
    assert page.evaluate(INK, RED)[1] < left
    assert page.errors == []


@needs_python
def test_the_view_is_kept_for_the_same_cell_and_let_go_for_another(page):
    page.set_viewport_size({"width": 1920, "height": 1000})
    new_notebook(page)
    code = "from turtle import *\nspeed(0)\nhideturtle()\ncolor('red')\n"
    first, second = add_cell(page, "python", code + "dot(40)"), add_cell(page, "python", code + "dot(60)")
    whole = tool(page, "Show the whole drawing")
    run(page, first)
    tool(page, "Zoom in").click()
    set_code(page, first.locator(".cm-content"), code + "dot(80)")
    run(page, first)
    until(page, f"() => {{ const [, left, right] = ({INK})({RED}); return Math.abs(right - left - 99) < 3; }}")
    expect(whole).to_have_text("125%")
    run(page, second)
    until(page, f"() => {{ const [, left, right] = ({INK})({RED}); return Math.abs(right - left - 59) < 3; }}")
    expect(whole).to_have_text("100%")
    # Changed so that it draws somewhere else, a cell's drawing is not lost sight of.
    for _ in range(12):
        tool(page, "Zoom in").click()
    set_code(page, second.locator(".cm-content"), code + "penup()\ngoto(250, 250)\ndot(60)")
    run(page, second)
    until(page, f"() => ({INK})({RED})[0] > 1000")
    expect(whole).to_have_text("100%")
    assert page.errors == []


@needs_python
def test_the_squares_count_the_steps_and_can_be_put_away(page):
    page.set_viewport_size({"width": 1920, "height": 1000})
    new_notebook(page)
    run(page, add_cell(page, "python", "from turtle import *\nspeed(0)\ncolor('red')\ndot(40)"))
    expect(drawn(page)).to_be_visible()
    # How many of the dots on the canvas are neither paper nor the drawing.
    ruled = "() => { const c = document.querySelector('.canvas-pane canvas'); const { data } = c.getContext('2d').getImageData(0, 0, c.width, 60); let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 255) n++; return n; }"
    squares = tool(page, "Squares")
    expect(squares).to_have_attribute("aria-pressed", "true")
    until(page, f"() => ({ruled})() > 500")
    squares.click()
    expect(squares).to_have_attribute("aria-pressed", "false")
    until(page, f"() => ({ruled})() === 0")
    # They stay away, here and in the next notebook.
    page.wait_for_timeout(800)
    page.reload()
    new_notebook(page)
    run(page, add_cell(page, "python", "from turtle import *\ndot(40)"))
    expect(squares).to_have_attribute("aria-pressed", "false")
    assert page.errors == []


@needs_python
def test_code_can_look_closer_as_it_draws(page):
    page.set_viewport_size({"width": 1920, "height": 1000})
    new_notebook(page)
    code = "from turtle import *\ntracer(0)\nhideturtle()\ncolor('red')\nsetworldcoordinates(-100, -100, 100, 100)\nhideturtle()\ncolor('red')\npensize(4)\nforward(10)\nupdate()"
    cell = run(page, add_cell(page, "python", code))
    expect(drawn(page, "A turtle drawing: 1 line")).to_be_visible()
    until(page, f"() => {{ const [, left, right] = ({INK})({RED}); return right - left > 30; }}")
    rest(page)
    wide, high = red_box(page)
    set_code(page, cell.locator(".cm-content"), code + "\nfor far in range(100, 24, -5):\n    setworldcoordinates(-far, -far, far, far)\n    update()")
    run(page, cell)
    expect(play(page)).to_have_text("Draw again")
    rest(page)
    closer = red_box(page)
    assert abs(closer[0] - 4 * wide) < 12 and abs(closer[1] - high) <= 1, "closer, and the pen no wider"
    play(page).click()   # and again, from where it began
    expect(play(page)).to_have_text("Draw again")
    rest(page)
    assert red_box(page) == closer and page.errors == []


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
