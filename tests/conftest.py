"""Browser tests: a local server for the site, and a Chromium page on it.

The server sends the two headers that make a page cross-origin isolated, as
the service worker does on GitHub Pages, so input() and Stop work as they do
for students. It serves Pyodide from a local copy rather than the CDN, so the
tests don't depend on the network: set DEWCODE_PYODIDE_DIR to a folder holding
Pyodide's core files and the preloaded packages (tools/fetch_pyodide.py makes
one). Without it, the tests that run Python are skipped.
"""

from __future__ import annotations

import functools
import os
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
PYODIDE_DIR = os.environ.get("DEWCODE_PYODIDE_DIR", "")


class Handler(SimpleHTTPRequestHandler):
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
        return super().translate_path(path)

    def do_GET(self):
        if self.path.split("?")[0] == "/app/config.js" and PYODIDE_DIR:
            text = (ROOT / "app" / "config.js").read_text()
            text = re.sub(r'export const PYODIDE_URL = .*', 'export const PYODIDE_URL = new URL("/pyodide/", location.href).href;', text)
            body = text.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()


Handler.extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript",
                          ".wasm": "application/wasm", ".ipynb": "application/json", ".py": "text/plain",
                          ".webmanifest": "application/manifest+json"}


@pytest.fixture(scope="session")
def site_url():
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{server.server_address[1]}/"
    server.shutdown()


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
        launch = {"args": ["--no-sandbox"]}
        if chromium_path():
            launch["executable_path"] = chromium_path()
        b = p.chromium.launch(**launch)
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


@pytest.fixture
def page(browser, site_url):
    context = browser.new_context(base_url=site_url, accept_downloads=True)
    context.grant_permissions(["clipboard-read", "clipboard-write"])
    # The one-time offer to install, after a first save, would sit over the
    # column's foot in every test; the test of it clears this.
    context.add_init_script("try { localStorage.setItem('dewcode:install-asked', 'tests'); } catch (e) {}")
    pg = context.new_page()
    refuse_async_waits(pg)
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.errors = errors
    yield pg
    context.close()


needs_python = pytest.mark.skipif(not PYODIDE_DIR, reason="set DEWCODE_PYODIDE_DIR to a local Pyodide to run Python")
