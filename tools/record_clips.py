"""Record the four short films on Teach with dewcode (#/teach), from the real
app, so they can be made again whenever its look or its words change:

    DEWCODE_PYODIDE_DIR=/path/to/pyodide python tools/record_clips.py
    ... python tools/record_clips.py share errors    some of them
    ... python tools/record_clips.py --sheet out/    also a PNG of each clip's
                                                     frames, to look over at once

It needs what the browser tests need (Playwright, its Chromium, a local
Pyodide; without one Python comes from the network) and ffmpeg. Each clip
becomes two files in clips/: name.webm, and name.webp, the still that shows
until it plays. The page, a template in index.html, names them. Look at the
sheets before you commit.

How it works. A clip is a stop-motion film: the script moves the pointer or
presses a key, photographs the page, and says how long the picture stays. So
waiting for Python to start isn't in the film, a slow computer makes the same
film as a fast one, and two recordings differ only where a reader wouldn't
look, such as the time beside Run. The pointer and the keys pressed are drawn
on the page, above everything, because a headless browser has no pointer of
its own to photograph.

Adding a clip: write a function below under @clip("its-name"). Set the scene
first (that part isn't filmed), then `take = film(page, ...)`, then act through
take: click, type, press, drag, look. take.still() keeps the picture just taken
as the still, so choose the one that explains the most. Keep to 4 to 8 seconds;
the script says how long each came out. Find controls by the name a screen
reader hears, as the tests do, so that a clip breaks only when what it shows
has gone.
"""

from __future__ import annotations

import argparse
import functools
import json
import subprocess
import sys
import tempfile
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tests"))

from conftest import Handler, chromium_path  # noqa: E402  (the tests' own server and browser)
from helpers import wait_for_notebook  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

OUT = ROOT / "clips"
WINDOW = (1280, 800)      # the browser window, wide enough for the column and the panel
FRAME = (880, 552)        # what a clip shows of it, in CSS pixels: a whole cell, or a whole window of dewcode's
SHARP = 1.25              # pixels in the film per CSS pixel, so text stays clear on a sharp screen
RATE = 20                 # frames a second, while something moves
# Narrower cells (a setting any reader has) fit a whole cell in the frame.
SETTINGS = {"columns": 60}

CLIPS = {}


def clip(name):
    def keep(fn):
        CLIPS[name] = fn
        return fn
    return keep


# ---------------------------------------------------------------- the camera

# The pointer and the keys pressed, in a popover of their own: shown again
# before each picture, it is above any menu or window the page has opened.
OVERLAY = """
(() => {
  const box = document.createElement('div');
  box.popover = 'manual';
  box.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:none;pointer-events:none;overflow:hidden';
  box.innerHTML = `<div style="position:absolute;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:rgba(201,109,44,.4);display:none"></div>
    <svg viewBox="0 0 24 24" style="position:absolute;width:27px;height:27px;margin:-2px 0 0 -4px"><path d="M4 2v17.500l4.600-4.400 3 7 3-1.300-3-6.800H18z" fill="#1b2440" stroke="#fff" stroke-width="1.600" stroke-linejoin="round"/></svg>
    <div style="position:absolute;display:none;gap:7px;align-items:center;font:700 17px/1 'Atkinson Mono',monospace;color:#fff"></div>`;
  const [ring, arrow, keys] = box.children;
  window.__camera = ({ x, y, down, press, corner }) => {
    if (!box.isConnected) document.body.append(box);
    if (box.matches(':popover-open')) box.hidePopover();
    box.showPopover();
    for (const e of [ring, arrow]) { e.style.left = x + 'px'; e.style.top = y + 'px'; }
    ring.style.display = down ? 'block' : 'none';
    keys.style.display = press ? 'flex' : 'none';
    if (!press) return;
    keys.style.right = `calc(100vw - ${corner[0] - 16}px)`;
    keys.style.bottom = `calc(100vh - ${corner[1] - 16}px)`;
    keys.replaceChildren(...press.map((k) => {
      const cap = document.createElement('span');
      cap.textContent = k;
      cap.style.cssText = 'background:#1b2440;border:1.5px solid #fff;border-radius:7px;padding:9px 12px;box-shadow:0 3px 0 #0b1226';
      return cap;
    }));
  };
})()
"""


