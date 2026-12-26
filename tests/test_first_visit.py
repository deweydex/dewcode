"""How dewcode opens: on a first visit, the welcome page with a cell to try and the
Tour under it; after that, a notebook, ready to be written in."""

import re

from conftest import needs_python
from helpers import (
    PYTHON_START,
    add_cell,
    name_here,
    new_notebook,
    rename_here,
    set_code,
    shown,
    until,
    wait_for_notebook,
)
from mywork import add_menu, names
from playwright.sync_api import expect


def test_the_tour_is_under_the_welcome_page_until_there_is_something_in_my_work(page):
    title = page.locator("#main").get_by_role("heading", name="How dewcode works")
    for _visit in ("first", "second, having made nothing"):
        page.goto("about:blank")
        page.goto("")
        expect(page.locator("#intro").get_by_role("textbox", name="Python, a cell to try")).to_be_visible()
        expect(title).to_be_visible()
        expect(title).not_to_be_in_viewport()
        page.locator("#intro").get_by_role("link", name="Take the Tour").click()
        expect(title).to_be_in_viewport()

    page.goto("#/new")
    wait_for_notebook(page)
    add_cell(page, "python", "x = 1")
    page.goto("about:blank")
    page.goto("")
    expect(page.locator("#cells .cm-content")).to_have_text("x = 1")


def to_try(page):
    return page.get_by_role("group", name="Choose something to try").get_by_role("button")


def choose(page, name):
    to_try(page).get_by_text(name, exact=True).click()


def ended(page):
    expect(page.locator("#intro .first-words")).to_contain_text("again", timeout=PYTHON_START)


def begin(page):
    """Run what was chosen, until there is something to see. Most take half a
    minute, so that they can be followed: that each ends by itself, with nothing
    wrong, is in test_turtle.py."""
    page.locator("#intro").get_by_role("button", name="Run").click()
    expect(page.locator("#intro .output canvas")).to_be_visible(timeout=PYTHON_START)


def stop(page):
    page.locator("#intro").get_by_role("button", name="Stop").click()
    ended(page)


def colours(page):
    """How many colours there are in what has been drawn beside the code."""
    return page.locator("#intro .output canvas").evaluate("""(canvas) => {
      const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      return new Set(new Uint32Array(data.buffer)).size;
    }""")


@needs_python
def test_each_thing_to_try_plays_beside_its_code(page):
    page.goto("")
    intro = page.locator("#intro")
    expect(to_try(page)).to_have_count(14)
    for name in to_try(page).all_inner_texts():
        choose(page, name)
        expect(intro.locator(".output img")).to_be_visible()   # before Python has started, or drawn this
        assert intro.locator(".output img").evaluate("(img) => img.decode().then(() => img.naturalWidth)") > 300
        begin(page)
        stop(page)
        expect(intro.locator(".output > *")).to_have_count(1)   # the drawing, once, and nothing wrong
        assert colours(page) > 1, name
    # Nothing it made is the notebook's, and nothing opened to show it.
    expect(page.locator("#panel")).to_be_hidden()


def test_each_says_what_it_is_and_asks_for_a_guess_before_it_runs(page):
    page.goto("")
    intro = page.locator("#intro")
    code, words = intro.locator(".cm-content"), intro.locator(".first-words")
    expect(to_try(page)).to_have_count(14)
    said = set()
    for name in to_try(page).all_inner_texts():
        choose(page, name)
        said.add(intro.locator(".first-about").inner_text())
        expect(words).to_contain_text("Take a guess.")
        expect(words).not_to_contain_text("What happened?")
        # Only the number to change is marked: it may well stand elsewhere, meaning something else.
        expect(intro.locator(".cm-selectionMatch")).to_have_count(0)
        code.focus()
        page.keyboard.type("77")
        expect(code).to_contain_text(" = 77")
    assert len(said) == 14


def test_a_short_screen_has_the_question_and_run_in_sight_whatever_is_chosen(page):
    page.set_viewport_size({"width": 1366, "height": 650})
    page.goto("")
    intro = page.locator("#intro")
    top = to_try(page).first.bounding_box()["y"]
    for one in to_try(page).all():
        assert one.bounding_box()["y"] == top   # all in one line
        one.click()
        expect(intro.locator(".first-title")).to_be_in_viewport(ratio=1)
        story, words = intro.locator(".first-story").bounding_box(), intro.locator(".first-words").bounding_box()
        assert story["y"] < words["y"] and words["y"] + words["height"] <= story["y"] + story["height"] + 1
        expect(intro.get_by_role("button", name="Run")).to_be_in_viewport(ratio=1)
        expect(intro.locator(".first-output")).to_be_in_viewport(ratio=1)


