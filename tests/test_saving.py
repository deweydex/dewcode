"""What is typed is kept: when a save fails, when the page is left or the
window closed, and when the same thing is open in two tabs. The same promises
hold for a notebook and for a file. No Python needed, but for one test."""

import pytest
from conftest import needs_python
from helpers import add_cell, new_notebook, output, run, set_code, wait_for_notebook
from mywork import held, item, lab, open_file, words
from playwright.sync_api import expect

# While window.full is true the store has no room, as when a computer's disk
# is full: every write to it fails, and says so as a browser does.
FULL = """
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...given) {
    if (sessionStorage.getItem('full')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    return put.apply(this, given);
  };
"""


def full(page, yes):
    page.evaluate("(yes) => yes ? sessionStorage.setItem('full', '1') : sessionStorage.removeItem('full')", yes)


def cells(page):
    return page.locator("#cells .cell .cm-content")


def note(page):
    return page.locator("#main .saved-note:visible")


def second_tab(page):
    other = page.context.new_page()
    other.goto(page.url)
    return other


@pytest.fixture
def small_store(page):
    page.add_init_script(FULL)
    page.reload()
    return page


# ------------------------------------------------------------ a save that fails


def test_a_notebook_that_could_not_be_saved_is_saved_once_there_is_room(small_store):
    page = small_store
    new_notebook(page)
    add_cell(page, "javascript", "1")
    expect(note(page)).to_contain_text("Saved")
    full(page, True)
    set_code(page, cells(page).first, "typed with no room")
    expect(note(page)).to_have_text("Not saved")
    expect(page.locator(".toast")).to_contain_text("no room")
    full(page, False)
    expect(note(page)).to_contain_text("Saved", timeout=12_000)  # with nothing more typed
    expect(page.locator(".toast", has_text="no room")).to_have_count(0)
    page.reload()
    expect(cells(page).first).to_have_text("typed with no room")


def test_a_later_notice_leaves_the_one_about_a_save_that_fails(small_store):
    page = small_store
    new_notebook(page)
    add_cell(page, "javascript", "1")
    expect(note(page)).to_contain_text("Saved")
    full(page, True)
    set_code(page, cells(page).first, "typed with no room")
    unsaved = page.locator(".toast", has_text="no room")
    expect(unsaved).to_be_visible()
    for n in range(2):
        page.evaluate("(n) => import('/app/ui.js').then(({ toast }) => toast(`Another thing ${n}`))", n)
    expect(page.locator(".toast", has_text="Another thing")).to_have_text(["Another thing 1"])
    expect(unsaved).to_be_visible()
    full(page, False)
    expect(unsaved).to_have_count(0, timeout=12_000)


def test_a_file_that_could_not_be_saved_is_saved_once_there_is_room(small_store):
    page = small_store
    lab(page, ("notes.txt", b"start"))
    open_file(page, "notes.txt")
    full(page, True)
    set_code(page, words(page, "notes.txt"), "typed with no room")
    expect(note(page)).to_have_text("Not saved")
    assert held(page, "notes.txt") == b"typed with no room"  # what a download gives meanwhile
    full(page, False)
    expect(note(page)).to_contain_text("Saved", timeout=12_000)
    assert held(page, "notes.txt") == b"typed with no room"


def test_leaving_a_page_that_could_not_be_saved_loses_nothing(small_store):
    page = small_store
    lab(page, ("notes.txt", b"start"))
    add_cell(page, "javascript", "1")
    expect(note(page)).to_contain_text("Saved")
    full(page, True)
    set_code(page, cells(page).last, "typed in the notebook")
    expect(note(page)).to_have_text("Not saved")
    open_file(page, "notes.txt")
    set_code(page, words(page, "notes.txt"), "typed in the file")
    expect(note(page)).to_have_text("Not saved")
    # Another page, and back to each before there is room: as they were left.
    page.goto("#/about")
    expect(page.locator(".about-page")).to_be_visible()
    open_file(page, "notes.txt")
    expect(words(page, "notes.txt")).to_have_text("typed in the file")
    page.goto("#/about")
    item(page, "Lab").click()
    wait_for_notebook(page)
    expect(cells(page).last).to_have_text("typed in the notebook")
    full(page, False)
    expect(note(page)).to_contain_text("Saved", timeout=12_000)
    page.reload()
    expect(cells(page).last).to_have_text("typed in the notebook")
    open_file(page, "notes.txt")
    expect(words(page, "notes.txt")).to_have_text("typed in the file")


