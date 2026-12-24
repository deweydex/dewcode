"""The installable app: dewcode's service worker isolates the page as GitHub
Pages needs, keeps dewcode and Python for use without the internet, and the
page offers to install it where the browser can.

The offline tests use a server of their own that, like GitHub Pages, sends no
isolation headers, and then switch it off: nothing is left to answer but what
the service worker kept."""

from __future__ import annotations

import json
import struct
import time
from pathlib import Path
from typing import ClassVar

import pytest
from conftest import PagesHandler, needs_python, serving
from gather_site import fingerprint, gather
from helpers import PYTHON_START, add_cell, new_notebook, run
from playwright.sync_api import expect

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture
def pages(browser):
    with serving(PagesHandler) as server:
        context = browser.new_context(base_url=server.url)
        page = context.new_page()
        page.switch_off = server.switch_off
        yield page
        context.close()


class ReleasesHandler(PagesHandler):
    """GitHub Pages as it is, where a browser may keep each file ten minutes,
    and as a release changes some of what it serves."""

    release: ClassVar[dict[str, bytes]] = {}
    slow: ClassVar[dict[str, float]] = {}   # files that take this many seconds to come

    @classmethod
    def altered(cls):
        return super().altered() | cls.release

    def end_headers(self):
        self.send_header("Cache-Control", "max-age=600")
        super().end_headers()

    def do_GET(self):
        time.sleep(self.slow.get(self.path.split("?")[0].lstrip("/"), 0))
        super().do_GET()


@pytest.fixture
def releases(browser):
    """A page on a site that puts out new releases: page.release("two") makes
    one whose files need each other, so the page can't open with half of it."""
    config, main = "app/config.js", "app/main.js"
    ReleasesHandler.release = {}
    ReleasesHandler.slow = {}
    was = {name: ReleasesHandler.altered().get(name) or (ROOT / name).read_bytes() for name in (config, main)}

    def release(name, slow=()):
        ReleasesHandler.slow = dict(slow)
        ReleasesHandler.release = {
            config: was[config] + f'\nexport const {name} = "{name}";\n'.encode(),
            main: was[main] + f'\nimport {{ {name} }} from "./config.js";\ndocument.documentElement.dataset.release = {name};\n'.encode(),
        }

    with serving(ReleasesHandler) as server:
        context = browser.new_context(base_url=server.url)
        page = context.new_page()
        page.release = release
        page.switch_off = server.switch_off
        yield page
        context.close()


def offline_state(page):
    return page.evaluate("JSON.parse(localStorage.getItem('dewcode:offline') || 'null')")


def test_the_site_gathered_to_publish_has_every_file_it_lists(tmp_path):
    site = tmp_path / "_site"
    gather(site)
    kept = json.loads((site / "offline-files.json").read_text())
    assert {name: fingerprint((site / name).read_bytes()) for name in kept} == kept
    assert {"index.html", "app/main.js", "python/dewcode_runtime.py", "reference/python.md", "vendor/editor.js"} <= kept.keys()
    assert (site / "sw.js").exists() and not (site / "tests").exists()


def png_size(path):
    data = path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    return struct.unpack(">II", data[16:24])