def test_choosing_one_shows_what_it_is_in_a_narrow_window_too(page):
    page.set_viewport_size({"width": 700, "height": 900})
    page.goto("")
    choose(page, "Curves")
    expect(page.locator("#intro .first-title")).to_be_in_viewport(ratio=1)
    expect(page.locator("#intro .first-choices")).to_be_in_viewport(ratio=1)
    assert page.evaluate("scrollY") == 0


@needs_python
def test_what_happened_is_explained_only_for_the_run_that_happened(page):
    page.goto("")
    words, code = page.locator("#intro .first-words"), page.locator("#intro .cm-content")
    choose(page, "Snowflake")
    begin(page)
    stop(page)
    expect(words).to_contain_text("What happened?")
    first = words.inner_text()
    change, to = words.locator(".first-change").inner_text(), words.locator(".first-to").inner_text()
    expect(code).to_contain_text(f" = {change}")

    page.keyboard.press("Tab")   # wherever the keyboard is, the number is what typing replaces
    code.focus()
    page.keyboard.type(to)
    expect(code).to_contain_text(f" = {to}")
    begin(page)
    stop(page)
    expect(words).to_contain_text("What happened?")
    assert words.inner_text().split("Your turn.")[0] not in first
    expect(words.locator(".first-to")).to_have_count(0)

    # A number of their own is theirs to explain.
    page.keyboard.press("Tab")
    code.focus()
    page.keyboard.press("Backspace")
    page.keyboard.type("2")
    begin(page)
    stop(page)
    expect(words).not_to_contain_text("What happened?")


@needs_python
def test_code_that_goes_wrong_is_not_explained_as_if_it_had_worked(page):
    page.goto("")
    intro = page.locator("#intro")
    expect(intro).to_be_visible()
    intro.locator(".cm-content").focus()
    page.keyboard.press("ArrowRight")   # past the number, which stays
    page.keyboard.type("\n1 / 0")
    page.keyboard.press("Shift+Enter")
    ended(page)
    expect(intro.locator(".first-words")).to_contain_text("Something in the code went wrong")
    expect(intro.locator(".first-words")).not_to_contain_text("What happened?")
    expect(intro.locator(".output")).to_contain_text("ZeroDivisionError")


def test_the_number_stays_the_one_typing_replaces_while_the_page_is_busy(page):
    page.goto("")
    code = page.locator("#intro .cm-content")
    expect(code).to_be_visible()
    code.evaluate("(code) => { code.focus(); const end = performance.now() + 400; while (performance.now() < end); }")
    page.wait_for_timeout(100)
    page.keyboard.type("3")
    expect(code).to_contain_text("wheels_used = 3")
    # A click still puts the cursor where it lands.
    page.locator("#intro .first-run").focus()
    code.locator(".cm-line").first.click()
    page.keyboard.press("End")
    page.keyboard.type("  # first")
    expect(code.locator(".cm-line").first).to_have_text("import time  # first")


@needs_python
def test_the_number_to_change_is_the_one_typing_replaces(page):
    page.goto("")
    code = page.locator("#intro .cm-content")
    expect(code).to_be_visible()   # the welcome page opens once My work is found to be empty
    code.focus()
    page.keyboard.type("3")
    expect(code).to_contain_text("wheels_used = 3")
    page.keyboard.press("Shift+Enter")
    stop(page)
    # What was typed is there on coming back.
    choose(page, "Sierpinski")
    expect(code).to_contain_text("dots = 3000")
    choose(page, "Letter")
    expect(code).to_contain_text("wheels_used = 3")


@needs_python
def test_a_program_carried_on_in_a_notebook_brings_what_the_page_says_about_it(page):
    page.goto("")
    intro = page.locator("#intro")
    choose(page, "Letter")
    about = intro.locator(".first-about").inner_text()
    turtle = intro.get_by_text("The code draws with a turtle.").inner_text()
    intro.locator(".cm-content").focus()
    page.keyboard.type("3")
    page.keyboard.press("Shift+Enter")
    stop(page)
    happened = intro.locator(".first-words p").first.inner_text()
    intro.get_by_role("button", name="Carry on in my own notebook").click()
    expect(name_here(page)).to_have_value("Letter")
    before, after = page.locator("#cells .cell-prose").all()
    expect(before).to_contain_text(about)
    expect(before).to_contain_text(turtle)
    expect(after).to_have_text(happened)
    code = page.locator("#cells .cell[data-kind='python'] .cm-content")
    expect(code).to_contain_text("wheels_used = 3")
    expect(code).to_be_focused()


