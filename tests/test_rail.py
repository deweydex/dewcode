"""The column of open notebooks, About over the page, and dewcode's own tooltips. No Python needed."""

from helpers import add_cell, new_notebook
from playwright.sync_api import expect


def rail(page):
    return page.get_by_role("navigation", name="Open notebooks")


def test_open_notebooks_are_tabs_that_rename_and_close(page):
    new_notebook(page)
    page.locator(".nb-name").fill("First")
    first = page.evaluate("location.hash")
    new_notebook(page)
    page.locator(".nb-name").fill("Second")
    tabs = rail(page).locator(".rail-tab a")
    expect(tabs).to_have_text(["First", "Second"])
    expect(rail(page).locator("[aria-current=page]")).to_have_text("Second")

    tabs.first.click()
    expect(page.locator(".nb-name")).to_have_value("First")

    # Closing the notebook on show goes to the one beside it; closing the last goes home.
    rail(page).get_by_role("button", name="Close First").click()
    expect(page.locator(".nb-name")).to_have_value("Second")
    expect(tabs).to_have_text(["Second"])
    rail(page).get_by_role("button", name="Close Second").click()
    expect(page.locator(".home-hero")).to_be_visible()

    # Closing a tab doesn't delete the notebook.
    page.goto(first)
    expect(page.locator(".nb-name")).to_have_value("First")
    assert page.errors == []


def test_help_opens_as_a_tab_beside_your_own_notebook(page):
    new_notebook(page)
    page.locator(".nb-name").fill("Mine")
    page.get_by_role("navigation", name="dewcode").get_by_role("link", name="Help").click()
    expect(rail(page).locator(".rail-tab a")).to_have_text(["Mine", "Help"])
    rail(page).get_by_role("link", name="Mine").click()
    expect(page.locator(".nb-name")).to_have_value("Mine")
    assert page.errors == []


def test_the_current_notebook_unfolds_to_its_headings_and_follows_the_reading(page):
    new_notebook(page)
    for n in range(1, 4):
        add_cell(page, "text", f"# Part {n}\n\nSome words.\n\n## Step {n}a\n\n```python\n# not a heading\n```")
        add_cell(page, "python", "\n" * 30)
    headings = rail(page).locator(".rail-outline button")
    expect(headings).to_have_text(["Part 1", "Step 1a", "Part 2", "Step 2a", "Part 3", "Step 3a"])

    headings.nth(4).click()
    target = page.locator(".cell-prose h1", has_text="Part 3")
    expect(target).to_be_in_viewport()
    expect(rail(page).locator("[aria-current=location]")).to_have_text("Part 3")

    # Scrolling by other means moves the mark to the heading being read.
    page.locator(".cell-prose h2", has_text="Step 1a").evaluate("h => h.scrollIntoView({ block: 'start' })")
    expect(rail(page).locator("[aria-current=location]")).to_have_text("Step 1a")

    # Editing a heading changes the list.
    page.locator(".cell[data-kind=text]").first.get_by_role("button", name="Edit").click()
    page.keyboard.press("ControlOrMeta+Home")
    page.keyboard.press("End")
    page.keyboard.insert_text(" begins")
    expect(headings.first).to_have_text("Part 1 begins")
    assert page.errors == []


def test_the_column_folds_away_and_becomes_a_strip_on_a_narrower_window(page):
    new_notebook(page)
    page.get_by_role("button", name="Hide the open notebooks").click()
    expect(rail(page).locator(".rail-tabs")).to_be_hidden()
    page.reload()
    expect(rail(page).locator(".rail-tabs")).to_be_hidden()  # remembered
    page.get_by_role("button", name="Show the open notebooks").click()
    expect(rail(page).locator(".rail-tabs")).to_be_visible()

    page.set_viewport_size({"width": 900, "height": 700})
    expect(rail(page)).to_be_hidden()  # one notebook: nothing to choose between
    new_notebook(page)
    expect(rail(page)).to_be_visible()
    expect(rail(page).locator(".rail-outline")).to_have_count(0)
    assert page.errors == []


def test_about_opens_over_a_notebook_without_leaving_it(page):
    new_notebook(page)
    add_cell(page, "python", "x = 1")
    here = page.evaluate("location.hash")
    page.get_by_role("link", name="About").click()
    about = page.get_by_role("dialog", name="About dewcode")
    expect(about).to_be_visible()
    assert page.evaluate("location.hash") == here
    page.keyboard.press("Escape")
    expect(about).to_have_count(0)
    expect(page.locator(".cell")).to_have_count(1)

    # An About address still works: the home list, with About over it.
    page.goto("#/about")
    expect(page.get_by_role("dialog", name="About dewcode")).to_be_visible()
    expect(page.locator(".home-hero")).to_be_attached()
    assert page.errors == []


def test_tooltips_show_after_a_pause_or_at_once_from_the_keyboard(page):
    new_notebook(page)
    cell = add_cell(page, "python", "1")
    tip = page.get_by_role("tooltip")
    run = cell.locator(".run-button")
    run.hover()
    expect(tip).to_be_visible()
    expect(tip.locator("kbd")).to_have_text("Shift+Enter")
    page.keyboard.press("Escape")
    expect(tip).to_be_hidden()

    cell.locator(".cell-grip").focus()
    page.keyboard.press("Shift+Tab")
    page.keyboard.press("Tab")  # the grip again, reached by the keyboard
    expect(tip).to_be_visible()
    assert page.evaluate("document.activeElement.getAttribute('aria-describedby')") == "dewcode-tip"
    assert page.locator("[title]:not(iframe)").count() == 0  # no browser tooltips left
    assert page.errors == []
