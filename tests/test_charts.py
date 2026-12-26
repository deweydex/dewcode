"""Charts on the canvas: one that changes plays there while its code runs, and
one that is finished can be brought there to be looked at. dewcode_charts.py is
the window matplotlib has for this, so plt.show(), plt.pause() and animations
are matplotlib's own."""

import pytest
from conftest import needs_python
from helpers import add_cell, new_notebook, output, run, set_code, until
from playwright.sync_api import expect

CHART = "import matplotlib.pyplot as plt\nplt.bar(['Tom', 'Rex'], [2, 3])\nplt.ylim(0, 10)"
MOVING = """\
import matplotlib.pyplot as plt
from matplotlib.animation import FuncAnimation
figure, axes = plt.subplots()
line, = axes.plot([0, 1, 2], [0, 1, 4])
def move(step):
    line.set_ydata([0, step % 5, 4])
    return [line]
"""
FINISHED = "(cell) => ['ran', 'failed'].includes(cell.dataset.state)"
# What the canvas shows, as one long word: the same only for the same picture.
SEEN = "() => document.querySelector('.canvas-pane canvas').toDataURL()"


@pytest.fixture
def notebook(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    return page


def canvas_button(page):
    return page.locator(".bar-panel").get_by_role("button", name="Canvas", exact=True)


def easel(page):
    return page.locator("#panel .canvas-around").get_by_role("img")


def play(page):
    return page.locator(".canvas-button")


def near(page):
    """How near the canvas looks: a button, whose words say so."""
    return page.locator(".canvas-tools button").nth(2)


def place(picture):
    """The button under a picture, which says whether the canvas has it."""
    return picture.locator(".picture-show")


def bars(page):
    """How much of the canvas is a chart's blue, in dots, once there is some."""
    return until(page, """() => {
      const canvas = document.querySelector(".canvas-pane canvas");
      const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      let blue = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] === 31 && data[i + 1] === 119 && data[i + 2] === 180) blue++;
      return blue;
    }""")


def grow(page, before):
    """Wait until the bars are at least half as large again."""
    end = 100
    while bars(page) < 1.5 * before:
        assert (end := end - 1), f"the bars are as they were: {before} dots"
        page.wait_for_timeout(50)


def finish(page, cell):
    page.wait_for_function(FINISHED, arg=cell.element_handle(), timeout=180_000)


@needs_python
def test_a_finished_chart_is_under_its_cell_and_on_the_canvas_when_asked(notebook):
    page = notebook
    cell = run(page, add_cell(page, "python", CHART))
    picture = cell.locator(".output .picture")
    expect(page.locator("#panel")).to_be_hidden()   # nothing moved, so nothing opened
    expect(place(picture)).to_have_text("Show on the Canvas")
    # Twice the dots, for looking closer, and the size it has always had.
    dots, wide = picture.locator("img").evaluate("(img) => [img.naturalWidth, img.width]")
    assert dots == pytest.approx(2 * wide, abs=2) and 500 < wide < 700

    place(picture).click()
    expect(easel(page)).to_have_attribute("aria-label", "Picture: <Figure size 640x480 with 1 Axes>")
    expect(place(picture)).to_have_text("On the Canvas")
    expect(picture.locator("img")).to_be_visible()   # it is still here too
    expect(near(page)).to_have_text("Fit")
    whole = bars(page)
    for _ in range(2):
        page.locator(".canvas-tools").get_by_role("button", name="Zoom in").click()
    grow(page, whole)
    expect(near(page)).not_to_have_text("Fit")
    closer = near(page).inner_text()

    # The code is changed and run again: so is the canvas, seen from the same place.
    before = bars(page)
    set_code(page, cell.locator(".cm-content"), CHART.replace("2, 3", "6, 7"))
    run(page, cell)
    grow(page, before)
    expect(near(page)).to_have_text(closer)
    expect(place(picture)).to_have_text("On the Canvas")

    # Shut, the canvas has nothing in sight, and the button says what it would do.
    canvas_button(page).click()
    expect(place(picture)).to_have_text("Show on the Canvas")
    place(picture).click()
    expect(place(picture)).to_have_text("On the Canvas")
    cell.get_by_role("button", name="Clear").click()
    expect(page.locator(".canvas-empty")).to_be_visible()
    assert page.errors == []


@needs_python
def test_a_chart_that_changes_plays_on_the_canvas_and_leaves_one_picture(notebook):
    page = notebook
    # As beginners write it, a new chart for each step.
    cell = add_cell(page, "python", "import matplotlib.pyplot as plt\nfor step in range(12):\n    plt.clf()\n    plt.bar(['a', 'b'], [step, 3])\n    plt.pause(0.1)\nprint('done')")
    cell.locator(".run-button").click()
    expect(play(page)).to_have_text("Skip to the end", timeout=180_000)
    assert cell.get_attribute("data-state") == "running"
    expect(cell.locator(".output img")).to_have_count(0)   # the end isn't told before it comes
    first = page.evaluate(SEEN)
    until(page, f"(first) => ({SEEN})() !== first", first)
    finish(page, cell)
    expect(cell.locator(".output img")).to_have_count(1)
    expect(place(cell.locator(".picture"))).to_have_text("On the Canvas")
    last = page.evaluate(SEEN)
    play(page).filter(has_text="Draw again").click()
    until(page, f"(last) => ({SEEN})() !== last", last)
    until(page, f"(last) => ({SEEN})() === last", last)

    # As an animation, which is over when it has played once.
    for call in ("FuncAnimation(figure, move, frames=12, interval=50)", "FuncAnimation(figure, move, frames=12, interval=50, blit=True)"):
        cell = run(page, add_cell(page, "python", f"{MOVING}animation = {call}\nplt.show()\nprint('after')"))
        assert output(cell).split() == ["On", "the", "Canvas", "after"]
        expect(cell.locator(".output img")).to_have_count(1)
        expect(play(page)).to_have_text("Draw again")
    # And one that nothing shows plays when its cell has run, without the line
    # that says what kind of thing it is.
    cell = run(page, add_cell(page, "python", f"{MOVING}FuncAnimation(figure, move, frames=12, interval=50)"))
    assert output(cell) == "On the Canvas"
    assert page.errors == []


@needs_python
def test_an_animation_with_no_end_goes_on_until_stop_which_is_no_fault(notebook):
    page = notebook
    cell = add_cell(page, "python", f"{MOVING}animation = FuncAnimation(figure, move, interval=50, cache_frame_data=False)\nplt.show()")
    cell.locator(".run-button").click()
    expect(page.locator("#panel .canvas-around")).to_be_visible(timeout=180_000)
    seen = page.evaluate(SEEN)
    until(page, f"(seen) => ({SEEN})() !== seen", seen)
    expect(play(page)).to_be_hidden()   # there is no end to skip to
    page.get_by_role("button", name="Stop").first.click()
    finish(page, cell)
    assert cell.get_attribute("data-state") == "ran" and output(cell) == "On the Canvas"
    # Stop in a loop of the student's own is as it is in any loop.
    cell = add_cell(page, "python", "import matplotlib.pyplot as plt\nwhile True:\n    plt.pause(0.1)\n    plt.plot([1, 2])")
    cell.locator(".run-button").click()
    page.wait_for_timeout(1000)
    page.get_by_role("button", name="Stop").first.click()
    finish(page, cell)
    assert cell.get_attribute("data-state") == "failed" and "Stopped." in output(cell)
    expect(cell.locator(".output img")).to_have_count(1)
    assert page.errors == []


@needs_python
def test_a_fault_while_a_chart_plays_is_told_and_what_there_was_is_kept(notebook):
    page = notebook
    cell = run(page, add_cell(page, "python", MOVING.replace("    return", "    if step == 3:\n        1 / 0\n    return") + "animation = FuncAnimation(figure, move, frames=12, interval=20)\nplt.show()\nprint('never')"))
    assert cell.get_attribute("data-state") == "failed"
    assert "in move" in output(cell) and "ZeroDivisionError" in output(cell) and "never" not in output(cell)
    assert "site-packages" not in output(cell)   # only the student's own lines
    expect(cell.locator(".output img")).to_have_count(1)
    assert page.errors == []


@needs_python
def test_a_chart_under_a_slider_answers_it_on_the_canvas_too(notebook):
    page = notebook
    cell = run(page, add_cell(page, "python", "import matplotlib.pyplot as plt\nfrom ipywidgets import interact\n\n@interact(height=(1, 9))\ndef draw(height=2):\n    plt.bar(['Tom'], [height])\n    plt.ylim(0, 10)\n    plt.show()"))
    expect(page.locator("#panel")).to_be_hidden()   # it isn't played: the slider is where it is seen
    place(cell.locator(".picture")).click()
    expect(place(cell.locator(".picture"))).to_have_text("On the Canvas")
    before = bars(page)
    cell.locator("input[type=range]").press("ArrowRight")
    grow(page, before)
    expect(cell.locator(".picture")).to_have_count(1)
    expect(place(cell.locator(".picture"))).to_have_text("On the Canvas")
    assert page.errors == []


@needs_python
def test_code_written_for_a_window_elsewhere_runs_as_it_is(notebook):
    page = notebook
    cell = run(page, add_cell(page, "python", "import matplotlib\nmatplotlib.use('TkAgg')\n" + CHART + "\nplt.show()\nprint('after')"))
    assert output(cell).split() == ["Show", "on", "the", "Canvas", "after"]
    # A chart kept open while the code goes on.
    opened = "figure, axes = plt.subplots()\nline, = axes.plot([0, 1, 2], [0, 1, 4])\nfor height in range(8):\n    line.set_ydata([0, height, 4])\n"
    for before, step in (("plt.ion()\n", "    figure.canvas.draw()\n    figure.canvas.flush_events()\n    time.sleep(0.1)\nplt.ioff()\n"), ("plt.show(block=False)\n", "    time.sleep(0.1)\n")):
        cell = run(page, add_cell(page, "python", "import time\n" + (before + opened if "ion" in before else opened.replace("for height", before + "for height")) + step + "print('after')"))
        assert "after" in output(cell) and cell.get_attribute("data-state") == "ran"
        expect(cell.locator(".output img")).to_have_count(1)
        expect(play(page)).to_have_text("Draw again")
    assert page.errors == []


@needs_python
def test_nobody_waits_for_a_chart_that_nobody_watches(notebook):
    page = notebook
    timed = "import matplotlib.pyplot as plt, time\nbegan = time.time()\nfor step in range(30):\n    plt.clf()\n    plt.plot([step, 1])\n    plt.pause(0.5)\nprint(time.time() - began < 9)"
    cell = add_cell(page, "python", timed)
    cell.locator(".run-button").click()
    expect(play(page)).to_have_text("Skip to the end", timeout=180_000)
    play(page).click()
    finish(page, cell)
    assert "True" in output(cell)
    canvas_button(page).click()   # put away
    run(page, cell)
    assert "True" in output(cell)
    expect(page.locator("#panel")).to_be_hidden()
    expect(cell.locator(".output img")).to_have_count(1)
    assert page.errors == []
