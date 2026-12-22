"""A place for every control: one word per action, drawn from one list into
the menus and Find; Python's chip; Help at the column's foot; Settings at the
bar's right end;
right-click on a cell; and Show me, which opens where an action lives."""

from helpers import add_cell, new_notebook, open_settings, settings_button
from playwright.sync_api import expect
from test_find import find, option
from test_folders import item, named_notebook


def menu_words(page):
    return [t.split("\n")[0] for t in page.locator(".menu [role=menuitem]").all_inner_texts()]


def test_the_bar_holds_pythons_chip_and_settings_and_the_foot_holds_help(page):
    new_notebook(page)
    # No Restart button or status line in the bar: one chip for Python.
    expect(page.locator(".masthead [data-panel=settings]")).to_have_count(0)
    expect(page.locator(".masthead").get_by_role("button", name="Restart", exact=True)).to_have_count(0)
    chip = page.locator(".python-chip")
    chip.click()
    expect(page.locator(".menu .menu-note")).not_to_be_empty()
    assert menu_words(page) == ["Restart Python", "Restart and run all"]
    page.keyboard.press("Escape")
    # Help is a small menu: the Tour, Keys and Find, then dewcode's own pages.
    foot = page.locator(".library-foot")
    foot.get_by_role("button", name="Help").click()
    assert menu_words(page) == ["Tour", "Keys", "Find", "What dewcode can do", "Teach with dewcode", "About dewcode"]
    # At the foot of the window, a menu opens upwards, to be seen whole.
    expect(page.locator(".menu")).to_be_in_viewport(ratio=1)
    page.get_by_role("menuitem", name="Find").click()
    expect(page.get_by_role("combobox")).to_be_focused()
    page.keyboard.press("Escape")
    # Settings opens the panel on the right, and shows pressed while it's open.
    open_settings(page)
    expect(page.get_by_role("tab", name="Settings")).to_have_attribute("aria-selected", "true")
    expect(foot.get_by_role("button", name="Settings")).to_have_count(0)
    expect(settings_button(page)).to_have_attribute("aria-expanded", "true")
    # From a page with no notebook, Settings opens the newest notebook at Settings.
    page.goto("#/reference")
    open_settings(page)
    expect(page.get_by_role("tab", name="Settings")).to_have_attribute("aria-selected", "true")
    assert page.errors == []


def test_a_notebooks_row_and_the_bar_say_the_same_words(page):
    named_notebook(page, "Lab")
    add_cell(page, "python", "x = 1")
    item(page, "Lab").locator(":scope > .tree-row .library-more").click()
    row = menu_words(page)
    page.keyboard.press("Escape")
    assert row[2:] == ["Rename", "Duplicate", "Move to…", "Download or share…", "Delete"]
    # The bar's ⋯ is the row's menu, with what acts on the whole notebook above it.
    page.get_by_role("button", name="More for this notebook").click()
    bar = menu_words(page)
    assert bar[0] == "Clear all outputs"
    assert bar[-5:] == row[-5:]
    page.get_by_role("menuitem", name="Duplicate").click()
    expect(page.locator(".toast")).to_have_text("Duplicated Lab as Lab copy.")
    expect(item(page, "Lab copy")).to_be_visible()
    # A cell's ⋯ keeps Add a cell below…, and says Duplicate too.
    page.locator(".cell .cell-more").first.click()
    words = menu_words(page)
    assert "Add a cell below…" in words and "Duplicate" in words and "Make a copy" not in words
    assert page.errors == []


def test_right_click_on_a_cell_opens_its_menu_but_code_keeps_the_browsers(page):
    new_notebook(page)
    cell = add_cell(page, "python", "x = 1")
    cell.locator(".cell-foot").click(button="right", position={"x": 600, "y": 10})
    expect(page.locator(".menu")).to_be_visible()
    assert "Copy the code" in menu_words(page)
    page.keyboard.press("Escape")
    expect(page.locator(".menu")).to_have_count(0)
    cell.locator(".cm-content").click(button="right")
    expect(page.locator(".menu")).to_have_count(0)
    assert page.errors == []


def test_find_does_an_action_or_shows_where_it_lives(page):
    named_notebook(page, "Lab")
    add_cell(page, "python", "x = 1")
    # With nothing typed, every action, grouped by whose it is, none chosen.
    page.keyboard.press("Control+k")
    results = page.get_by_role("listbox", name="Results")
    groups = results.locator(".find-group").all_inner_texts()
    assert groups[:3] == ["This notebook", "This cell", "Python"] and "My work" in groups and "Help" in groups
    expect(page.get_by_role("combobox")).not_to_have_attribute("aria-activedescendant", "find-0")
    # The words students use find the action, and say where it lives.
    page.get_by_role("combobox").fill("upload")
    add_files = option(results, "Add files…")
    expect(add_files.locator(".find-detail")).to_have_text("The + by My work")
    # Show me opens the menu it is in, focused on it.
    page.keyboard.press("Shift+Enter")
    expect(page.locator(".menu [data-action=add-files]")).to_be_focused()
    expect(page.locator(".menu [data-action=add-files]")).to_have_class("shown-here")
    page.keyboard.press("Escape")
    results = find(page, "restart kernel")
    expect(option(results, "Restart Python")).to_have_attribute("aria-selected", "true")
    page.keyboard.press("Shift+Enter")
    expect(page.locator(".menu [data-action=restart]")).to_be_focused()
    page.keyboard.press("Escape")
    # Enter does it.
    results = find(page, "duplicate")
    expect(results.locator(".find-action").first.locator(".find-detail")).to_have_text("This notebook's ⋯")
    page.keyboard.press("Enter")
    expect(page.locator(".toast")).to_have_text("Duplicated Lab as Lab copy.")
    # A setting's word finds the panel's Settings; Show me lights the bar's button.
    find(page, "preferences")
    page.keyboard.press("Shift+Enter")
    expect(settings_button(page)).to_be_focused()
    assert page.errors == []


def test_download_or_share_from_another_notebooks_row_opens_it_there(page):
    named_notebook(page, "First")
    named_notebook(page, "Second")
    item(page, "First").locator(":scope > .tree-row .library-more").click()
    page.get_by_role("menuitem", name="Download or share…").click()
    expect(page.locator(".nb-name")).to_have_value("First")
    expect(page.get_by_role("dialog", name="Download or share")).to_be_visible()
    assert page.errors == []
