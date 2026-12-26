"""How dewcode opens: on a first visit, the welcome page with a cell to try and the
Tour under it; after that, a notebook, ready to be written in."""

from conftest import needs_python
from helpers import PYTHON_START, add_cell, name_here, new_notebook, rename_here, set_code, shown, wait_for_notebook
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


def stop(page):
    """What a program draws takes its time. Enough has been seen of this one."""
    page.locator("#intro").get_by_role("button", name="Stop").click(timeout=PYTHON_START)
    ended(page)


def colours(page):
    """How many colours there are in what has been drawn beside the code."""
    return page.locator("#intro .output canvas").evaluate("""(canvas) => {
      const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      return new Set(new Uint32Array(data.buffer)).size;
    }""")


@needs_python
def test_each_thing_to_try_plays_beside_its_code(page):
    # Each goes on to its end, but with nothing in it that waits.
    page.emulate_media(reduced_motion="reduce")
    page.goto("")
    cell = page.locator("#cells .cell[data-kind='python']").first
    set_code(page, cell.locator(".cm-content"), "import time\ntime.sleep = lambda seconds: None\n'quick'")
    page.keyboard.press("Shift+Enter")
    expect(cell.locator(".output")).to_have_text("'quick'", timeout=PYTHON_START)
    intro = page.locator("#intro")
    run_button = intro.get_by_role("button", name="Run")
    expect(to_try(page)).to_have_count(11)
    for name in to_try(page).all_inner_texts():
        choose(page, name)
        expect(intro.locator(".output img")).to_be_visible()   # before Python has started, or drawn this
        assert intro.locator(".output img").evaluate("(img) => img.decode().then(() => img.naturalWidth)") > 300
        run_button.click()
        expect(intro.locator(".output canvas")).to_be_visible(timeout=PYTHON_START)
        if name == "Marble":   # which falls for ever
            intro.get_by_role("button", name="Stop").click()
        ended(page)
        expect(intro.locator(".output > *")).to_have_count(1)   # the drawing, once, and nothing wrong
        assert colours(page) > 1, name
    # Nothing it made is the notebook's, and nothing opened to show it.
    expect(page.locator("#panel")).to_be_hidden()


@needs_python
def test_each_says_what_to_know_and_what_to_change_its_number_to(page):
    page.goto("")
    intro = page.locator("#intro")
    code, about = intro.locator(".cm-content"), intro.locator(".first-about")
    expect(to_try(page)).to_have_count(11)
    said = set()
    for name in to_try(page).all_inner_texts():
        choose(page, name)
        said.add(about.inner_text())
        # Nothing else is marked: the number may well stand elsewhere, meaning something else.
        expect(intro.locator(".cm-selectionMatch")).to_have_count(0)
        change, to, _ = intro.locator(".first-words b").all_inner_texts()
        expect(code).to_contain_text(f" = {change}")
        code.focus()
        page.keyboard.type(to)
        expect(code).to_contain_text(f" = {to}")
    assert len(said) == 11
    choose(page, "Snowflake")   # whose number is now 1
    intro.get_by_role("button", name="Run").click()
    expect(intro.locator(".output canvas")).to_be_visible(timeout=PYTHON_START)
    ended(page)
    expect(intro.locator(".output > *")).to_have_count(1)


@needs_python
def test_the_number_to_change_is_the_one_typing_replaces(page):
    page.goto("")
    code = page.locator("#intro .cm-content")
    expect(code).to_be_visible()
    code.focus()
    page.keyboard.type("3")
    expect(code).to_contain_text("wheels = 3")
    page.keyboard.press("Shift+Enter")
    stop(page)
    # What was typed is there on coming back.
    choose(page, "Sierpinski")
    expect(code).to_contain_text("halfway")
    choose(page, "Letter")
    expect(code).to_contain_text("wheels = 3")


@needs_python
def test_a_program_carried_on_in_a_notebook_brings_what_there_is_to_know_first(page):
    page.goto("")
    intro = page.locator("#intro")
    choose(page, "Letter")
    about = intro.locator(".first-about p").all_inner_texts()
    intro.locator(".cm-content").focus()
    page.keyboard.type("2")
    page.keyboard.press("Shift+Enter")
    stop(page)
    intro.get_by_role("button", name="Carry on in my own notebook").click()
    expect(name_here(page)).to_have_value("Letter")
    expect(page.locator("#cells .cell-prose p")).to_have_text(about)
    code = page.locator("#cells .cell[data-kind='python'] .cm-content")
    expect(code).to_contain_text("wheels = 2")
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
    intro.get_by_role("button", name="Run").click()
    ended(page)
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
    stop(page)
    expect(run).to_have_text("Run")
    assert page.evaluate("said") == ["Your code is running.", "Change the code and press Run again."]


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