def test_what_is_typed_as_the_page_is_left_is_written_at_once(page):
    """The page can go before a write that is left to end by itself has ended:
    that lost what was typed about one time in thirty. So the write on leaving
    has to be told to end there and then (commit)."""
    new_notebook(page)
    add_cell(page, "javascript", "1")
    expect(note(page)).to_contain_text("Saved")
    page.evaluate("""() => {
      sessionStorage.removeItem('writes');
      const { transaction } = IDBDatabase.prototype;
      IDBDatabase.prototype.transaction = function (stores, mode, ...more) {
        const made = transaction.call(this, stores, mode, ...more);
        if (mode !== 'readwrite') return made;
        const say = (what) => sessionStorage.setItem('writes', (sessionStorage.getItem('writes') || '') + what);
        const { commit } = made;
        made.commit = () => { say('ended '); commit.call(made); };
        say('begun ');
        return made;
      };
    }""")
    set_code(page, cells(page).first, "typed just before")
    page.reload()
    expect(cells(page).first).to_have_text("typed just before")
    writes = page.evaluate("sessionStorage.getItem('writes')").split()
    assert writes and writes == ["begun", "ended"] * (len(writes) // 2)


def test_closing_the_window_asks_first_when_something_could_not_be_saved(small_store):
    page = small_store
    new_notebook(page)
    add_cell(page, "javascript", "1")
    expect(note(page)).to_contain_text("Saved")
    asked = []
    page.on("dialog", lambda d: (asked.append(d.type), d.accept()))
    page.reload()
    assert asked == []  # everything is saved
    full(page, True)
    set_code(page, cells(page).first, "2")
    expect(note(page)).to_have_text("Not saved")
    page.reload()
    assert asked == ["beforeunload"]


# ------------------------------------------------------------ typing, and going at once


def test_what_was_just_typed_is_kept_whatever_comes_next(page):
    lab(page, ("notes.txt", b"start"))
    add_cell(page, "javascript", "1")
    set_code(page, cells(page).last, "then a reload")
    page.reload()
    expect(cells(page).last).to_have_text("then a reload")
    set_code(page, cells(page).last, "then another page and back")
    page.goto("#/about")
    page.go_back()
    expect(cells(page).last).to_have_text("then another page and back")
    open_file(page, "notes.txt")
    set_code(page, words(page, "notes.txt"), "in a file, then a reload")
    page.reload()
    expect(words(page, "notes.txt")).to_have_text("in a file, then a reload")


# ------------------------------------------------------------ the same thing in two tabs


def test_a_notebook_in_two_tabs_shows_in_each_what_was_typed_in_the_other(page):
    new_notebook(page)
    add_cell(page, "javascript", "first")
    add_cell(page, "text", "A note")
    expect(note(page)).to_contain_text("Saved")
    other = second_tab(page)
    expect(cells(other).first).to_have_text("first")
    set_code(page, cells(page).first, "typed in the first tab")
    expect(cells(other).first).to_have_text("typed in the first tab")
    set_code(other, cells(other).first, "and then in the second")
    expect(cells(page).first).to_have_text("and then in the second")
    # A cell added, moved to the top and another deleted.
    add_cell(page, "javascript", "a new cell")
    page.locator("#cells .cell").last.locator(".cell-grip").press("ArrowUp")
    page.locator("#cells .cell").first.locator(".cell-more").click()
    page.get_by_role("menuitem", name="Delete").click()
    expect(other.locator("#cells .cell")).to_have_count(2)
    expect(cells(other).first).to_have_text("a new cell")
    # As one file, too.
    other.get_by_role("button", name="File", exact=True).click()
    set_code(page, cells(page).first, "seen in the file")
    expect(other.locator("#cells .cm-content").first).to_contain_text("seen in the file")
    # Nothing was in question, so there is one notebook.
    expect(page.get_by_role("treeitem")).to_have_count(1)
    assert page.errors == []


def test_a_notebook_changed_in_two_tabs_at_once_is_kept_twice(page):
    new_notebook(page)
    add_cell(page, "javascript", "start")
    page.get_by_label("Notebook name").fill("Lab")
    expect(note(page)).to_contain_text("Saved")
    other = second_tab(page)
    expect(cells(other).first).to_have_text("start")
    expect(item(other, "Lab")).to_be_visible()
    # Typed in both before either has saved.
    set_code(page, cells(page).first, "from the first")
    set_code(other, cells(other).first, "from the second")
    copy = item(page, "Lab (other copy)")
    expect(copy).to_be_visible()
    # The tab that saved second found the other's words, and says so.
    said = [tab.locator(".toast", has_text="Both are kept: Lab is yours").count() for tab in (page, other)]
    assert sum(said) == 1
    here = cells(page).first.inner_text()
    copy.click()
    expect(page.get_by_label("Notebook name")).to_have_value("Lab (other copy)")
    assert {here, cells(page).first.inner_text()} == {"from the first", "from the second"}


@needs_python
def test_python_keeps_what_it_knows_when_another_tab_changes_the_notebook(page):
    new_notebook(page)
    run(page, add_cell(page, "python", "kept = 6 * 7"))
    ask = add_cell(page, "python", "print(kept)")
    expect(note(page)).to_contain_text("Saved")
    other = second_tab(page)
    expect(cells(other)).to_have_count(2)
    set_code(other, cells(other).last, "print(kept + 1)")
    expect(cells(page).last).to_have_text("print(kept + 1)")
    run(page, ask)
    assert output(ask).strip() == "43"