class Take:
    """One clip being filmed: where the frame and the pointer are, and the
    pictures so far with how long each stays."""

    def __init__(self, page, x, y):
        self.page = page
        self.folder = page.folder
        self.pictures = []          # [file, seconds]
        self.x, self.y = x, y       # the frame's top left, in the window
        self.pointer = (x + FRAME[0] - 60, y + FRAME[1] - 50)
        self.down = False
        self.pressed = None
        self.keep = 0
        page.evaluate(OVERLAY)
        page.mouse.move(*self.pointer)

    @property
    def seconds(self):
        return sum(s for _, s in self.pictures)

    def look(self, seconds=1 / RATE):
        """Photograph the page as it is, to be shown for this long."""
        self.page.evaluate("s => __camera(s)", {"x": self.pointer[0], "y": self.pointer[1], "down": self.down, "press": self.pressed,
                                                "corner": [self.x + FRAME[0], self.y + FRAME[1]]})
        file = self.folder / f"{len(self.pictures):04}.png"
        self.page.screenshot(path=str(file), clip={"x": self.x, "y": self.y, "width": FRAME[0], "height": FRAME[1]}, caret="initial")
        self.pictures.append([file, seconds])

    def still(self):
        """The picture just taken is the one shown until the clip plays."""
        self.keep = len(self.pictures) - 1

    # What the hand does

    def at(self, target, dx=None, dy=None):
        if isinstance(target, tuple):
            return target
        box = target.bounding_box()
        return (box["x"] + (box["width"] / 2 if dx is None else dx), box["y"] + (box["height"] / 2 if dy is None else dy))

    def move(self, target, seconds=0.5, dx=None, dy=None):
        """Bring the pointer to a control, or a place, as a hand would:
        quickly, then slowing."""
        start, end = self.pointer, self.at(target, dx, dy)
        steps = max(1, round(seconds * RATE))
        for i in range(1, steps + 1):
            ease = 1 - (1 - i / steps) ** 3
            self.pointer = (start[0] + (end[0] - start[0]) * ease, start[1] + (end[1] - start[1]) * ease)
            self.page.mouse.move(*self.pointer)
            self.look()

    def press_down(self):
        self.page.mouse.down()
        self.down = True
        self.look(0.12)

    def let_go(self):
        self.page.mouse.up()
        self.down = False

    def click(self, target, then=0.4, wait=None, **kw):
        """Go to it, press it, and see what that did. wait(): until the page
        is ready to be photographed; that time isn't filmed."""
        self.move(target, **kw)
        self.press_down()
        self.let_go()
        self.settle(wait)
        self.look(then)

    def type(self, text, rate=14, then=0.3):
        """Type as a person does, a letter at a time."""
        for ch in text:
            if ch == "\n":
                self.page.keyboard.press("Enter")
            else:
                self.page.keyboard.type(ch)
            self.look(1 / rate)
        self.pictures[-1][1] += then

    def press(self, keys, then=0.4, wait=None):
        """Press a key, or keys held together, and show them as keycaps."""
        self.pressed = keys.replace("ControlOrMeta", "Ctrl").replace("Arrow", "").split("+")
        self.look(0.35)
        self.page.keyboard.press(keys)
        self.settle(wait)
        self.look(0.35)
        self.pressed = None
        self.look(then)

    def pan(self, x=None, y=None, seconds=0.6):
        """Move the frame over the page, at the same size."""
        start, end = (self.x, self.y), (self.x if x is None else x, self.y if y is None else y)
        steps = round(seconds * RATE)
        for i in range(1, steps + 1):
            t = i / steps
            ease = t * t * (3 - 2 * t)
            self.x = round(start[0] + (end[0] - start[0]) * ease)
            self.y = round(start[1] + (end[1] - start[1]) * ease)
            self.look()

    def settle(self, wait=None):
        if wait:
            wait()
        self.page.wait_for_timeout(80)
        saving = self.page.locator(".saved-note", has_text="Saving")
        if saving.count():
            saving.wait_for(state="detached", timeout=10_000)


def film(page, x, y):
    """Start filming with the frame's top left here, once the page is still."""
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(250)
    return Take(page, round(max(0, x)), round(max(0, y)))


