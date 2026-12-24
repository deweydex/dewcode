"""The installable app: dewcode's service worker isolates the page as GitHub
Pages needs, keeps dewcode and Python for use without the internet, and the
page offers to install it where the browser can.

The offline tests use a server of their own that, like GitHub Pages, sends no
isolation headers, and then switch it off: nothing is left to answer but what
the service worker kept."""

from __future__ import annotations

import functools
import json
import struct
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import ClassVar

import conftest
import pytest
from conftest import needs_python
from helpers import PYTHON_START, add_cell, new_notebook, run
from playwright.sync_api import expect

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import offline_files  # noqa: E402


class PagesHandler(conftest.Handler):
    """The test site's handler, less the isolation headers GitHub Pages can't send."""

    def end_headers(self):
        SimpleHTTPRequestHandler.end_headers(self)


@pytest.fixture
def pages(browser):
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(PagesHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    context = browser.new_context(base_url=url)
    page = context.new_page()

    def switch_off():
        server.shutdown()
        server.server_close()

    page.switch_off = switch_off
    yield page
    context.close()
    if server.socket.fileno() != -1:
        switch_off()


class KeepingPagesHandler(PagesHandler):
    """GitHub Pages as it is: a browser may keep each file ten minutes. A path
    in `changed` answers with those bytes instead of the file, to stand for a
    new release."""

    changed: ClassVar[dict[str, bytes]] = {}

    def end_headers(self):
        self.send_header("Cache-Control", "max-age=600")
        SimpleHTTPRequestHandler.end_headers(self)

    def do_GET(self):
        body = self.changed.get(self.path.split("?", 1)[0])
        if body is None:
            return super().do_GET()
        self.send_response(200)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


@pytest.fixture
def keeping_pages(browser):
    KeepingPagesHandler.changed = {}
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(KeepingPagesHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    context = browser.new_context(base_url=f"http://127.0.0.1:{server.server_address[1]}/")
    yield context.new_page()
    context.close()
    server.shutdown()
    server.server_close()


def offline_state(page):
    return page.evaluate("JSON.parse(localStorage.getItem('dewcode:offline') || 'null')")


def test_the_offline_list_is_up_to_date():
    kept = (ROOT / "offline-files.json").read_text(encoding="utf-8")
    assert kept == offline_files.text(), "run: python tools/offline_files.py"
    files = json.loads(kept)
    for needed in ("index.html", "manifest.webmanifest", "app/main.js", "engine/worker.js",
                   "python/dewcode_runtime.py", "notebooks/tour.ipynb", "reference/python.md", "vendor/editor.js"):
        assert needed in files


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


def test_a_new_release_is_served_at_once_though_the_browser_may_keep_files(keeping_pages):
    page = keeping_pages
    KeepingPagesHandler.changed["/README.md"] = b"the release before"
    page.goto("#/reference")
    page.wait_for_function("window.crossOriginIsolated === true", timeout=30000)
    read = "fetch('README.md').then((r) => r.text())"
    assert page.evaluate(read) == "the release before"
    # A release lands within the ten minutes: the next load has it, not the
    # browser's kept copy, and not a mix of the two.
    KeepingPagesHandler.changed["/README.md"] = b"the new release"
    page.reload()
    page.wait_for_function("window.crossOriginIsolated === true", timeout=30000)
    assert page.evaluate(read) == "the new release"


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
