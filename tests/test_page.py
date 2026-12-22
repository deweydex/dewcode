"""The page around the notebook: the column (My work, the Tour, Give feedback),
what dewcode is folded under the mark, and dewcode's own tooltips. No Python
needed. Folders, moving and deleting are in test_folders.py."""

import json

from conftest import ROOT
from helpers import add_cell, new_notebook, wait_for_notebook
from playwright.sync_api import expect
from test_folders import add_menu, expect_inside, named_notebook, new_folder, notebook_here

STARTERS = json.loads((ROOT / "starters" / "index.json").read_text())


def column(page):
    return page.get_by_role("navigation", name="Notebooks and files")


def tree(page):
    return page.get_by_role("tree", name="My work")


def names(page):
    """The notebooks in My work, as the tree shows them."""
    return tree(page).locator("[data-kind=notebook] > .tree-row .tree-name")


def on_show(page):
    return tree(page).locator("[aria-current=page] > .tree-row .tree-name")


def test_the_plain_address_opens_the_tour_first_then_the_newest_notebook(page):
    page.goto("")
    expect(page.locator(".nb-name")).to_have_value("Tour")  # a first visit: the Tour
    expect(column(page).locator(".library-foot").get_by_role("button", name="Help")).to_have_attribute("data-here", "")
    page.goto("#/reference")
    page.goto("")
    expect(page.locator(".empty-notebook")).to_be_visible()  # then, with none yet, a new notebook
    page.locator(".nb-name").fill("Mine")
    add_cell(page, "text", "kept")
    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    page.goto("#/help")  # the Tour's old address
    expect(page.locator(".nb-name")).to_have_value("Tour")
    page.goto("")
    expect(page.locator(".nb-name")).to_have_value("Mine")
    assert page.errors == []


def test_every_notebook_is_in_the_column_and_the_tour_at_its_foot(page):
    new_notebook(page)
    page.locator(".nb-name").fill("First")
    first = page.evaluate("location.hash")
    new_notebook(page)
    page.locator(".nb-name").fill("Second")
    # Newest first; the two were saved a moment apart, so their order is not certain.
    expect(names(page)).to_have_count(2)
    assert sorted(names(page).all_inner_texts()) == ["First", "Second"]
    expect(on_show(page)).to_have_text("Second")

    tree(page).get_by_role("link", name="First").click()
    expect(page.locator(".nb-name")).to_have_value("First")
    assert page.evaluate("location.hash") == first
    page.locator(".nb-name").fill("First, renamed")
    expect(on_show(page)).to_have_text("First, renamed")

    # Its menu deletes it, and the page moves to the newest one left.
    column(page).get_by_role("button", name="More for First, renamed").click()
    page.get_by_role("menuitem", name="Delete").click()
    expect(page.locator(".nb-name")).to_have_value("Second")
    expect(names(page)).to_have_text(["Second"])

    # The Tour opens from Help, at the column's foot, which marks Help, and
    # heads the column while it is on show, so its headings unfold.
    column(page).locator(".library-foot").get_by_role("button", name="Help").click()
    page.get_by_role("menuitem", name="Tour").click()
    expect(page.locator(".nb-name")).to_have_value("Tour")
    expect(column(page).locator(".library-foot [data-here]")).to_have_text("Help")
    expect(page.get_by_role("tree", name="On show").get_by_role("treeitem", name="Tour")).to_be_visible()
    expect(column(page).locator(".rail-outline [role=treeitem]").first).to_be_visible()
    assert page.errors == []


def test_a_new_notebook_left_empty_and_unnamed_is_not_kept(page):
    new_notebook(page)
    page.locator(".nb-name").fill("Named")
    new_notebook(page)
    expect(names(page)).to_have_count(2)
    expect(on_show(page)).to_have_text("Untitled notebook")
    tree(page).get_by_role("link", name="Named").click()
    expect(names(page)).to_have_text(["Named"])
    assert page.errors == []


def test_a_change_made_just_before_leaving_is_kept(page):
    new_notebook(page)
    here = page.evaluate("location.hash")
    # Its first save, and well inside the moment a save waits for.
    page.locator(".nb-name").fill("Kept on leaving")
    page.reload()
    expect(page.locator(".nb-name")).to_have_value("Kept on leaving")
    assert page.evaluate("location.hash") == here
    page.locator(".nb-name").fill("Kept again")
    page.reload()
    expect(page.locator(".nb-name")).to_have_value("Kept again")
    assert page.errors == []


