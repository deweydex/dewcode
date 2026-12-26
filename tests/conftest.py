"""Browser tests: a local server for the site, and a Chromium page on it.

The server sends the two headers that make a page cross-origin isolated, as
the service worker does on GitHub Pages, so input() and Stop work as they do
for students. It serves Pyodide from a local copy rather than the CDN, so the
tests don't depend on the network: the one tools/fetch_pyodide.py makes in
pyodide-local/, or the folder DEWCODE_PYODIDE_DIR names. Without either, the
tests that run Python are skipped.

A test that fails leaves what its pages showed in test-results/, which CI
keeps with the run: a picture of each page, and beside it the page's address,
what a screen reader finds on it, and what the browser logged.
"""

from __future__ import annotations

import contextlib
import functools
import json
import os
import re
import shutil
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent

# So that a failed assert in a shared step shows its values, as one in a test does.
pytest.register_assert_rewrite("helpers", "mywork", "realfolder")
FETCHED = ROOT / "pyodide-local"   # where tools/fetch_pyodide.py puts it
PYODIDE_DIR = os.environ.get("DEWCODE_PYODIDE_DIR") or (str(FETCHED) if (FETCHED / "pyodide.js").exists() else "")
RESULTS = ROOT / "test-results"
sys.path.insert(0, str(ROOT / "tools"))
from gather_site import PUBLISHED, files_kept, fingerprint  # noqa: E402

KEPT = files_kept()
NO_PYTHON = "no-python"   # a cookie: this page asks for Python and it never comes


class Handler(SimpleHTTPRequestHandler):
    """The site as it is published, and Pyodide from this computer. A file that
    tools/gather_site.py leaves out is missing here too."""

    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass

    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/pyodide/") and PYODIDE_DIR:
            return str(Path(PYODIDE_DIR) / clean[len("/pyodide/"):])
        if clean.strip("/") and clean.split("/")[1] not in PUBLISHED:
            return str(ROOT / "not published")  # no such file, so a 404
        return super().translate_path(path)

    @classmethod
    def altered(cls):
        """Files that are served otherwise than they are in the repository."""
        if not PYODIDE_DIR:
            return {}
        config = (ROOT / "app" / "config.js").read_text()
        return {"app/config.js": re.sub(r"export const PYODIDE_URL = .*", 'export const PYODIDE_URL = new URL("/pyodide/", location.href).href;', config).encode()}

    def do_GET(self):
        path = self.path.split("?")[0].lstrip("/")
        altered = self.altered()
        if path == "offline-files.json":
            body = json.dumps(KEPT | {name: fingerprint(body) for name, body in altered.items()}).encode()
        elif path in altered:
            body = altered[path]
        elif path == "pyodide/pyodide.js" and NO_PYTHON in self.headers.get("Cookie", ""):
            body = b"self.loadPyodide = () => new Promise(() => {});"
        else:
            super().do_GET()
            return
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class PagesHandler(Handler):
    """The same without the isolation headers, which GitHub Pages can't send."""

    def end_headers(self):
        SimpleHTTPRequestHandler.end_headers(self)


Handler.extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript",
                          ".wasm": "application/wasm", ".ipynb": "application/json", ".py": "text/plain",
                          ".webmanifest": "application/manifest+json"}


# On a test that runs Python in the page. Without it, Python never starts there.
needs_python = pytest.mark.skipif(not PYODIDE_DIR, reason="run tools/fetch_pyodide.py first, for the Python these need")