# ---------------------------------------------------------------- setting the scene

# A student's work, written straight into the store. What it holds is made up.
SEED = """async (tree) => {
  const w = await import('/app/work.js'); const c = await import('/app/cells.js');
  await w.ready();
  const made = {};
  for (const t of tree) {
    const parent = t.in ? made[t.in] : null;
    const at = [t.in, t.name].filter(Boolean).join('/');
    if (t.cells) {
      const nb = c.blankNotebook(t.name, t.cells.map(([kind, source, extra]) => c.newCell(kind, source, extra || {})), parent);
      await w.saveNotebook(nb); await w.markOpened(nb.id); made[at] = nb.id;
    } else if (t.text !== undefined) made[at] = (await w.run(() => w.tree.planNewFile(parent, t.name, new TextEncoder().encode(t.text)))).item.id;
    else made[at] = (await w.run(() => w.tree.planNewFolder(parent, t.name))).item.id;
  }
  return made;
}"""


FILMS = "title,year,rating\nSong of the Sea,2014,8.0\nWolfwalkers,2020,8.0\nThe Breadwinner,2017,7.7\nThe Secret of Kells,2009,7.6\n"


def folder(name, inside=None):
    return {"name": name, "in": inside}


def file(name, text, inside=None):
    return {"name": name, "text": text, "in": inside}


def notebook(name, *cells, inside=None):
    return {"name": name, "cells": [list(c) for c in cells], "in": inside}


def open_work(page, *tree, python=True):
    """Put these in My work, in order (a folder before what it holds), and
    open the last, a notebook."""
    page.goto("#/tour")
    page.wait_for_selector(".cell:visible")
    made = page.evaluate(SEED, list(tree))
    last = tree[-1]
    page.goto(f"#/n/{made['/'.join(p for p in (last['in'], last['name']) if p)]}")
    wait_for_notebook(page)
    page.wait_for_selector(".cell:visible")
    if python:
        page.wait_for_selector(".bar .status-dot[data-state=ready]", timeout=180_000)


def fold_column(page):
    if page.locator("#column").is_visible():
        page.locator(".column-toggle").click()


def cell(page, n):
    return page.locator(".cell:visible").nth(n)


def caret_at_end(page, c):
    c.locator(".cm-content").first.click()
    page.keyboard.press("ControlOrMeta+End")


def ran(page, c):
    """Until this cell has run and its output is drawn."""
    before = c.locator(".cell-count").inner_text()

    def wait():
        page.wait_for_function("([el, b]) => { const t = el.querySelector('.cell-count').textContent; return t && t !== b; }", arg=[c.element_handle(), before], timeout=120_000)
        page.wait_for_timeout(150)
    return wait


def word(c, text):
    """Where a word stands in a cell's code, to point at it."""
    return tuple(c.evaluate("""(root, text) => {
      const box = [...root.querySelectorAll('.cm-content')].find((e) => e.offsetParent && e.textContent.includes(text));
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const at = walk.currentNode.data.indexOf(text);
        if (at < 0) continue;
        const r = document.createRange(); r.setStart(walk.currentNode, at); r.setEnd(walk.currentNode, at + text.length);
        const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2];
      }
    }""", text))


def corner(target, left=56, top=16):
    """A frame's top left, so that this cell or control sits inside it."""
    box = target.bounding_box()
    return box["x"] - left, box["y"] - top


# ---------------------------------------------------------------- the clips

@clip("errors")
def put_an_error_right(page):
    open_work(page, notebook("Area", ["python", "length = 12\nwidth = 4\nprint(lenght * width)"]))
    fold_column(page)
    c = cell(page, 0)
    caret_at_end(page, c)
    take = film(page, *corner(c, left=20, top=40))
    take.look(0.6)
    take.click(c.locator(".run-button"), wait=ran(page, c), then=2)
    take.still()
    take.move(word(c, "lenght"))
    page.mouse.dblclick(*take.pointer)
    take.look(0.3)
    take.type("length", rate=11)
    take.press("Shift+Enter", wait=ran(page, c), then=1.4)
    return take