def test_the_current_notebook_unfolds_to_its_headings_and_follows_the_reading(page):
    new_notebook(page)
    for n in range(1, 4):
        add_cell(page, "text", f"# Part {n}\n\nSome words.\n\n## Step {n}a\n\n```python\n# not a heading\n```")
        add_cell(page, "python", "\n" * 30)
    headings = column(page).locator(".rail-outline [role=treeitem]")
    expect(headings).to_have_text(["Part 1", "Step 1a", "Part 2", "Step 2a", "Part 3", "Step 3a"])

    headings.nth(4).click()
    target = page.locator(".cell-prose h1", has_text="Part 3")
    expect(target).to_be_in_viewport()
    expect(column(page).locator("[aria-current=location]")).to_have_text("Part 3")

    # Scrolling by other means moves the mark to the heading being read, once
    # the smooth scroll to Part 3 has finished.
    page.wait_for_function("""() => new Promise((done) => {
        let last = -1, still = 0;
        const look = () => { if (scrollY === last) { if (++still > 5) return done(true); } else { still = 0; last = scrollY; } requestAnimationFrame(look); };
        look();
    })""")
    page.locator(".cell-prose h2", has_text="Step 1a").evaluate("h => h.scrollIntoView({ block: 'start' })")
    expect(column(page).locator("[aria-current=location]")).to_have_text("Step 1a")

    # Editing a heading changes the list.
    page.locator(".cell[data-kind=text]").first.get_by_role("button", name="Edit").click()
    page.keyboard.press("ControlOrMeta+Home")
    page.keyboard.press("End")
    page.keyboard.insert_text(" begins")
    expect(headings.first).to_have_text("Part 1 begins")
    assert page.errors == []


def test_the_column_folds_away_and_opens_over_a_narrow_window(page):
    new_notebook(page)
    page.get_by_role("button", name="Hide your notebooks and files").click()
    expect(column(page)).to_be_hidden()
    page.reload()
    expect(column(page)).to_be_hidden()  # remembered
    page.get_by_role("button", name="Show your notebooks and files").click()
    expect(column(page)).to_be_visible()

    page.set_viewport_size({"width": 900, "height": 700})
    expect(column(page)).to_be_hidden()  # folded until asked for
    page.get_by_role("button", name="Show your notebooks and files").click()
    expect(column(page)).to_be_visible()
    page.keyboard.press("Escape")
    expect(column(page)).to_be_hidden()
    assert page.errors == []


def test_files_added_in_the_column_are_kept_without_python(page):
    page.goto("#/reference")  # a page with no notebook, so no Python
    column(page).locator("input[type=file][aria-label='Add files']").set_input_files(
        files=[{"name": "notes.txt", "mimeType": "text/plain", "buffer": b"hello"}])
    files = tree(page).locator("[data-kind=file] > .tree-row .tree-name")
    expect(files).to_have_text(["notes.txt"])
    page.reload()
    expect(files).to_have_text(["notes.txt"])
    column(page).get_by_role("button", name="More for notes.txt").click()
    page.get_by_role("menuitem", name="Delete").click()
    expect(files).to_have_count(0)
    assert page.errors == []


def test_the_mark_folds_what_dewcode_is_open_and_shut_without_leaving_the_notebook(page):
    page.goto("")
    intro = page.locator("#intro")
    mark = page.get_by_role("button", name="About dewcode")
    expect(intro).to_be_visible()  # open by itself on a first visit, over the Tour
    expect(mark).to_have_attribute("aria-expanded", "true")
    expect(page.locator(".nb-name")).to_have_value("Tour")
    # Going to a notebook folds it, wherever that was chosen.
    add_menu(page, "New notebook")
    page.wait_for_selector(".empty-notebook")
    expect(intro).to_be_hidden()
    add_cell(page, "python", "x = 1")
    here = page.evaluate("location.hash")

    mark.click()
    expect(intro).to_be_visible()
    page.reload()
    expect(intro).to_be_visible()  # it stays open once opened
    mark.click()
    expect(intro).to_be_hidden()
    page.reload()
    expect(page.locator(".cell")).to_have_count(1)
    expect(intro).to_be_hidden()  # it stays folded once folded

    mark.click()
    expect(intro).to_be_visible()
    assert page.evaluate("location.hash") == here
    expect(page.locator(".cell")).to_have_count(1)

    # Starting from an example folds it away, so the notebook is what shows.
    example = intro.locator(".intro-examples a").first
    title = example.inner_text()
    example.click()
    expect(intro).to_be_hidden()
    expect(page.locator(".nb-name")).to_have_value(title)  # the example has opened

    # An About address opens it with everything in it.
    page.goto("#/about")
    expect(intro).to_be_visible()
    expect(intro.locator("details.intro-more")).to_have_attribute("open", "")
    expect(page.locator(".cell").first).to_be_visible()
    assert page.errors == []


def test_a_link_to_one_notebook_shows_the_notebook_on_a_first_visit(page):
    # A teacher's link to an example, or a share link, is about that notebook:
    # what dewcode is stays folded above it.
    page.goto(f"#/start/{STARTERS[0]['file']}")
    wait_for_notebook(page)
    expect(page.locator(".nb-name")).to_have_value(STARTERS[0]["title"])
    expect(page.locator("#intro")).to_be_hidden()
    expect(page.get_by_role("button", name="About dewcode")).to_have_attribute("aria-expanded", "false")
    assert page.errors == []


