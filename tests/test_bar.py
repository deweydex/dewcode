"""The bar: on a wide window its buttons start where the notebook's title
starts, and the cells sit centred, still as the column and the panel open;
on a narrow one it keeps to one line, its icons named by their tips.
And a long line of code fades under its cell's kind."""

from helpers import add_cell, new_notebook
from playwright.sync_api import expect

OVER_THE_TITLE = """() => {
  const title = document.querySelector(".nb-name");
  const { paddingLeft, borderLeftWidth } = getComputedStyle(title);
  const words = title.getBoundingClientRect().left + parseFloat(paddingLeft) + parseFloat(borderLeftWidth);
  return Math.abs(document.querySelector(".run-all").getBoundingClientRect().left - words) < 2;
}"""


def test_the_bar_and_the_page_line_up_at_every_width(page):
    page.set_viewport_size({"width": 1920, "height": 900})
    new_notebook(page)
    code = add_cell(page, "python", "x = 1").locator(".cm-editor")
    run_all = page.get_by_role("button", name="Run all")

    def edges():
        box = code.bounding_box()
        return round(box["x"]), round(1920 - box["x"] - box["width"])

    def left(place):
        return page.locator(place).bounding_box()["x"]

    def right(place):
        box = page.locator(place).bounding_box()
        return box["x"] + box["width"]

    # Wide: the cells are centred, and stay put as the sides open and fold.
    at = edges()
    assert abs(at[0] - at[1]) <= 2
    page.locator(".bar-panel").get_by_role("button", name="Reference", exact=True).click()
    expect(page.locator("#panel")).to_be_visible()
    assert edges() == at
    page.get_by_role("button", name="Hide your notebooks and files").click()
    assert edges() == at
    # The sides are one width, and the panel's buttons sit over the panel.
    page.get_by_role("button", name="Show your notebooks and files").click()
    assert abs((right("#column") - left("#column")) - (right("#panel") - left("#panel"))) <= 1
    assert left(".bar-panel") >= left("#panel") and right(".bar-panel") <= right("#panel") + 1
    page.locator(".bar-panel").get_by_role("button", name="Reference", exact=True).click()

    # A little too narrow to centre the page beside the column: folding the
    # column moves the page, and Run all stays over the start of the title.
    page.set_viewport_size({"width": 1600, "height": 900})
    page.wait_for_function(OVER_THE_TITLE)
    before = left(".run-all")
    page.get_by_role("button", name="Hide your notebooks and files").click()
    page.wait_for_function(f"() => Math.abs(document.querySelector('.run-all').getBoundingClientRect().left - {before}) > 10")
    page.wait_for_function(OVER_THE_TITLE)

    # Where the title starts further left, the buttons keep clear of the corner.
    page.set_viewport_size({"width": 1440, "height": 900})
    page.wait_for_timeout(300)
    assert run_all.bounding_box()["x"] >= right(".bar-corner")

    # Narrow: one line, of icons that say what they are.
    page.set_viewport_size({"width": 760, "height": 800})
    variables = page.get_by_role("button", name="Variables")
    expect(variables).to_be_visible()
    assert page.locator(".bar").bounding_box()["height"] < 64
    variables.hover()
    expect(page.locator("#dewcode-tip")).to_have_text("Variables")
    assert page.errors == []


def test_a_long_line_of_code_does_not_show_through_the_cells_kind(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    kind = add_cell(page, "javascript", "1 + 1").locator(".cell-kind")
    alone = kind.screenshot()
    page.keyboard.insert_text("  // " + "a long line that runs on " * 12)
    assert kind.screenshot() == alone
