"""Moving cells by their grip, changing a cell's kind, hiding code and output,
the notebook's own menu, and the note on a small screen."""

import json

from conftest import needs_python
from helpers import add_cell, download_as, new_notebook, run, settings_button
from playwright.sync_api import expect


def kinds(page):
    return [c.get_attribute("data-kind") for c in page.locator(".cell").all()]


def sources(page):
    return [c.locator(".cm-content").first.inner_text() for c in page.locator(".cell").all()]


def test_a_cell_moves_by_dragging_its_grip_and_by_arrow_keys_on_it(page):
    new_notebook(page)
    for word in ("one", "two", "three"):
        add_cell(page, "javascript", word)
    first = page.locator(".cell").first
    first.hover()
    grip = first.locator(".cell-grip").bounding_box()
    last = page.locator(".cell").last.bounding_box()
    page.mouse.move(grip["x"] + grip["width"] / 2, grip["y"] + grip["height"] / 2)
    page.mouse.down()
    page.mouse.move(grip["x"] + 4, last["y"] + last["height"] - 4, steps=10)
    expect(page.locator(".seam.drop")).to_have_count(1)
    page.mouse.up()
    assert sources(page) == ["two", "three", "one"]
    expect(page.locator(".seam.drop")).to_have_count(0)

    # The grip keeps focus, so the arrows can go on moving it.
    expect(page.locator(".cell").last.locator(".cell-grip")).to_be_focused()
    page.keyboard.press("ArrowUp")
    page.keyboard.press("ArrowUp")
    assert sources(page) == ["one", "two", "three"]
    expect(page.locator(".visually-hidden[aria-live]")).to_have_text("Moved to place 1 of 3.")

    # Escape puts a dragged cell back where it was.
    page.locator(".cell").first.hover()
    grip = page.locator(".cell").first.locator(".cell-grip").bounding_box()
    page.mouse.move(grip["x"] + 4, grip["y"] + 4)
    page.mouse.down()
    page.mouse.move(grip["x"] + 4, last["y"] + last["height"] - 4, steps=5)
    page.keyboard.press("Escape")
    page.mouse.up()
    assert sources(page) == ["one", "two", "three"]


def test_a_cells_kind_changes_from_its_margin_and_keeps_its_words(page):
    new_notebook(page)
    cell = add_cell(page, "javascript", "1 + 1")
    run(page, cell)
    expect(cell.locator(".output")).to_have_text("2")
    page.get_by_role("button", name="JavaScript cell: change its kind").click()
    expect(page.get_by_role("menuitem", name="JavaScript, as now")).to_be_disabled()
    page.get_by_role("menuitem", name="Python").click()
    assert kinds(page) == ["python"]
    cell = page.locator(".cell").first
    assert cell.locator(".cm-content").inner_text() == "1 + 1"
    expect(cell.locator(".output")).to_be_empty()            # the old kind's output is gone
    expect(cell.locator(".cell-count")).to_have_text("")
    page.locator(".toast button", has_text="Undo").click()
    assert kinds(page) == ["javascript"]
    expect(cell.locator(".output")).to_have_text("2")        # and with it, what it showed
    expect(cell.locator(".cell-count")).to_have_text("[1]")


def test_hidden_code_and_output_leave_a_stub_and_survive_a_reload_and_a_copy(page, tmp_path):
    new_notebook(page)
    cell = add_cell(page, "javascript", "var a = 1;\n'shown'")
    run(page, cell)
    for item in ("Hide code", "Hide output"):
        cell.hover()
        cell.get_by_role("button", name="More for this cell").click()
        page.get_by_role("menuitem", name=item).click()
    expect(cell.locator(".cell-editor")).to_be_hidden()
    expect(cell.locator(".output")).to_be_hidden()
    expect(cell.get_by_role("button", name="Show code (2 lines)")).to_be_visible()
    expect(cell.get_by_role("button", name="Show output")).to_be_visible()

    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    page.reload()
    cell = page.locator(".cell").first
    expect(cell.get_by_role("button", name="Show code (2 lines)")).to_be_visible()

    path = tmp_path / "hidden.ipynb"
    download_as(page, "alone (.ipynb)").save_as(path)
    meta = json.loads(path.read_text())["cells"][0]["metadata"]
    assert meta["jupyter"] == {"source_hidden": True, "outputs_hidden": True}

    page.get_by_role("button", name="More for this notebook").click()
    page.get_by_role("menuitem", name="Show all hidden code and output").click()
    expect(cell.locator(".cell-editor")).to_be_visible()
    expect(cell.locator(".output")).to_have_text("shown")

    page.goto("/")
    page.locator("#add-files").set_input_files(str(path))
    expect(page.get_by_role("button", name="Show code (2 lines)")).to_be_visible()