def test_the_manifest_names_icons_that_exist():
    manifest = json.loads((ROOT / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert manifest["display"] == "standalone"
    assert manifest["start_url"] == "./" and manifest["scope"] == "./"
    purposes = set()
    for icon in manifest["icons"]:
        path = ROOT / icon["src"]
        assert path.exists(), icon["src"]
        if icon["type"] == "image/png":
            w, h = png_size(path)
            assert f"{w}x{h}" == icon["sizes"]
        purposes.add(icon["purpose"])
    assert {"any", "maskable"} <= purposes
    page = (ROOT / "index.html").read_text(encoding="utf-8")
    assert '<link rel="manifest" href="manifest.webmanifest">' in page
    assert png_size(ROOT / "style/icons/icon-180.png") == (180, 180)


def test_a_first_visit_isolates_the_page_and_keeps_dewcode_for_offline(pages):
    pages.goto("#/reference")  # a page with no notebook on it
    # Without the headers, the page reloads once under the service worker.
    pages.wait_for_function("window.crossOriginIsolated === true", timeout=30000)
    pages.wait_for_function("localStorage.getItem('dewcode:offline')", timeout=30000)
    assert offline_state(pages)["python"] is None  # a page without a notebook doesn't fetch Python

    pages.switch_off()
    pages.reload()
    expect(pages.locator(".ref-section").first).to_be_visible()
    assert pages.evaluate("crossOriginIsolated")
    pages.goto("#/tour")
    expect(pages.locator(".cell").first).to_be_visible()
    pages.goto("#/about")
    expect(pages.locator(".offline-state")).to_contain_text("Python will be saved too")


def opened(page):
    """The page has opened, and says which release it is."""
    expect(page.locator("main h1")).to_be_visible()
    return page.evaluate("document.documentElement.dataset.release")


def first_visit(page):
    """A first visit, until the browser has kept all of dewcode."""
    page.goto("#/about")
    page.wait_for_function("localStorage.getItem('dewcode:offline')", timeout=30000)


def test_a_new_release_shows_the_next_time_a_page_opens(releases):
    page = releases
    page.release("one")
    first_visit(page)
    assert opened(page) == "one"
    page.release("two")   # within the ten minutes the browser may keep the files of the first
    page.reload()
    assert opened(page) == "two"


def test_a_new_release_on_a_slow_connection_is_never_half_of_each(releases):
    page = releases
    page.release("one")
    first_visit(page)
    page.release("two", slow={"app/config.js": 7})
    page.reload()
    assert opened(page) == "one"    # it wouldn't wait so long, and shows the last one whole
    page.wait_for_timeout(4000)     # the new one has come by now
    page.reload()
    assert opened(page) == "two"


def test_a_release_cut_short_leaves_the_one_before_working_offline(releases):
    page = releases
    page.release("one")
    first_visit(page)
    page.release("two", slow={"app/config.js": 60})
    page.reload()
    assert opened(page) == "one"
    page.switch_off()
    page.reload()
    assert opened(page) == "one"


@needs_python
def test_python_runs_offline_once_a_notebook_has_opened(pages):
    pages.goto("")
    pages.wait_for_function("window.crossOriginIsolated === true", timeout=30000)
    new_notebook(pages)
    cell = run(pages, add_cell(pages, "python", "import pandas as pd\nint(pd.Series([1, 2]).sum())"))
    expect(cell.locator(".output")).to_have_text("3")
    pages.wait_for_function("(JSON.parse(localStorage.getItem('dewcode:offline')) || {}).python", timeout=PYTHON_START)

    pages.switch_off()
    pages.reload()
    cell = pages.locator(".cell").first
    cell.locator(".output").evaluate("el => el.replaceChildren()")
    cell.locator(".run-button").click()
    expect(cell.locator(".output")).to_have_text("3", timeout=PYTHON_START)
    pages.goto("#/about")
    expect(pages.locator(".offline-state")).to_contain_text("without the internet now")


def test_install_is_in_the_column_and_in_the_bar_while_the_browser_offers_it(page):
    page.goto("")
    row = page.locator(".library-foot").get_by_role("button", name="Install dewcode")
    bar = page.get_by_role("button", name="Install", exact=True)
    expect(bar).to_be_hidden()
    # With no offer from the browser, the row says how to install in this one.
    row.click()
    steps = page.get_by_role("dialog", name="Install dewcode")
    expect(steps.locator(".install-steps")).not_to_be_empty()
    page.keyboard.press("Escape")
    expect(steps).to_have_count(0)
    # Chrome and Edge announce the offer with beforeinstallprompt; stand in for it.
    page.evaluate("""() => {
      const offer = new Event("beforeinstallprompt", { cancelable: true });
      offer.prompt = () => { window.prompted = true; };
      offer.userChoice = Promise.resolve({ outcome: "accepted" });
      window.dispatchEvent(offer);
    }""")
    expect(bar).to_be_visible()
    bar.click()
    page.wait_for_function("window.prompted === true")
    expect(bar).to_be_hidden()  # an offer is good for one prompt

    page.goto("#/about")
    expect(page.locator("main .install-button")).to_be_hidden()
    expect(page.locator(".offline-slot")).to_contain_text("To install")


def test_a_notebook_left_takes_its_install_button_with_it(page):
    for _ in range(4):
        new_notebook(page)
    # Every one of them the browser still holds, on the page or not.
    browser = page.context.new_cdp_session(page)
    kind = browser.send("Runtime.evaluate", {"expression": "HTMLButtonElement.prototype"})["result"]["objectId"]
    held = browser.send("Runtime.queryObjects", {"prototypeObjectId": kind})["objects"]["objectId"]
    count = browser.send("Runtime.callFunctionOn", {"objectId": held, "returnByValue": True,
        "functionDeclaration": "function () { return this.filter((b) => b.classList.contains('install-bar')).length; }"})
    assert count["result"]["value"] == 1


def test_once_installed_dewcode_stops_offering_to_install(page):
    # The browser says it installed dewcode: the column's row goes at once,
    # and stays gone on the next visit in a tab.
    page.goto("")
    row = page.locator(".library-foot").get_by_role("button", name="Install dewcode")
    expect(row).to_be_visible()
    page.evaluate("window.dispatchEvent(new Event('appinstalled'))")
    expect(row).to_be_hidden()
    page.reload()
    expect(row).to_be_hidden()
    page.goto("#/about")
    expect(page.locator(".offline-slot")).to_contain_text("dewcode is installed on this computer")


def test_the_browsers_list_of_apps_says_whether_dewcode_is_installed(page):
    # Chrome and Edge keep a list: it can say dewcode is installed, and later
    # that it has been removed, which brings the row back.
    page.add_init_script("navigator.getInstalledRelatedApps = async () => JSON.parse(localStorage.getItem('test-apps') || '[]')")
    page.goto("")
    row = page.locator(".library-foot").get_by_role("button", name="Install dewcode")
    expect(row).to_be_visible()
    page.evaluate("localStorage.setItem('test-apps', JSON.stringify([{ platform: 'webapp' }]))")
    page.reload()
    expect(row).to_be_hidden()
    page.evaluate("localStorage.setItem('test-apps', '[]')")
    page.reload()
    expect(row).to_be_visible()
    # Where the list says nothing of it, an install the browser announced holds.
    page.evaluate("window.dispatchEvent(new Event('appinstalled'))")
    page.reload()
    expect(row).to_be_hidden()


def test_in_the_installed_app_the_work_is_on_this_computer(page):
    # The app's own window: nothing in it says "browser".
    page.add_init_script("Object.defineProperty(navigator, 'standalone', { value: true })")
    new_notebook(page)
    expect(page.locator(".saved-note")).to_have_text("Saved on this computer")
    expect(page.locator(".library-foot").get_by_role("button", name="Install dewcode")).to_be_hidden()
    page.goto("#/about")
    expect(page.locator(".offline-slot")).to_contain_text("installed app")
    assert "browser" not in page.locator("main h2#where + ul").inner_text()
    page.goto("#/tour")
    expect(page.locator(".cell").first).to_be_visible()
    expect(page.locator("#cells")).to_contain_text("removing dewcode from this computer may remove them")
    assert "browser" not in page.locator("#cells").inner_text().replace("browser's menu", "")


def test_a_first_save_offers_install_once(page):
    # Where the browser can keep work in a folder, that is offered instead
    # (test_real_folder.py).
    page.add_init_script("delete window.showDirectoryPicker;")
    new_notebook(page)
    page.evaluate("localStorage.removeItem('dewcode:install-asked')")
    add_cell(page, "text", "Some notes")
    notice = page.get_by_role("dialog", name="Your notebooks live in this browser")
    expect(notice).to_be_visible()
    notice.get_by_role("button", name="Not now").click()
    expect(notice).to_have_count(0)
    add_cell(page, "text", "More notes")
    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    expect(notice).to_have_count(0)