@contextlib.contextmanager
def serving(handler):
    """The site, from a server of its own, until the block ends or switch_off()."""
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(handler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    server.url = f"http://127.0.0.1:{server.server_address[1]}/"

    def switch_off():
        if server.fileno() != -1:
            server.shutdown()
            server.server_close()

    server.switch_off = switch_off
    try:
        yield server
    finally:
        switch_off()


@pytest.fixture(scope="session")
def site_url():
    with serving(Handler) as server:
        yield server.url


def chromium_path() -> str | None:
    """A Chromium already on this machine, so the tests need no browser download."""
    root = Path("/opt/pw-browsers")
    for chrome in sorted(root.glob("chromium-*/chrome-linux*/chrome")) if root.exists() else []:
        return str(chrome)
    return None


@pytest.fixture(scope="session")
def browser():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        # The whole browser, as students have it. Playwright's own choice is a
        # smaller one that keeps every frame in the page's process, where an
        # endless script in a cell freezes dewcode with it.
        which = {"executable_path": chromium_path()} if chromium_path() else {"channel": "chromium"}
        b = p.chromium.launch(args=["--no-sandbox"], **which)
        yield b
        b.close()


def refuse_async_waits(pg):
    """wait_for_function takes an async function's promise as true and never
    waits, so a test using one checks nothing. helpers.until waits for it."""
    wait = pg.wait_for_function

    def sync_only(expression, **how):
        assert not re.match(r"\s*\(?\s*async\b", expression), "wait_for_function can't wait for an async function: use helpers.until"
        return wait(expression, **how)
    pg.wait_for_function = sync_only


def in_a_cell(request):
    from playwright.sync_api import Error
    try:
        return request.frame.parent_frame is not None
    except Error:   # a worker's has no frame
        return False


@pytest.fixture
def page(browser, site_url, request):
    context = browser.new_context(base_url=site_url, accept_downloads=True)
    context.grant_permissions(["clipboard-read", "clipboard-write"])
    # The one-time offer to install, after a first save, would sit over the
    # column's foot in every test; the test of it clears this.
    context.add_init_script("try { localStorage.setItem('dewcode:install-asked', 'tests'); } catch (e) {}")
    # The service worker copies the whole site and 35 MB of Python, for use
    # offline: seconds of work in every test, that only test_offline.py checks.
    # Some browsers have none in a private window, and here there is none either.
    context.add_init_script("delete Navigator.prototype.serviceWorker")
    # A notebook starts Python as it opens, which takes seconds of the computer's
    # whole attention. For a test that doesn't say it needs Python, it is asked
    # for and never comes (Handler), as in the first moments of any visit.
    if needs_python.mark not in request.node.iter_markers():
        context.add_cookies([{"name": NO_PYTHON, "value": "1", "url": site_url}])
    pg = context.new_page()
    refuse_async_waits(pg)
    # Nothing may go wrong on the page unseen. A test that makes something go
    # wrong says so with helpers.went_wrong_as_meant.
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.errors = errors
    pg.logged = []
    pg.on("console", lambda m: pg.logged.append(f"{m.type}: {m.text}"))
    # Whatever a test does, dewcode asks its own address for files, and sends
    # nothing anywhere: My work stays in the browser. What a student's own page
    # asks for, in its frame, is up to them.
    sent = []
    ours = (site_url, "data:", "blob:", "file:") + (() if PYODIDE_DIR else ("https://cdn.jsdelivr.net/pyodide/",))

    def note(request):
        mine = request.method == "GET" and "?" not in request.url and request.url.startswith(ours)
        if not mine and not in_a_cell(request):
            sent.append(f"{request.method} {request.url[:200]}")
    context.on("request", note)
    pg.sent = sent
    yield pg
    context.close()
    assert sent == []
    assert errors == [], "something went wrong on the page"


# ---------------------------------------------------------------- a part of the tests

def pytest_addoption(parser):
    parser.addoption("--part", metavar="N/OF", help="run one part of the tests, such as 1/3, so that several machines can share them")


def pytest_collection_modifyitems(config, items):
    """Every OFth test, beginning with the Nth: each file is spread over the
    parts, so none has all the slow ones."""
    if part := config.getoption("--part"):
        n, of = map(int, part.split("/"))
        if not 1 <= n <= of:
            raise pytest.UsageError(f"--part {part}: there is no such part")
        items[:] = items[n - 1::of]


# ---------------------------------------------------------------- when a test fails

def pytest_sessionstart(session):
    if not hasattr(session.config, "workerinput"):  # once, not in each of xdist's workers
        shutil.rmtree(RESULTS, ignore_errors=True)


@pytest.hookimpl(wrapper=True)
def pytest_runtest_makereport(item, call):
    report = yield
    # The test has failed and its fixtures are not yet undone: whatever pages
    # it opened, in whatever windows, are still as it left them.
    if report.when == "call" and report.failed and "browser" in item.funcargs:
        keep_what_it_showed(item.name, item.funcargs["browser"])
    return report


def keep_what_it_showed(test: str, browser):
    folder = RESULTS / re.sub(r"[^\w-]+", "-", test)[:100].strip("-")
    pages = [p for context in browser.contexts for p in context.pages]
    for n, pg in enumerate(pages, 1):
        folder.mkdir(parents=True, exist_ok=True)
        said = [pg.url]
        # A page too busy to answer still leaves its address and its log.
        try:
            pg.screenshot(path=folder / f"{n}.png", timeout=10_000)
            said.append(pg.locator("body").aria_snapshot(timeout=10_000))
        except Exception as e:
            said.append(f"No picture: {e}")
        said += ["Errors on the page:", *getattr(pg, "errors", []), "Logged by the browser:", *getattr(pg, "logged", [])]
        (folder / f"{n}.txt").write_text("\n\n".join(said), encoding="utf-8")
