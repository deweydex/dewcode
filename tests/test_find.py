"""Find: one field in the bar, opened from anywhere with Ctrl K, over the
student's notebooks, folders and files (each with its path), their headings
and lines, settings, the Reference, the Tour and Recently deleted."""

import re

from helpers import add_cell, name_here, new_notebook, panel, shown
from mywork import find, item, lab_beside_week_2, named_notebook, option, row_menu
from playwright.sync_api import expect


def test_find_reaches_files_notebooks_and_lines_with_where_they_are(page, tmp_path):
    lab_beside_week_2(page, tmp_path)
    add_cell(page, "python", "total = 42\nprint(total)")
    # A notebook opens.
    results = find(page, "start")
    expect(option(results, "Start").locator(".find-detail")).to_have_text("My work")
    page.keyboard.press("Enter")
    expect(name_here(page)).to_have_value("Start")
    # A file comes with its folder; Enter opens it.
    results = find(page, "marks")
    file = option(results, "marks.csv")
    expect(file).to_have_attribute("aria-selected", "true")
    expect(file.locator(".find-detail")).to_have_text("Week 2/")
    page.keyboard.press("Enter")
    expect(page.get_by_role("textbox", name="File's name")).to_have_value("marks.csv")
    expect(results).to_be_hidden()
    # A line of another notebook's cell opens that notebook with the line chosen.
    results = find(page, "total = 42")
    line = option(results, "total = 42")
    expect(line.locator(".find-detail")).to_have_text("Lab, cell 1")
    page.keyboard.press("Enter")
    expect(name_here(page)).to_have_value("Lab")
    editor = shown(page).locator(".cell").first.locator(".cm-content")
    expect(editor).to_be_focused()
    assert page.evaluate("getSelection().toString()") == "total = 42"
    # Escape clears what was typed, then closes.
    results = find(page, "zzz")
    expect(results).to_contain_text("Nothing matches zzz")
    page.keyboard.press("Escape")
    expect(page.get_by_role("combobox")).to_have_value("")
    page.keyboard.press("Escape")
    expect(results).to_be_hidden()


def test_find_stays_closed_when_the_place_the_keyboard_came_from_is_gone(page):
    new_notebook(page)
    add_cell(page, "python", "").locator(".cm-content").focus()
    # As when another notebook comes in place of the one with the cursor in it,
    # with Find used before the page has been drawn again.
    has_keyboard = page.evaluate("""() => {
        const press = (key, ctrlKey = false) => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey, bubbles: true }));
        document.activeElement.closest(".cell").hidden = true;
        press("k", true);
        press("Escape");
        return document.activeElement.matches(".find input");
    }""")
    assert not has_keyboard
    page.wait_for_timeout(500)   # what there is to find has been gathered by now
    expect(page.locator(".workbench:not([hidden]) .find-results")).to_be_hidden()


def test_a_slash_looks_inside_a_folder_from_the_notebook_on_show(page, tmp_path):
    lab_beside_week_2(page, tmp_path)
    # From Lab, in Week 3, ../ is My work.
    results = find(page, "../")
    expect(results.locator(".find-group").first).to_have_text("In My work")
    expect(option(results, "Week 2/")).to_be_visible()
    expect(option(results, "Start")).to_be_visible()
    # Capitals aside, and a folder anywhere by its name.
    page.get_by_role("combobox").fill("week 2/m")
    expect(option(page.get_by_role("listbox"), "marks.csv")).to_be_visible()
    # Choosing a folder goes into it, in the field.
    page.get_by_role("combobox").fill("../w")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Enter")
    expect(page.get_by_role("combobox")).to_have_value("Week 3/")
    expect(option(page.get_by_role("listbox"), "Lab")).to_be_visible()
    page.get_by_role("combobox").fill("nowhere/")
    expect(page.get_by_label("Results", exact=True)).to_contain_text("No folder nowhere/ from here.")


