"""The bar: on a wide window its buttons start where the notebook's title
starts, and the cells sit centred, still as the column and the panel open;
on a narrow one it keeps to one line, its icons named by their tips.
And a cell's corner covers the code under it only when the code reaches it."""

from helpers import add_cell, new_notebook
from playwright.sync_api import expect


def title_words_left(page):
    return page.locator(".nb-name").evaluate(
        "n => { const s = getComputedStyle(n); return n.getBoundingClientRect().left + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth); }")


def test_run_all_starts_where_the_title_starts_and_follows_it(page):
    page.set_viewport_size({"width": 1600, "height": 900})
    new_notebook(page)
    run_all = page.get_by_role("button", name="Run all")
    page.wait_for_function("() => document.querySelector('.bar-tools').style.marginLeft !== ''")
    assert abs(run_all.bounding_box()["x"] - title_words_left(page)) < 2
    # On a window a little too narrow to centre the page beside the column,
    # folding the column moves the page, and the bar's buttons with it.
    before = run_all.bounding_box()["x"]
    page.get_by_role("button", name="Hide your notebooks and files").click()
    page.wait_for_function(f"() => Math.abs(document.querySelector('.run-all').getBoundingClientRect().left - {before}) > 10")
    assert abs(run_all.bounding_box()["x"] - title_words_left(page)) < 2


def test_on_a_wide_window_the_cells_are_centred_and_stay_put_as_the_sides_open(page):
    page.set_viewport_size({"width": 1920, "height": 900})
    new_notebook(page)
    code = add_cell(page, "python", "x = 1").locator(".cm-editor")

    def edges():
        box = code.bounding_box()
        return round(box["x"]), round(1920 - box["x"] - box["width"])

    left, right = edges()
    assert abs(left - right) <= 2
    page.locator(".masthead-panel").get_by_role("button", name="Reference", exact=True).click()
    expect(page.locator("#sidebar")).to_be_visible()
    assert edges() == (left, right)
    page.get_by_role("button", name="Hide your notebooks and files").click()
    assert edges() == (left, right)
    # The column and the panel open the same width, and the panel's buttons
    # in the bar sit over the panel.
    page.get_by_role("button", name="Show your notebooks and files").click()
    column = page.locator("#library").bounding_box()
    panel = page.locator("#sidebar").bounding_box()
    assert abs(column["width"] - panel["width"]) <= 1
    buttons = page.locator(".masthead-panel").bounding_box()
    assert buttons["x"] >= panel["x"] and buttons["x"] + buttons["width"] <= panel["x"] + panel["width"] + 1


def test_where_the_title_starts_further_left_the_buttons_keep_clear_of_the_corner(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    page.get_by_role("button", name="Hide your notebooks and files").click()
    corner = page.locator(".masthead-corner").bounding_box()
    page.wait_for_timeout(300)
    assert page.get_by_role("button", name="Run all").bounding_box()["x"] >= corner["x"] + corner["width"]


def test_on_a_narrow_window_the_bar_keeps_to_one_line_and_its_icons_say_what_they_are(page):
    page.set_viewport_size({"width": 760, "height": 800})
    new_notebook(page)
    bar = page.locator(".masthead")
    assert bar.bounding_box()["height"] < 64
    variables = page.get_by_role("button", name="Variables")
    expect(variables).to_be_visible()
    variables.hover()
    expect(page.locator("#dewcode-tip")).to_have_text("Variables")


def test_a_cells_corner_covers_the_code_only_where_the_code_reaches_it(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    cell = add_cell(page, "javascript", "1 + 1")
    corner = cell.locator(".cell-corner")
    expect(corner).not_to_have_class("cell-corner reached")
    cell.locator(".cm-content").press("End")
    page.keyboard.insert_text("  // " + "a long comment that runs on " * 4)
    expect(corner).to_have_class("cell-corner reached on-active")
