"""The quieter page: Run all that becomes Stop, Download or share from the column,
the notebook's name as its title, what Run's row says about a cell, the
cell's ⋯ menu, a Web cell's tabs, and the Cells settings."""

from helpers import add_cell, new_notebook, open_settings, run, shown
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
    expect(good.locator(".run-button")).to_be_focused()   # Clear has gone, so the keyboard is given a place


def test_the_arrow_beside_run_runs_the_cells_above(page):
    new_notebook(page)
    first = add_cell(page, "javascript", "var a = 2")
    second = add_cell(page, "javascript", "a * 21")
    second.locator(".cm-content").click()
    second.get_by_role("button", name="Run more").click()
    page.get_by_role("menuitem", name="Run this and all above").click()
    expect(shown(second).locator(".output")).to_have_text("42")
    expect(first.locator(".cell-count")).not_to_have_text("")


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


def test_a_setting_applies_at_once_and_is_there_next_time(page):
    new_notebook(page)
    add_cell(page, "python", "x = 1")
    root = page.locator("html")
    open_settings(page)
    page.locator(".segmented[aria-label=Theme] button", has_text="Dark").click()
    page.get_by_role("button", name="Heather").click()
    page.get_by_label("Borders around code").fill("4")
    page.get_by_label("Line spacing").fill("2")
    page.get_by_label("Cell colours").select_option("safe")
    page.get_by_label("Run labels").check()
    chosen = {"data-theme": "dark", "data-accent": "heather", "data-borders": "highest", "data-kinds": "safe", "data-run-word": "on"}
    for name, value in chosen.items():
        expect(root).to_have_attribute(name, value)
    spacing = """() => {
      const style = getComputedStyle(document.querySelector('.cm-scroller'));
      return parseFloat(style.lineHeight) / parseFloat(style.fontSize);
    }"""
    assert abs(page.evaluate(spacing) - 2) < 0.05
    page.reload()
    for name, value in chosen.items():
        expect(root).to_have_attribute(name, value)
    open_settings(page)
    page.get_by_role("button", name="Reset all settings").click()
    expect(root).not_to_have_attribute("data-theme", "dark")
    expect(root).not_to_have_attribute("data-borders", "highest")