@clip("handout")
def open_a_handout(page):
    import zipfile
    zipped = page.folder / "Week 3.zip"
    with zipfile.ZipFile(zipped, "w") as z:
        z.writestr("Week 3/Lab.ipynb", json.dumps({"nbformat": 4, "nbformat_minor": 5, "metadata": {}, "cells": [{"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [], "source": ["import pandas as pd\n", 'pd.read_csv("data/films.csv")']}]}))
        z.writestr("Week 3/data/films.csv", FILMS)
    open_work(page, folder("Week 2"), notebook("Lab", ["text", "# Lab 2: loops"], ["python", "for n in range(3):\n    print(n)"], inside="Week 2"), python=False)
    take = film(page, 0, 50)
    take.look(0.5)
    take.click(page.get_by_role("button", name="New notebook, folder or files"), then=0.4)
    take.move(page.get_by_role("menuitem", name="Add files…"), 0.4)
    take.press_down()
    with page.expect_file_chooser() as chooser:
        take.let_go()
    chooser.value.set_files(str(zipped))
    row = page.get_by_role("treeitem", name="Week 3", exact=True)
    take.settle(lambda: row.wait_for())
    take.look(0.8)
    lab = row.get_by_role("treeitem", name="Lab", exact=True)
    if not lab.count():
        take.click(row.locator(".tree-name").first, then=0.3)
    take.click(lab.locator(".tree-name").first, wait=lambda: page.wait_for_timeout(500), then=2)
    take.still()
    return take


@clip("computer")
def keep_in_a_folder(page):
    # The browser's own window, for choosing a folder, can't be filmed: a
    # folder in the browser's private file system stands in for the student's.
    page.add_init_script("window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('dewcode', { create: true });")
    open_work(page, folder("Week 1"), notebook("Lab", ["text", "# Lab 1"], inside="Week 1"), folder("Week 2"), file("marks.csv", "name,mark\nAoife,72\n", "Week 2"), notebook("Lab", ["text", "# Lab 2"], ["python", "print('marks')"], inside="Week 2"), python=False)
    window = page.locator("dialog.keep")
    take = film(page, 0, WINDOW[1] - FRAME[1])
    take.look(0.5)
    take.click(page.locator(".column-foot").get_by_role("button", name="Keep in a folder…"), wait=lambda: window.wait_for(), then=0)
    take.pictures.pop()
    box = window.bounding_box()
    take.pan(x=box["x"] + box["width"] / 2 - FRAME[0] / 2, y=max(0, box["y"] - 20), seconds=0.5)
    take.look(1.2)
    choose = window.get_by_role("button", name="Choose a folder")
    if choose.bounding_box()["y"] > take.y + FRAME[1] - 50:
        take.pan(y=min(WINDOW[1] - FRAME[1], choose.bounding_box()["y"] + 80 - FRAME[1]), seconds=0.4)
    take.click(choose, wait=lambda: window.get_by_role("button", name="Done").wait_for(), then=0)
    take.pictures.pop()
    box = window.bounding_box()
    take.pan(y=max(0, box["y"] - 20), seconds=0.2)
    take.look(2)
    take.still()
    return take


@clip("share")
def hand_it_in(page):
    open_work(page, folder("Week 3"), file("films.csv", FILMS, "Week 3"), file("helpers.py", "def stars(rating):\n    return '*' * round(rating)\n", "Week 3"),
              notebook("Lab", ["text", "# Films"], ["python", 'import pandas as pd\nimport helpers\npd.read_csv("films.csv")'], inside="Week 3"), python=False)
    page.evaluate("const s = JSON.parse(localStorage.getItem('dewcode:settings')); s.yourName = 'Sam Okafor'; localStorage.setItem('dewcode:settings', JSON.stringify(s))")
    dialog = page.get_by_role("dialog", name="Download or share")
    take = film(page, 0, 50)
    take.look(0.4)
    take.click(page.get_by_role("tree").get_by_role("button", name="Download or share"), wait=lambda: dialog.wait_for(), then=0)
    take.pictures.pop()
    box = dialog.bounding_box()
    take.pan(x=box["x"] + box["width"] / 2 - FRAME[0] / 2, y=max(0, box["y"] - 10), seconds=0.4)
    take.look(2.2)
    take.still()
    button = dialog.get_by_role("button", name="Download", exact=True)
    take.pan(y=min(WINDOW[1] - FRAME[1], max(take.y, button.bounding_box()["y"] + 70 - FRAME[1])), seconds=0.4)
    take.move(button, 0.4)
    with page.expect_download():
        take.press_down()
        take.let_go()
        take.settle()
        take.look(1.4)
    return take


# ---------------------------------------------------------------- film to files

def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *map(str, args)], check=True)


def develop(name, take, sheet=None):
    """The pictures, each for as long as it stays, as a video and a still."""
    reel = take.folder / "reel.txt"
    lines = [f"file '{f.name}'\nduration {s:.3f}" for f, s in take.pictures]
    lines.append(f"file '{take.pictures[-1][0].name}'")   # the last one again, or its time is lost
    reel.write_text("\n".join(lines))
    source = ["-f", "concat", "-i", reel, "-vf", f"fps={RATE},format=yuv420p", "-an"]
    ffmpeg(*source, "-c:v", "libvpx-vp9", "-crf", 36, "-b:v", 0, "-g", 600, "-row-mt", 1, "-deadline", "good", "-cpu-used", 1, OUT / f"{name}.webm")
    ffmpeg("-i", take.pictures[take.keep][0], "-c:v", "libwebp", "-quality", 80, OUT / f"{name}.webp")
    if sheet:
        ffmpeg("-i", OUT / f"{name}.webm", "-vf", "fps=2,scale=560:-1,tile=4x5:padding=6", "-frames:v", 1, sheet / f"{name}.png")


def main():
    args = argparse.ArgumentParser(description="Record the films on Teach with dewcode.")
    args.add_argument("names", nargs="*", help=f"which clips (all, if none are named): {', '.join(CLIPS)}")
    args.add_argument("--sheet", type=Path, help="a folder for a picture of each clip's frames")
    given = args.parse_args()
    unknown = [n for n in given.names if n not in CLIPS]
    if unknown:
        args.error(f"no clip called {', '.join(unknown)}")
    OUT.mkdir(exist_ok=True)
    if given.sheet:
        given.sheet.mkdir(parents=True, exist_ok=True)
    server = Server(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        launch = {"args": ["--no-sandbox"]}
        if chromium_path():
            launch["executable_path"] = chromium_path()
        browser = p.chromium.launch(**launch)
        failed = []
        for name in given.names or CLIPS:
            try:
                shoot(browser, f"http://127.0.0.1:{server.server_address[1]}/", name, given.sheet)
            except Exception as error:  # the others are still worth having: say which at the end
                failed.append(f"{name}: {str(error).splitlines()[0]}")
                print("FAILED", failed[-1], flush=True)
        browser.close()
    server.shutdown()
    print(f"clips/: {sum(f.stat().st_size for f in OUT.iterdir()) / 1024 / 1024:.2f} MB")
    if failed:
        sys.exit("Not recorded:\n  " + "\n  ".join(failed))


class Server(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        """A page closed while Python was still arriving: nothing is wrong."""


def shoot(browser, url, name, sheet):
    """One clip, in a browser of its own: no work in it, and
    nothing remembered but what keeps the band under the mark and the one-time
    offers out of the film."""
    context = browser.new_context(base_url=url, viewport={"width": WINDOW[0], "height": WINDOW[1]}, device_scale_factor=SHARP,
                                  color_scheme="light", reduced_motion="reduce", service_workers="block", accept_downloads=True)
    kept = {"dewcode:install-asked": "clips", "dewcode:intro": "folded", "dewcode:settings": json.dumps({**SETTINGS, "theme": "light"})}
    context.add_init_script(f"try {{ for (const [k, v] of Object.entries({json.dumps(kept)})) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }} catch {{ /* a cell's own frame keeps nothing */ }}")
    page = context.new_page()
    with tempfile.TemporaryDirectory() as pictures:
        page.folder = Path(pictures)
        take = CLIPS[name](page)
        develop(name, take, sheet)
    sizes = [round((OUT / f"{name}{end}").stat().st_size / 1024) for end in (".webm", ".webp")]
    print(f"{name}: {take.seconds:.1f} s, {len(take.pictures)} pictures; {sizes[0]} KB, and {sizes[1]} KB for the still", flush=True)
    context.close()


if __name__ == "__main__":
    main()