def test_an_example_starts_from_the_plus_or_from_find_beside_the_notebook_on_show(page):
    named_notebook(page, "Start")
    new_folder(page, "Week 1")
    notebook_here(page, "Week 1", "Notes")
    first, last = STARTERS[0], STARTERS[-1]
    add_menu(page, "Start from an example…")
    window = page.get_by_role("dialog", name="Start from an example")
    expect(window.get_by_role("link")).to_have_count(len(STARTERS))
    window.get_by_role("link", name=first["title"]).click()
    expect(page.locator(".nb-name")).to_have_value(first["title"])
    expect(window).to_have_count(0)
    expect_inside(page, "Week 1", sorted([first["title"], "Notes"]))
    # Find offers each by name.
    page.keyboard.press("Control+k")
    page.get_by_role("combobox").fill(last["title"])
    page.get_by_role("group", name="Examples").get_by_role("option").first.click()
    expect(page.locator(".nb-name")).to_have_value(last["title"])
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


MEASURE = """() => {
  // Measured as the page draws them, so a browser that rounds letters to
  // whole pixels is measured as it shows them.
  const width = (inside, text) => {
    const s = document.createElement('span');
    s.textContent = text;
    s.style.whiteSpace = 'pre';
    inside.append(s);
    const w = s.getBoundingClientRect().width;
    s.remove();
    return w;
  };
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const code = document.querySelector('.cell[data-kind=javascript] .cm-content');
  const line = code.querySelector('.cm-line');
  const column = width(line, '0'.repeat(100)) / 100;
  const p = document.querySelector('.cell-prose p');
  const words = p.textContent;
  const editor = code.closest('.cell-editor').getBoundingClientRect();
  const run = code.closest('.cell').querySelector('.run-button').getBoundingClientRect();
  return {
    columns: (code.getBoundingClientRect().width - 1.5 * rem) / column,
    prose: p.getBoundingClientRect().width / (width(p, words) / words.length),
    runUnder: run.top >= editor.bottom && Math.abs(run.left - editor.left) < 2,
  };
}"""


def test_the_page_is_set_in_characters(page):
    page.set_viewport_size({"width": 1920, "height": 1000})
    new_notebook(page)
    add_cell(page, "text", "A paragraph long enough to fill more than one line of the page. " * 4)
    page.keyboard.press("Escape")
    add_cell(page, "javascript", "1 + 1")
    for size in (18, 22):
        page.evaluate("s => localStorage.setItem('dewcode:settings', JSON.stringify({ textSize: s, version: 3 }))", size)
        page.reload()
        page.wait_for_selector(".cell-prose p")
        page.evaluate("document.fonts.ready")
        m = page.evaluate(MEASURE)
        assert 79.5 < m["columns"] < 84, (size, m)    # at least 80 characters of code
        assert 64 < m["prose"] < 76, (size, m)         # about 70 of writing
        assert m["runUnder"], (size, m)
    assert page.errors == []


def test_every_font_loads_and_keeps_the_bar_on_screen(page):
    new_notebook(page)
    add_cell(page, "text", "# A heading long enough to reach the kind at the top right of its cell")
    page.keyboard.press("Escape")
    fonts = {"lexend": "Lexend", "dyslexic": "OpenDyslexic", "atkinson": "Atkinson Next", "serif": "Literata"}
    page.locator(".masthead-settings button").click()
    for value, family in fonts.items():
        page.get_by_label("Font", exact=True).select_option(value)
        assert page.evaluate("f => document.fonts.load(`700 20px '${f}'`).then(l => l.length)", family) == 1, family
        for width in (1440, 1280, 1024):
            page.set_viewport_size({"width": width, "height": 800})
            page.wait_for_timeout(100)
            seen = page.evaluate("""() => {
              const words = document.createRange();
              words.selectNodeContents(document.querySelector('.cell-prose h1'));
              const corner = document.querySelector('.cell-corner').getBoundingClientRect();
              const under = [...words.getClientRects()].some(r => r.right > corner.left + 2 && r.top < corner.bottom - 2);
              return { over: document.documentElement.scrollWidth - innerWidth, under };
            }""")
            assert seen == {"over": 0, "under": False}, (value, width)
    assert page.errors == []


def test_give_feedback_offers_three_doors_and_closes_with_escape(page):
    new_notebook(page)
    button = column(page).get_by_role("button", name="Give feedback")
    button.click()
    box = page.get_by_role("dialog", name="Give feedback")
    expect(box.get_by_role("link")).to_have_count(3)
    for link in box.get_by_role("link").all():
        assert link.get_attribute("href").startswith("https://github.com/")
        assert link.get_attribute("target") == "_blank"
    page.keyboard.press("Escape")
    expect(box).to_be_hidden()
    expect(button).to_be_focused()

    # With the column folded, the notebook's ⋯ menu offers the Tour and Give feedback.
    page.get_by_role("button", name="Hide your notebooks and files").click()
    page.get_by_role("button", name="More for this notebook").click()
    page.get_by_role("menuitem", name="Give feedback").click()
    expect(box).to_be_visible()
    assert page.errors == []
