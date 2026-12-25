"""The bar: the column's button at the column's edge, the panel's buttons over
the panel, and nothing else at the top of a page; then the page's title,
buttons and Find once they have scrolled out of sight, starting where the title
does. The cells sit centred, still as the column and the panel open; on a narrow
window the bar keeps to one line, its icons named by their tips. And a long line
of code fades under its cell's kind."""

from helpers import add_cell, new_notebook
from mywork import lab, open_file
from playwright.sync_api import expect

UNDER_THE_TITLE = """() => {
  const words = (box) => { const { paddingLeft, borderLeftWidth } = getComputedStyle(box); return box.getBoundingClientRect().left + parseFloat(paddingLeft) + parseFloat(borderLeftWidth); };
  const inBar = document.querySelector(".bar-title");
  return inBar && Math.abs(words(inBar) - words(document.querySelector(".workbench:not([hidden]) .nb-name"))) < 2;
}"""


def test_the_bar_and_the_page_line_up_at_every_width(page):
    page.set_viewport_size({"width": 1920, "height": 900})
    new_notebook(page)
    code = add_cell(page, "python", "x = 1\n" * 60).locator(".cm-editor")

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
    assert [b.inner_text() for b in page.locator(".bar-panel button").all()] == ["Canvas", "Python", "Reference", "Settings"]
    page.locator(".bar-panel").get_by_role("button", name="Reference", exact=True).click()

    # A little too narrow to centre the page beside the column: folding the
    # column moves the page, and the title in the bar stays over the page's.
    page.set_viewport_size({"width": 1740, "height": 900})
    page.evaluate("() => scrollTo(0, 400)")
    page.wait_for_function(UNDER_THE_TITLE)
    before = left(".bar-title")
    page.get_by_role("button", name="Hide your notebooks and files").click()
    page.wait_for_function(f"() => Math.abs(document.querySelector('.bar-title').getBoundingClientRect().left - {before}) > 10")
    page.wait_for_function(UNDER_THE_TITLE)

    # Where the title starts further left, it keeps clear of the corner, and
    # however long it is, the buttons after it keep clear of Find.
    page.evaluate("() => scrollTo(0, 0)")
    page.get_by_role("textbox", name="Notebook name").fill("A long name for a notebook, such as a project might have")
    page.evaluate("() => scrollTo(0, 400)")
    for width in (1536, 1440, 1366):
        page.set_viewport_size({"width": width, "height": 730})
        page.wait_for_timeout(300)
        assert left(".bar-title") >= right(".bar-corner")
        assert right(".bar-tools") <= left(".find")
    for width in (1366, 1152, 1151, 1024):
        page.set_viewport_size({"width": width, "height": 730})
        page.wait_for_timeout(300)
        assert page.locator(".bar").bounding_box()["height"] < 64 and right(".bar-panel") <= width, width

    # Narrow: one line, of icons that say what they are.
    page.set_viewport_size({"width": 760, "height": 800})
    python = page.locator(".bar-panel").get_by_role("button", name="Python", exact=True)
    expect(python).to_be_visible()
    assert page.locator(".bar").bounding_box()["height"] < 64
    python.hover()
    expect(page.locator("#dewcode-tip")).to_have_text("Python")
    assert page.errors == []


def test_the_panels_buttons_keep_their_places_on_a_page_without_them_all(page):
    page.set_viewport_size({"width": 1920, "height": 900})
    lab(page, ("notes.txt", b"Bring a pencil."))

    def places():
        return {b.get_attribute("data-panel"): round(b.bounding_box()["x"]) for b in page.locator(".bar-panel button:visible").all()}
    with_all = places()
    open_file(page, "notes.txt")
    page.reload()   # opened by itself, and not from the notebook with its Python
    expect(page.locator(".bar-panel button")).to_have_count(2)
    alone = places()
    assert set(with_all) == {"canvas", "python", "reference", "settings"} and set(alone) == {"reference", "settings"}
    assert alone == {name: with_all[name] for name in alone}


def test_the_title_and_run_all_are_in_the_bar_once_the_page_has_scrolled_past_them(page):
    page.set_viewport_size({"width": 1920, "height": 900})
    new_notebook(page)
    title = page.get_by_role("textbox", name="Notebook name")
    title.fill("Tides")
    code = add_cell(page, "python", "x = 1\n" * 60).locator(".cm-editor")
    run_all = page.get_by_role("button", name="Run all")
    in_bar = page.locator(".bar").get_by_role("button", name="Tides")
    page.evaluate("() => scrollTo(0, 0)")
    # At the top: beside the title, ending with the cells, and not in the bar.
    expect(page.locator(".bar .run-all")).to_have_count(0)
    expect(in_bar).to_have_count(0)
    more, cells = page.get_by_role("button", name="More for this notebook").bounding_box(), code.bounding_box()
    assert abs(more["x"] + more["width"] - cells["x"] - cells["width"]) <= 4
    # There is no bar to see there: the title is level with the panel's
    # buttons, clear of them, and Find is beside Run all, opening on its key.
    bar, find = page.locator(".bar"), page.get_by_role("combobox", name="Find a notebook")
    expect(bar).to_have_css("border-bottom-color", "rgba(0, 0, 0, 0)")
    assert title.bounding_box()["y"] < bar.bounding_box()["height"]
    expect(page.locator(".nb-line .find")).to_be_visible()
    page.keyboard.press("Control+k")
    expect(find).to_be_focused()
    page.keyboard.press("Escape")
    expect(find).to_be_hidden()
    # Further down: in the bar, the same buttons, the keyboard still on the one it was on.
    run_all.focus()
    page.evaluate("() => scrollTo(0, 500)")
    expect(in_bar).to_be_visible()
    expect(page.locator(".bar .run-all")).to_be_focused()
    expect(page.locator(".bar .find")).to_be_visible()
    expect(bar).not_to_have_css("border-bottom-color", "rgba(0, 0, 0, 0)")
    page.keyboard.press("Tab")
    page.keyboard.press("Enter")
    expect(page.get_by_role("menuitem", name="Clear all outputs")).to_be_visible()
    page.keyboard.press("Escape")
    # The title there goes back up to the one that can be changed.
    in_bar.click()
    expect(title).to_be_focused()
    expect(page.locator(".bar .run-all")).to_have_count(0)
    # With the intro open above the page, the bar is there and keeps Find.
    page.get_by_role("button", name="Where to go in dewcode").click()
    expect(page.locator(".bar .find")).to_be_visible()
    page.get_by_role("button", name="Where to go in dewcode").click()
    expect(page.locator(".nb-line .find")).to_be_visible()
    assert page.errors == []


def test_a_long_line_of_code_does_not_show_through_the_cells_kind(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    kind = add_cell(page, "javascript", "1 + 1").locator(".cell-kind")
    alone = kind.screenshot()
    page.keyboard.insert_text("  // " + "a long line that runs on " * 12)
    assert kind.screenshot() == alone
