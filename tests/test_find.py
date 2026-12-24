"""Find: one field in the bar, opened from anywhere with Ctrl K, over the
student's notebooks, folders and files (each with its path), their headings
and lines, settings, the Reference, the Tour and Recently deleted."""

import json
import re

from conftest import ROOT
from helpers import add_cell
from playwright.sync_api import expect
from test_folders import item, named_notebook, row_menu
from test_paths import lab_beside_week_2

MOD = "Control"


def find(page, typed):
    """Open Find with the keyboard, type, and return the results box."""
    page.keyboard.press(f"{MOD}+k")
    field = page.get_by_role("combobox", name="Find a notebook, file, heading or setting")
    expect(field).to_be_focused()
    field.fill(typed)
    return page.get_by_label("Results", exact=True)  # a list to choose from, or a line that says there is none


def option(results, label):
    return results.get_by_role("option").filter(has=results.page.locator(".find-label", has_text=label)).first


def test_find_reaches_files_notebooks_and_lines_with_where_they_are(page, tmp_path):
    lab_beside_week_2(page, tmp_path)
    add_cell(page, "python", "total = 42\nprint(total)")
    # A notebook opens.
    results = find(page, "start")
    expect(option(results, "Start").locator(".find-detail")).to_have_text("My work")
    page.keyboard.press("Enter")
    expect(page.locator(".nb-name")).to_have_value("Start")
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
    expect(page.locator(".nb-name:visible")).to_have_value("Lab")
    editor = page.locator(".cell").first.locator(".cm-content")
    expect(editor).to_be_focused()
    assert page.evaluate("getSelection().toString()") == "total = 42"
    # Escape clears what was typed, then closes.
    results = find(page, "zzz")
    expect(results).to_contain_text("Nothing matches zzz")
    page.keyboard.press("Escape")
    expect(page.get_by_role("combobox")).to_have_value("")
    page.keyboard.press("Escape")
    expect(results).to_be_hidden()
    assert page.errors == []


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
    assert page.errors == []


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
    expect(page.get_by_role("tab", name="Settings")).to_have_attribute("aria-selected", "true")
    expect(page.locator("#sidebar-panel :focus")).to_have_count(1)
    # A topic of the Reference opens there, in its language.
    results = find(page, "slicing")
    expect(option(results, "Slicing").locator(".find-detail")).to_have_text("Python: Text")
    page.keyboard.press("Enter")
    expect(page.get_by_role("tab", name="Reference")).to_have_attribute("aria-selected", "true")
    expect(page.locator(".ref-entry summary", has_text="Slicing")).to_be_focused()
    # A section of the Tour opens the Tour there.
    results = find(page, "where your files are")
    page.keyboard.press("Enter")
    expect(page).to_have_url(re.compile("#/tour$"))
    expect(page.locator(".cell.current h2", has_text="Where your files are")).to_be_visible()
    # A question in words gets an answer that leads somewhere.
    results = find(page, "how do I save")
    expect(results.locator(".find-answer")).to_contain_text("saves itself")
    expect(results.locator(".find-answer .find-detail")).to_have_text("Download or share…")
    assert page.errors == []


def test_an_example_is_found_by_its_name_and_opens_as_a_notebook(page):
    named_notebook(page, "Lab")
    starter = json.loads((ROOT / "starters" / "index.json").read_text())[-1]
    results = find(page, starter["title"])
    expect(option(results, starter["title"])).to_be_visible()
    # Typing "example" lists them all.
    page.get_by_role("combobox").fill("example")
    expect(results.locator(".find-example")).to_have_count(len(list((ROOT / "starters").glob("*.ipynb"))))
    option(results, starter["title"]).click()
    expect(page.locator(".nb-name")).to_have_value(starter["title"])
    expect(page).to_have_url(re.compile("#/n/"))   # a notebook of the student's own
    assert page.errors == []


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
    assert page.errors == []
