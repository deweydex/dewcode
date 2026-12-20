"""The quieter page: Run all that becomes Stop, Download or share from the column,
the notebook's name as its title, what Run's row says about a cell, the
cell's ⋯ menu, a Web cell's tabs, and the Cells settings."""

from helpers import add_cell, new_notebook, open_settings, run
from playwright.sync_api import expect

SLOW = "new Promise((r) => setTimeout(() => r('done'), 1500))"


def test_run_all_becomes_stop_while_a_cell_runs_and_comes_back_after(page):
    new_notebook(page)
    add_cell(page, "javascript", SLOW)
    run_all = page.get_by_role("button", name="Run all")
    run_all.click()
    expect(page.get_by_role("button", name="Stop")).to_be_visible()
    expect(run_all).to_be_hidden()
    # The keyboard stays on whichever of the two is showing.
    expect(page.get_by_role("button", name="Stop")).to_be_focused()
    expect(run_all).to_be_visible(timeout=10_000)
    expect(page.get_by_role("button", name="Stop")).to_be_hidden()


def test_keep_a_copy_opens_from_the_notebooks_row_and_from_the_bars_menu(page):
    new_notebook(page)
    page.locator(".nb-name").fill("Kept")
    row = page.get_by_role("tree", name="My work").locator("[aria-current=page]")
    expect(row).to_contain_text("Kept")   # the name is shown once in the column, once as the title
    row.get_by_role("button", name="Download or share").click()
    expect(page.get_by_role("dialog", name="Download or share")).to_be_visible()
    page.get_by_role("button", name="Close").click()
    page.get_by_role("button", name="More for this notebook").click()
    page.get_by_role("menuitem", name="Download or share…").click()
    expect(page.get_by_role("dialog", name="Download or share")).to_be_visible()


def test_the_tours_title_cannot_be_renamed(page):
    page.goto("#/tour")
    expect(page.locator(".nb-name")).to_have_value("Tour")
    expect(page.locator(".nb-name")).to_have_attribute("readonly", "")


def test_runs_row_says_whether_a_cell_ran_changed_or_failed(page):
    new_notebook(page)
    good = add_cell(page, "javascript", "1 + 1")
    bad = add_cell(page, "javascript", "noSuchName")
    expect(good.locator(".run-state")).to_have_text("Not run yet")
    run(page, good)
    expect(good.locator(".run-state")).not_to_have_text("Not run yet")
    expect(good.get_by_role("button", name="Clear")).to_be_visible()
    good.locator(".cm-content").click()
    page.keyboard.type(" ")
    expect(good.locator(".run-state")).to_have_text("Changed since it ran")
    run(page, bad)
    expect(bad.locator(".run-state")).to_have_text("Failed")
    good.get_by_role("button", name="Clear").click()
    expect(good.locator(".output")).to_be_empty()
    expect(good.get_by_role("button", name="Clear")).to_be_hidden()


def test_the_arrow_beside_run_runs_the_cells_above(page):
    new_notebook(page)
    first = add_cell(page, "javascript", "var a = 2")
    second = add_cell(page, "javascript", "a * 21")
    second.locator(".cm-content").click()
    second.get_by_role("button", name="Run more").click()
    page.get_by_role("menuitem", name="Run this and all above").click()
    expect(second.locator(".output")).to_have_text("42")
    expect(first.locator(".cell-count")).not_to_have_text("")


def test_a_cells_menu_adds_a_cell_below_and_copies_the_code(page):
    page.context.grant_permissions(["clipboard-read", "clipboard-write"])
    new_notebook(page)
    cell = add_cell(page, "javascript", "'copied'")
    cell.get_by_role("button", name="More for this cell").click()
    page.get_by_role("menuitem", name="Copy the code").click()
    assert page.evaluate("navigator.clipboard.readText()") == "'copied'"
    cell.get_by_role("button", name="More for this cell").click()
    page.get_by_role("menuitem", name="Add a cell below…").click()
    page.get_by_role("menuitem", name="SQL").click()
    expect(page.locator(".cell").last).to_have_attribute("data-kind", "sql")


def test_a_web_cell_shows_its_parts_as_tabs_with_line_counts_or_side_by_side(page):
    new_notebook(page)
    cell = add_cell(page, "web", "<p id=hi>Hi</p>", css="p { color: green; }\nh1 { color: red; }", js="document.getElementById('hi').textContent = 'Changed'")
    expect(cell.get_by_role("tab", name="CSS")).to_contain_text("2")
    expect(cell.get_by_role("tab", name="JavaScript")).to_have_attribute("aria-selected", "true")
    expect(cell.locator(".web-pane").nth(0)).to_be_hidden()
    cell.get_by_role("button", name="Side by side").click()
    for i in range(3):
        expect(cell.locator(".web-pane").nth(i)).to_be_visible()
    cell.get_by_role("button", name="Show as tabs").click()
    expect(cell.locator(".web-pane").nth(0)).to_be_hidden()
    cell.locator(".run-button").click()
    expect(cell.frame_locator(".web-frame").locator("#hi")).to_have_text("Changed")


def test_a_web_cell_opens_in_a_tab_of_its_own_and_becomes_a_project(page):
    new_notebook(page)
    page.locator(".nb-name").fill("Site")
    cell = add_cell(page, "web", "<title>My page</title><p id=hi>Hi</p>", js="document.getElementById('hi').textContent = 'Ran'")
    cell.get_by_role("button", name="More for this cell").click()
    with page.context.expect_page() as opened:
        page.get_by_role("menuitem", name="Open the page in a new tab").click()
    tab = opened.value
    expect(tab.frame_locator("iframe").locator("#hi")).to_have_text("Ran")
    assert tab.evaluate("window.opener") is None
    tab.close()
    cell.get_by_role("button", name="More for this cell").click()
    page.get_by_role("menuitem", name="Make a project of it").click()
    expect(page.locator(".nb-name")).to_have_value("My page")
    expect(page.locator(".cell")).to_have_count(1)
    expect(page.locator(".cell")).to_have_attribute("data-kind", "web")


def test_cells_settings_set_borders_colours_and_whats_beside_run(page):
    new_notebook(page)
    add_cell(page, "python", "x = 1")
    open_settings(page)
    page.get_by_label("Borders round code").select_option("highest")
    page.get_by_label("Kinds of cell").select_option("safe")
    page.get_by_label("The word Run on every cell, not only the one you're in").check()
    root = page.locator("html")
    expect(root).to_have_attribute("data-borders", "highest")
    expect(root).to_have_attribute("data-kinds", "safe")
    expect(root).to_have_attribute("data-run-word", "on")
    # Kept for the next visit, and applied before the page draws.
    page.reload()
    expect(page.locator("html")).to_have_attribute("data-borders", "highest")
    expect(page.locator("html")).to_have_attribute("data-kinds", "safe")
