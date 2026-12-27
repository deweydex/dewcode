"""A Web cell: the page it makes, under its code or on the Canvas, changing as the
code is typed; and My work, which makes room for the Canvas."""

import json

import pytest
from helpers import add_cell, new_notebook, press_in_page, set_code
from mywork import add_files
from playwright.sync_api import expect

PAGE = '<h1>Tides</h1>\n<button>Next</button>\n<p class="when">07:42</p>\n<footer></footer>'
LOOK = "h1 { color: rgb(1, 2, 3); }\nh2 { color: teal; }\n.when { font-size: 20px; }"
SCRIPT = """const button = document.querySelector("button");
button.onclick = () => { button.textContent = "Low 13:55"; };
document.querySelector("footer").textContent = "The script ran";"""


@pytest.fixture
def cell(page):
    """A Web cell in a new notebook, its three tabs filled in and nothing else pressed."""
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    cell = add_cell(page, "web", PAGE, LOOK, SCRIPT)
    expect(made(cell).locator("footer")).to_have_text("The script ran")
    return cell


def made(place):
    """What is on the page, under its cell or on the Canvas."""
    return place.frame_locator(".site-canvas:not(.behind) iframe:not(.coming)")


def tab(cell, name):
    return cell.get_by_role("tab", name=name)


def column(page):
    return page.locator("#column")


def test_the_page_is_there_as_its_code_is_typed_and_goes_on_as_its_look_changes(page, cell):
    button = made(cell).get_by_role("button")
    press_in_page(button)
    expect(button).to_have_text("Low 13:55")
    tab(cell, "CSS").click()
    set_code(page, cell.locator(".cm-content").nth(1), "h1 { color: rgb(9, 8, 7); }")
    expect(made(cell).locator("h1")).to_have_css("color", "rgb(9, 8, 7)")
    # What had been done on the page is still so.
    expect(button).to_have_text("Low 13:55")
    # What a script made can't be made again in part, so the page begins again.
    tab(cell, "JavaScript").click()
    set_code(page, cell.locator(".cm-content").nth(2), 'document.querySelector("button").textContent = "High 19:58";')
    expect(button).to_have_text("High 19:58")


def test_run_starts_the_page_again(cell):
    button = made(cell).get_by_role("button")
    press_in_page(button)
    expect(button).to_have_text("Low 13:55")
    cell.locator(".run-button").click()
    expect(button).to_have_text("Next")


def test_the_page_goes_to_the_canvas_and_back_and_on_from_where_it_was(page, cell):
    press_in_page(made(cell).get_by_role("button"))
    expect(column(page)).to_be_visible()
    cell.get_by_role("button", name="Show on the Canvas", exact=True).click()
    there = page.locator("#panel")
    expect(made(there).get_by_role("button")).to_have_text("Low 13:55")
    expect(cell.locator("iframe")).to_have_count(0)
    expect(column(page)).to_be_hidden()
    # The code beside it is still that page's.
    set_code(page, cell.locator(".cm-content").nth(2), 'document.querySelector("button").textContent = "High 19:58";')
    expect(made(there).get_by_role("button")).to_have_text("High 19:58")
    cell.get_by_role("button", name="Put it back here").click()
    expect(made(cell).get_by_role("button")).to_have_text("High 19:58")
    # With nothing left in it, the Canvas shuts.
    expect(there).to_be_hidden()
    expect(column(page)).to_be_visible()


def test_the_canvas_has_the_page_of_the_web_cell_being_worked_on(page, cell):
    other = add_cell(page, "web", "<h1>Boats</h1>")
    for one in (cell, other):
        one.get_by_role("button", name="Show on the Canvas", exact=True).click()
    heading = made(page.locator("#panel")).locator("h1")
    expect(heading).to_have_text("Boats")
    cell.locator(".cm-content").nth(2).click()
    expect(heading).to_have_text("Tides")
    expect(other.locator(".canvas-line")).to_contain_text("Show the page on the Canvas")


def test_pressing_a_thing_on_the_page_gathers_its_lines_from_the_three_tabs(page, cell):
    cell.get_by_role("button", name="Point and change").click()
    before = cell.locator("iframe").bounding_box()["y"]
    press_in_page(made(cell).locator(".when"))
    expect(tab(cell, "p.when")).to_have_attribute("aria-selected", "true")
    panes = cell.locator(".web-pane")
    expect(panes.nth(0)).to_contain_text("07:42")
    expect(panes.nth(0)).not_to_contain_text("Tides")
    expect(panes.nth(1)).to_contain_text("20px")
    expect(panes.nth(1)).not_to_contain_text("rgb(1, 2, 3)")
    expect(panes.nth(2)).to_contain_text("Nothing here asks for this.")
    # The page stays under the hand, whatever happens to the code over it.
    assert abs(cell.locator("iframe").bounding_box()["y"] - before) < 2
    cell.get_by_role("button", name="Done").click()
    expect(tab(cell, "p.when")).to_have_count(0)
    expect(cell.locator(".web-pane:visible")).to_have_count(1)


