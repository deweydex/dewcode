"""What a reader makes their own: a look, what a new notebook has, how typing
is helped, and the ways it all goes with them. No Python needed."""

import pytest
from helpers import add_cell, name_here, new_notebook, open_settings, panel, wait_for_notebook
from playwright.sync_api import expect
from realfolder import STAND_IN, keep_in_folder, wait_text, window


def paper(page):
    return page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()")


def test_a_look_of_the_reader_s_own_is_kept_and_put_back(page):
    new_notebook(page)
    open_settings(page)
    look = page.get_by_role("group", name="Look")
    look.get_by_role("button", name="Plum").click()
    assert paper(page) == "#2a1b33"
    page.get_by_label("Page colour", exact=True).fill("#ffee88")
    # The words were pale, for a dark page.
    assert paper(page) == "#ffee88"
    expect(page.locator("html")).to_have_attribute("data-theme", "light")
    page.get_by_label("A name for your look").fill("Lemon")
    page.get_by_role("button", name="Keep this look").click()
    look.get_by_role("button", name="Dew").click()
    look.get_by_role("button", name="Lemon").click()
    page.reload()
    assert paper(page) == "#ffee88"
    # Each thing changed can go back by itself, and a setting is found by its words.
    open_settings(page)
    page.get_by_label("Text size", exact=True).fill("22")
    page.get_by_label("Find a setting").fill("text size")
    expect(page.locator(".settings .setting:visible")).to_have_count(2)   # and Code size, beside the text
    page.get_by_role("button", name="Put back Text size").click()
    expect(page.get_by_role("button", name="Put back Text size")).to_have_count(0)
    assert page.evaluate("getComputedStyle(document.documentElement).fontSize") == "19px"
    page.get_by_role("button", name="Reset all settings").click()
    assert paper(page) == "#fbfcfe"
    expect(look.get_by_role("button", name="Lemon")).to_be_visible()


def test_a_new_notebook_and_dewcode_open_as_the_reader_chose(page):
    new_notebook(page)
    add_cell(page, "python", "import pandas as pd")
    mine = page.url
    open_settings(page)
    page.get_by_label("New notebook", exact=True).select_option("mine")
    page.get_by_role("button", name="Take the cells of this notebook").click()
    page.get_by_label("Opens at").select_option("new")
    new_notebook(page)
    expect(page.locator("#cells .cell .cm-content").last).to_have_text("import pandas as pd")
    # Nobody has written in it, so nothing of it is kept.
    left = page.url.split("/")[-1]
    page.goto(mine)
    wait_for_notebook(page)
    assert not page.evaluate("async (id) => (await import('/app/work.js')).tree.items.has(id)", left)
    page.goto("about:blank")
    page.goto("/")
    page.wait_for_function("() => location.hash.startsWith('#/n/')")
    wait_for_notebook(page)
    assert page.url != mine
    expect(name_here(page)).to_have_value("Untitled notebook 2")


def test_help_with_typing_can_be_changed_while_code_is_open(page):
    new_notebook(page)
    code = add_cell(page, "python", "").locator(".cm-content")
    code.click()
    page.keyboard.type("f(")
    expect(code).to_have_text("f()")
    open_settings(page)
    page.get_by_label("Close brackets and quotes").uncheck()
    code.click()
    page.keyboard.press("End")
    page.keyboard.type(" g(")
    expect(code).to_have_text("f() g(")


def test_settings_go_with_the_reader_in_a_link(page, browser):
    new_notebook(page)
    open_settings(page)
    page.get_by_role("group", name="Look").get_by_role("button", name="Seaside").click()
    page.get_by_label("Your name").fill("Sam Okafor")
    page.get_by_label("Your name").press("Enter")
    link = page.evaluate("async () => (await import('/app/settings.js')).settingsLink()")
    other = browser.new_context()
    there = other.new_page()
    there.goto(link)
    there.get_by_role("button", name="Use these settings").click()
    there.wait_for_function("() => !location.hash.startsWith('#/settings')")
    assert paper(there) == "#e4f3f7"
    assert "Sam" not in there.evaluate("localStorage.getItem('dewcode:settings')")
    there.goto(link[:-6])
    expect(there.get_by_role("dialog", name="This link isn't whole")).to_be_visible()
    other.close()


@pytest.mark.parametrize("given", [{"page": "url(https://example.com)", "textSize": 900, "font": "x", "myLooks": [{"id": "a"}], "nothing": 1}])
def test_a_link_can_only_set_what_a_setting_can_be(page, given):
    page.goto("/")
    assert page.evaluate("async (given) => (await import('/app/settings.js')).cleaned(given)", given) == {}


def test_settings_are_kept_in_the_reader_s_folder_and_come_back(page):
    page.add_init_script(STAND_IN)
    new_notebook(page)
    keep_in_folder(page)
    window(page).get_by_role("button", name="Done").click()
    open_settings(page)
    page.get_by_role("group", name="Look").get_by_role("button", name="Blush").click()
    wait_text(page, "dewcode settings.json", "blush")
    assert page.evaluate("async () => (await mine.named('dewcode settings.json')) ?? null") is None
    # On another computer, where nothing has been chosen yet.
    page.evaluate("for (const key of ['settings', 'settings-changed', 'look']) localStorage.removeItem(`dewcode:${key}`)")
    page.reload()
    page.wait_for_function("() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim() === '#fdeeee'")
    expect(panel(page, "Settings")).to_be_hidden()