def test_the_notebook_menu_clears_every_output_and_can_bring_them_back(page):
    new_notebook(page)
    for code in ("'a'", "'b'"):
        run(page, add_cell(page, "javascript", code))
    page.get_by_role("button", name="More for this notebook").click()
    page.get_by_role("menuitem", name="Clear all outputs").click()
    expect(page.locator("#cells .output:not(:empty)")).to_have_count(0)
    expect(page.locator("#cells .cell-count").first).to_have_text("")
    page.locator(".toast button", has_text="Undo").click()
    expect(page.locator("#cells .output:not(:empty)")).to_have_count(2)

    page.locator(".library-foot").get_by_role("button", name="Help").click()
    page.get_by_role("menuitem", name="Keys").click()
    expect(page.get_by_role("dialog", name="Keys")).to_contain_text("Shift+Enter")
    page.get_by_role("dialog").get_by_role("button", name="Close").click()


def test_each_panel_button_opens_its_part_and_shuts_it_again(page):
    new_notebook(page)
    sidebar = page.locator("#sidebar")
    for name in ("Variables", "Reference", "Settings"):
        button = page.locator(".masthead-panel").get_by_role("button", name=name, exact=True)
        button.click()
        expect(sidebar).to_be_visible()
        expect(page.get_by_role("tab", name=name)).to_have_attribute("aria-selected", "true")
        expect(button).to_have_attribute("aria-expanded", "true")
    # The panel's own tabs move the pressed button with them.
    page.get_by_role("tab", name="Variables").click()
    expect(page.get_by_role("button", name="Variables", exact=True)).to_have_attribute("aria-expanded", "true")
    expect(settings_button(page)).to_have_attribute("aria-expanded", "false")
    page.get_by_role("button", name="Variables", exact=True).click()
    expect(sidebar).to_be_hidden()
    assert page.errors == []


@needs_python
def test_restart_and_run_all_runs_every_cell_from_a_fresh_start(page):
    new_notebook(page)
    run(page, add_cell(page, "python", "x = 1"))
    second = add_cell(page, "python", "x + 1")
    run(page, second)
    run(page, add_cell(page, "python", "x = 100"))
    page.locator(".python-chip").click()
    page.get_by_role("menuitem", name="Restart and run all").click()
    expect(page.locator("#cells .cell-count").last).to_have_text("[3]", timeout=180_000)
    expect(second.locator(".output")).to_have_text("2")      # x was 1 again, not 100
    expect(page.locator("#cells .cell-count").first).to_have_text("[1]")


def test_a_small_screen_gets_a_note_that_can_be_closed(page):
    page.set_viewport_size({"width": 400, "height": 800})
    page.goto("/")
    note = page.get_by_role("complementary", name="On a small screen")
    expect(note).to_contain_text("works best on a bigger screen")
    note.get_by_role("button", name="Close").click()
    expect(note).to_be_hidden()
    page.reload()
    expect(page.locator(".masthead")).to_be_visible()
    expect(note).to_be_hidden()
    page.set_viewport_size({"width": 1200, "height": 800})


def test_a_web_page_keeps_running_while_cells_come_and_go_around_it(page):
    new_notebook(page)
    web = add_cell(page, "web", "<button>0</button>", js="const b = document.querySelector('button'); b.onclick = () => { b.textContent = Number(b.textContent) + 1; };")
    web.locator(".run-button").click()
    count = web.locator("iframe.web-frame").content_frame.get_by_role("button")
    count.click()
    expect(count).to_have_text("1")
    below = add_cell(page, "javascript", "2 + 2")
    below.locator(".cm-content").click()
    page.keyboard.press("Shift+Enter")  # which adds a cell at the end
    expect(page.locator("#cells .cell")).to_have_count(3)
    below.locator(".cell-grip").press("ArrowDown")  # past the new one
    page.locator("#cells .cell").nth(1).locator(".cell-more").click()
    page.get_by_role("menuitem", name="Delete").click()
    expect(page.locator("#cells .cell")).to_have_count(2)
    count.click()
    expect(count).to_have_text("2")


def seam_words(seam):
    return [b.inner_text().replace("\u25be", "").strip() for b in seam.locator(".add").all()]


def test_a_seam_offers_more_of_the_code_above_then_text_then_the_rest(page):
    new_notebook(page)
    add_cell(page, "sql", "SELECT 1;")
    end = page.locator(".seam.always")
    assert seam_words(end) == ["+ SQL", "+ Text", "+ more"]
    end.locator(".add-more").click()
    assert page.get_by_role("menuitem").all_inner_texts() == ["Python", "JavaScript", "Web"]
    page.keyboard.press("Escape")
    # A text cell doesn't count: the seam under it follows the SQL above.
    add_cell(page, "text", "Notes")
    assert seam_words(end) == ["+ SQL", "+ Text", "+ more"]
    # With nothing above it, the first seam offers Python.
    assert seam_words(page.locator(".seam").first) == ["+ Python", "+ Text", "+ more"]
    # The first button makes more of the same; a change of kind carries through.
    end.locator(".add").first.click()
    assert kinds(page) == ["sql", "text", "sql"]
    page.locator(".cell").last.locator(".cell-kind").click()
    page.get_by_role("menuitem", name="JavaScript").click()
    assert seam_words(end) == ["+ JavaScript", "+ Text", "+ more"]
    end.locator(".add-more").click()
    page.get_by_role("menuitem", name="Web").click()
    assert kinds(page) == ["sql", "text", "javascript", "web"]
    assert seam_words(end) == ["+ Web", "+ Text", "+ more"]
    assert page.errors == []
