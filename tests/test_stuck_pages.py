"""A Web page whose script never ends is stopped, and the rest goes on."""

import pytest
from helpers import add_cell, new_notebook, press_in_page, set_code, shown
from mywork import add_files, item, named_notebook
from playwright.sync_api import expect

COUNTER = '<button onclick="this.textContent = Number(this.textContent) + 1">0</button>'
FOREVER = "while (true) {}"
STOPPED = "This page stopped answering, so dewcode stopped it."
ONE_OF_THEM = "dewcode can't tell which one it was"
LONG_ENOUGH = 20_000


def inside(cell):
    return cell.locator("iframe.web-frame:not(.coming)").content_frame


def run_web(cell):
    cell.locator(".run-button").click()


@pytest.fixture
def counter(page):
    """A notebook with a Web cell that counts presses."""
    new_notebook(page)
    cell = add_cell(page, "web", COUNTER)
    run_web(cell)
    expect(inside(cell).get_by_role("button")).to_have_text("0")
    return cell


def counts(cell):
    button = inside(cell).get_by_role("button")
    expect(button).to_have_text("0")
    press_in_page(button)
    expect(button).to_have_text("1")


@pytest.mark.parametrize("js", [FOREVER, f"window.onload = () => {{ {FOREVER} }};"])
def test_an_endless_loop_is_stopped_and_other_pages_go_on(page, counter, js):
    stuck = add_cell(page, "web", "<p>Mine</p>", js=js)
    run_web(stuck)
    expect(stuck.locator(".error")).to_contain_text(STOPPED, timeout=LONG_ENOUGH)
    expect(stuck.locator("iframe")).to_have_count(0)
    counts(counter)
    # Once it is put right, Run draws it.
    set_code(page, stuck.locator(".cm-content:visible").last, "document.querySelector('p').textContent = 'Mended';")
    run_web(stuck)
    expect(inside(stuck).locator("p")).to_have_text("Mended")
    expect(stuck.locator(".error")).to_have_count(0)


def test_a_loop_begun_by_a_press_is_stopped(page, counter):
    stuck = add_cell(page, "web", f'<button onclick="setTimeout(() => {{ {FOREVER} }}, 50)">Go</button>')
    run_web(stuck)
    press_in_page(inside(stuck).get_by_role("button"))
    expect(stuck.locator(".error")).to_contain_text(STOPPED, timeout=LONG_ENOUGH)
    counts(counter)


def test_when_no_one_can_tell_which_page_it_is_every_page_says_so(page, counter):
    stuck = add_cell(page, "web", "<p>Mine</p>", js=f"setTimeout(() => {{ {FOREVER} }}, 1500);")
    run_web(stuck)
    for cell in (counter, stuck):
        expect(cell.locator(".error")).to_contain_text(ONE_OF_THEM, timeout=LONG_ENOUGH)
    run_web(counter)
    counts(counter)


def test_a_page_waiting_for_an_answer_is_left_alone(page, counter):
    asked = []
    page.on("dialog", lambda dialog: asked.append(dialog))
    asks = add_cell(page, "web", "<p>Mine</p>", js="document.querySelector('p').textContent = prompt('Name?');")
    run_web(asks)
    page.wait_for_timeout(8000)
    assert len(asked) == 1
    asked[0].accept("Aoife")
    expect(inside(asks).locator("p")).to_have_text("Aoife")
    counts(counter)


def test_a_loop_in_a_tab_of_its_own_is_stopped_there(page, counter):
    stuck = add_cell(page, "web", "<p>Mine</p>", js=FOREVER)
    expect(stuck.locator(".error")).to_contain_text(STOPPED, timeout=LONG_ENOUGH)   # under the cell, as it was typed
    stuck.get_by_role("button", name="More for this cell").click()
    with page.expect_popup() as opened:
        page.get_by_role("menuitem", name="Open the page in a new tab").click()
    expect(opened.value.locator("#said")).to_contain_text(STOPPED, timeout=LONG_ENOUGH)
    counts(counter)


def test_a_loop_in_an_html_file_is_stopped(page, tmp_path):
    named_notebook(page, "Start")
    (tmp_path / "loop.html").write_text(f"<p>Mine</p><script>{FOREVER}</script>")
    add_files(page, [str(tmp_path / "loop.html")])
    item(page, "loop.html").click()
    page.locator(".site-canvas").get_by_role("button", name="Run", exact=True).click()
    made = page.locator(".site-canvas")
    expect(made.locator(".error")).to_contain_text(STOPPED, timeout=LONG_ENOUGH)
    set_code(page, shown(page).locator(".cm-content"), "<p>Mended</p>")
    expect(made.locator("iframe").content_frame.locator("p")).to_have_text("Mended")