@needs_python
def test_choosing_another_stops_the_one_that_runs(page):
    page.goto("")
    intro = page.locator("#intro")
    choose(page, "Marble")
    intro.get_by_role("button", name="Run").click()
    expect(intro.get_by_role("button", name="Stop")).to_be_visible(timeout=PYTHON_START)
    choose(page, "Snowflake")
    expect(intro.locator(".output img")).to_be_visible()
    begin(page)
    stop(page)
    expect(intro.locator(".output > *")).to_have_count(1)


@needs_python
def test_python_is_said_to_start_only_while_it_does(page):
    page.goto("")
    words, run = page.locator("#intro .first-words"), page.locator("#intro .first-run")
    choose(page, "Collatz")
    run.click()
    expect(words).to_contain_text("Python is starting")
    stop(page)
    words.evaluate("(words) => { window.said = []; new MutationObserver(() => said.push(words.innerText)).observe(words, { childList: true }); }")
    run.click()
    expect(run).to_have_text("Stop")
    stop(page)
    expect(run).to_have_text("Run")
    running, again = page.evaluate("said")
    assert running.startswith("Your code is running.") and again.startswith("What happened?")


@needs_python
def test_the_drawing_stands_on_the_page_itself_light_or_dark(page):
    page.emulate_media(color_scheme="light")
    page.goto("")
    intro = page.locator("#intro")
    still, canvas = intro.locator(".output img"), intro.locator(".output canvas")
    for scheme, file in (("dark", "/letter-dark.png"), ("light", "/letter.png")):
        page.emulate_media(color_scheme=scheme)
        expect(still).to_have_attribute("src", re.compile(re.escape(file)))
    set_code(page, intro.locator(".cm-content"), "import turtle\nturtle.dot(200)\nturtle.hideturtle()")
    page.keyboard.press("Shift+Enter")
    expect(canvas).to_be_visible(timeout=PYTHON_START)
    ended(page)
    for scheme in ("light", "dark", "light"):
        page.emulate_media(color_scheme=scheme)
        # In the middle the page's own ink, and nothing at all in a corner.
        until(page, """() => {
          const canvas = document.querySelector("#intro .output canvas");
          const at = (x, y) => [...canvas.getContext("2d").getImageData(x, y, 1, 1).data];
          const ink = getComputedStyle(document.body).color.match(/\\d+/g).map(Number);
          return String(at(canvas.width >> 1, canvas.height >> 1)) === String([...ink, 255]) && at(2, 2)[3] === 0;
        }""")


def test_a_new_notebook_is_ready_to_write_in_with_examples_under_it_until_something_is_written(page):
    new_notebook(page)
    rename_here(page, "Mine")
    add_menu(page, "New notebook")
    examples = page.get_by_role("region", name="Or start from an example")
    expect(examples).to_be_visible()
    expect(page.locator("#cells .cm-content")).to_be_focused()
    page.keyboard.type("x")
    expect(examples).to_have_count(0)
    page.keyboard.press("Backspace")
    expect(examples).to_be_visible()
    expect(page.locator("#cells .cm-content")).to_be_focused()
    # One of them opens in its place, and the empty notebook isn't kept.
    examples.get_by_role("link", name="A small game").click()
    expect(name_here(page)).to_have_value("A small game")
    expect(names(page)).to_have_text(["A small game", "Mine"])


def test_nothing_is_said_about_downloading_until_there_is_something_to_download(page):
    page.goto("")
    when = page.locator("#download-all-when")
    expect(page.get_by_role("button", name="Download all")).to_be_visible()
    expect(when).to_be_hidden()
    new_notebook(page)
    add_cell(page, "python", "x = 1")
    expect(when).to_have_text("Last downloaded: never")


@needs_python
def test_code_left_running_in_the_first_cell_stops_when_the_notebook_under_it_is_left(page):
    page.goto("")
    first = page.locator("#intro")
    set_code(page, first.get_by_role("textbox", name="Python, a cell to try"), "print('going')\nwhile True:\n    pass")
    first.get_by_role("button", name="Run").click()
    expect(first.locator(".output")).to_contain_text("going", timeout=PYTHON_START)
    page.goto("#/new")
    expect(shown(page).locator(".starters")).to_be_visible()
    page.goto("#/tour")
    cell = page.locator("#cells .cell[data-kind='python']").first
    set_code(page, cell.locator(".cm-content"), "6 * 7")
    page.keyboard.press("Shift+Enter")
    expect(cell.locator(".output")).to_have_text("42", timeout=10_000)