def test_a_result_an_arrow_reached_stays_chosen_as_more_is_found(page):
    """The Reference and the Tour are read once Find opens; when they arrive
    the results are drawn again, and the choice made meanwhile holds."""
    page.add_init_script("""const real = window.fetch;
      window.fetch = (...a) => (String(a[0]).includes('tour.ipynb') ? new Promise((go) => { window.letGo = () => go(real(...a)); }) : real(...a));""")
    named_notebook(page, "Lab one")
    named_notebook(page, "Lab two")
    results = find(page, "lab")
    page.keyboard.press("ArrowDown")
    chosen = results.locator("[role=option][aria-selected=true] .find-label").inner_text()
    page.wait_for_function("!!window.letGo")
    page.evaluate("document.querySelector('.find-results').firstChild.dataset.old = '1'; window.letGo()")
    page.wait_for_function("!document.querySelector('.find-results').firstChild.dataset.old")
    expect(results.locator("[role=option][aria-selected=true] .find-label")).to_have_text(chosen)
    assert results.locator("[role=option]").first.get_attribute("aria-selected") == "false"


def test_a_group_with_more_than_it_lists_says_so_and_shows_them(page):
    named_notebook(page, "Lab")
    add_cell(page, "python", "\n".join(f"row_{n:02} = {n}" for n in range(1, 21)))
    page.wait_for_selector(".saved-note:visible:text('Saved in ')")
    lines = page.get_by_role("group", name="In cells").get_by_role("option")
    find(page, "row_")
    more = page.get_by_role("option", name="Show 12 more")
    expect(lines).to_have_count(9)
    # By the keyboard: the first of what it shows is chosen, in its place.
    page.keyboard.press("ArrowUp")
    expect(more).to_have_attribute("aria-selected", "true")
    page.keyboard.press("Enter")
    expect(more).to_have_count(0)
    expect(lines).to_have_count(20)
    expect(lines.nth(8)).to_have_attribute("aria-selected", "true")
    page.keyboard.press("Enter")
    expect(shown(page).locator(".cell").first.locator(".cm-content")).to_be_focused()
    assert page.evaluate("getSelection().toString()") == "row_09 = 9"
    # Typed again, it lists the best few again; and the mouse shows more too.
    find(page, "row_")
    more.click()
    expect(lines).to_have_count(20)
    expect(page.get_by_role("combobox")).to_be_focused()
    # One more takes the line's place instead.
    page.get_by_role("combobox").fill("row_0")
    expect(lines).to_have_count(9)
    expect(page.get_by_role("option", name=re.compile("^Show"))).to_have_count(0)


def test_headings_settings_reference_and_answers(page):
    named_notebook(page, "Lab")
    add_cell(page, "text", "## Results\n\nWhat the data said.")
    # A heading goes to its place in its notebook.
    results = find(page, "results")
    heading = option(results, "Results")
    expect(heading.locator(".find-detail")).to_have_text("Lab")
    page.keyboard.press("Enter")
    # A setting opens the panel at it, its control focused.
    find(page, "line numbers")
    page.keyboard.press("Enter")
    expect(panel(page, "Settings").get_by_label("Line numbers", exact=True)).to_be_focused()
    # A topic of the Reference opens there, in its language.
    results = find(page, "slicing")
    expect(option(results, "Slicing").locator(".find-detail")).to_have_text("Python: Text")
    page.keyboard.press("Enter")
    expect(panel(page, "Reference")).to_be_visible()
    expect(page.locator(".ref-entry summary", has_text="Slicing")).to_be_focused()
    # A section of the Tour opens the Tour there.
    results = find(page, "where your files are")
    page.keyboard.press("Enter")
    expect(page).to_have_url(re.compile("#/tour$"))
    expect(shown(page).locator(".cell.current h2", has_text="Where your files are")).to_be_visible()
    # A question in words gets an answer that leads somewhere.
    results = find(page, "how do I save")
    expect(results.locator(".find-answer")).to_contain_text("saves itself")
    expect(results.locator(".find-answer .find-detail")).to_have_text("Download or share…")


def test_what_was_deleted_is_found_and_put_back(page):
    named_notebook(page, "Old essay")
    named_notebook(page, "Lab")
    row_menu(page, "Old essay", "Delete")
    results = find(page, "essay")
    gone = option(results, "Old essay")
    expect(gone.locator(".find-detail")).to_contain_text("was in My work, today")
    # The question, asked with Shift held, is answered as it is without.
    results = find(page, "deleted")
    expect(results.locator(".find-answer")).to_be_visible()
    page.keyboard.press("Shift+Enter")
    expect(item(page, "Recently deleted")).to_have_attribute("aria-expanded", "true")
    find(page, "essay")
    page.keyboard.press("Enter")
    expect(item(page, "Old essay")).to_be_visible()
    expect(item(page, "Recently deleted")).to_have_count(0)