def test_the_name_of_what_is_pressed_hides_none_of_the_words_around_it(page):
    page.set_viewport_size({"width": 1440, "height": 900})
    new_notebook(page)
    cell = add_cell(page, "web", "<h1><i>Tides</i></h1>\n<p><i>High at 07:42</i></p>\n<button>Next</button>\n<p><i>One</i> <b>bold</b> <i>word</i></p>", "* { margin: 2px; line-height: 2; }")
    cell.get_by_role("button", name="Show on the Canvas", exact=True).click()
    there = made(page.locator("#panel"))
    page.locator("#panel").get_by_role("button", name="Point and change").click()

    def words():
        return [one.screenshot() for one in there.locator("i").all()]
    def right_of_the_button():
        box = there.get_by_role("button").bounding_box()
        return page.screenshot(clip={"x": box["x"] + box["width"] + 8, "y": box["y"], "width": 20, "height": box["height"]})
    clear, empty = words(), right_of_the_button()
    # A heading at the top of the page, a button close under some words, and one word of a line.
    for pressed in ("h1", "button", "b"):
        press_in_page(there.locator(pressed))
        cell.get_by_role("tab", name=pressed, exact=True).wait_for()
        if pressed == "button":
            assert right_of_the_button() != empty   # where its name is
        page.mouse.move(720, 5)
        for _ in range(20):
            if words() == clear:
                break
            page.wait_for_timeout(50)
        assert words() == clear, pressed


def test_a_page_runs_by_itself_in_the_browser_it_was_made_in_and_waits_everywhere_else(page, cell, tmp_path):
    page.wait_for_selector(".saved-note:visible:text('Saved in ')")
    page.reload()
    expect(made(page.locator(".cell")).locator("h1")).to_have_text("Tides")
    # The same cell, from someone else.
    file = tmp_path / "theirs.ipynb"
    source = "```html\n<h1>Theirs</h1>\n```"
    file.write_text(json.dumps({"nbformat": 4, "nbformat_minor": 5, "metadata": {},
        "cells": [{"id": "a", "cell_type": "markdown", "metadata": {"dewcode": {"kind": "web", "css": "", "js": ""}}, "source": source}]}))
    add_files(page, [str(file)])
    expect(page.locator(".nb-name:visible")).to_have_value("theirs")
    theirs = page.locator(".workbench:not([hidden]) .cell")
    expect(theirs.locator(".cm-content").first).to_contain_text("Theirs")
    theirs.locator(".cm-content").first.click()
    page.keyboard.press("ControlOrMeta+End")
    page.keyboard.type("<p>and mine")
    expect(theirs.locator(".run-state")).to_have_text("Not run yet")
    expect(theirs.locator("iframe")).to_have_count(0)
    theirs.locator(".run-button").click()
    expect(made(theirs).locator("p")).to_have_text("and mine")


def test_my_work_folds_away_for_the_canvas_and_stays_if_it_is_opened_again(page):
    page.set_viewport_size({"width": 1366, "height": 768})
    new_notebook(page)
    canvas = page.get_by_role("button", name="Canvas", exact=True)
    canvas.click()
    expect(column(page)).to_be_hidden()
    canvas.click()
    expect(column(page)).to_be_visible()
    canvas.click()
    page.locator(".column-toggle").click()
    expect(column(page)).to_be_visible()
    expect(page.locator("#panel")).to_be_visible()
    canvas.click()
    expect(column(page)).to_be_visible()
    # Only the Canvas is given the room.
    page.get_by_role("button", name="Reference", exact=True).click()
    expect(column(page)).to_be_visible()
    # Folded by hand, it stays folded after the Canvas too.
    page.locator(".column-toggle").click()
    canvas.click()
    canvas.click()
    expect(column(page)).to_be_hidden()


def test_a_name_keeps_its_words_whole_beside_the_canvas(page):
    new_notebook(page)
    for width in (1152, 1280, 1366):
        page.set_viewport_size({"width": width, "height": 768})
        page.goto(page.url)
        if page.locator("#panel").is_hidden():
            page.get_by_role("button", name="Canvas", exact=True).click()
            page.locator(".column-toggle").click()
        expect(column(page)).to_be_visible()
        room, word = page.locator(".nb-name").evaluate("""name => {
            const pen = document.createElement("canvas").getContext("2d"), style = getComputedStyle(name);
            pen.font = style.font;
            return [name.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), pen.measureText("notebook").width];
        }""")
        assert room >= word, width
