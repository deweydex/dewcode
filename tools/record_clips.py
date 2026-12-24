"""Record the short clips on dewcode's features page (#/features), from the
real app, so they can be made again whenever its look or its words change:

    DEWCODE_PYODIDE_DIR=/path/to/pyodide python tools/record_clips.py
    ... python tools/record_clips.py plots find      some of them
    ... python tools/record_clips.py --sheet out/    also a PNG of each clip's
                                                     frames, to look over at once

It needs what the browser tests need (Playwright, its Chromium, a local
Pyodide; without one Python comes from the network) and ffmpeg. Each clip
becomes three files in clips/: name.webm, name.mp4 for a browser that can't
play the first, and name.webp, the still that shows until it plays. (A GIF of
one clip came to 182 KB, where the .webm is 38.) Nothing
else has to be updated: the page (app/features.js) names its clips by id, and
a test checks that the files are there and under budget. Look at the sheets
before you commit.

How it works. A clip is a stop-motion film: the script moves the pointer or
presses a key, photographs the page, and says how long the picture stays. So
waiting for Python to start isn't in the film, a slow computer makes the same
film as a fast one, and two recordings differ only where a reader wouldn't
look, such as 8 ms or 9 ms beside Run. The pointer and the keys pressed are
drawn on the page, above everything, because a headless browser has no pointer
of its own to photograph.

Adding a clip: write a function below under @clip("its-id"), with the id its
entry has in app/features.js. Set the scene first (that part isn't filmed),
then `take = film(page, ...)`, then act through take: click, type, press,
drag, look. take.still() keeps the picture just taken as the still, so choose
the one that explains the most. Keep to 4 to 8 seconds; the script says how
long each came out. Find controls by the name a screen reader hears, as the
tests do, so that a clip breaks only when what it shows has gone.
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
WINDOW = (1180, 760)      # the browser window, wide enough for the column and the panel
FRAME = (700, 440)        # what a clip shows of it, in CSS pixels: about the size the page shows it at
SHARP = 1.5               # pixels in the film per CSS pixel, so text stays clear on a sharp screen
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

    def move(self, target, seconds=0.5, dx=None, dy=None, each=None):
        """Bring the pointer to a control, or a place, as a hand would:
        quickly, then slowing. each() is called at every step."""
        start, end = self.pointer, self.at(target, dx, dy)
        steps = max(1, round(seconds * RATE))
        for i in range(1, steps + 1):
            ease = 1 - (1 - i / steps) ** 3
            self.pointer = (start[0] + (end[0] - start[0]) * ease, start[1] + (end[1] - start[1]) * ease)
            self.page.mouse.move(*self.pointer)
            if each:
                each()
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

    def press(self, keys, then=0.4, wait=None, times=1):
        """Press a key, or keys held together, and show them as keycaps."""
        self.pressed = keys.replace("ControlOrMeta", "Ctrl").replace("Arrow", "").split("+")
        self.look(0.35)
        for _ in range(times):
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
FILMS_SQL = """CREATE TABLE films (title TEXT, year INTEGER, rating REAL);
INSERT INTO films VALUES ('Song of the Sea', 2014, 8.0), ('Wolfwalkers', 2020, 8.0),
  ('The Breadwinner', 2017, 7.7), ('The Secret of Kells', 2009, 7.6);"""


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
    page.wait_for_selector(".cell")
    made = page.evaluate(SEED, list(tree))
    last = tree[-1]
    page.goto(f"#/n/{made['/'.join(p for p in (last['in'], last['name']) if p)]}")
    wait_for_notebook(page)
    page.wait_for_selector(".cell")
    if python:
        page.wait_for_selector(".python-chip .status-dot[data-state=ready]", timeout=180_000)


def fold_column(page):
    if page.locator("#column").is_visible():
        page.locator(".column-toggle").click()


def cell(page, n):
    return page.locator(".cell").nth(n)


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


def idle(page):
    """Until Python has nothing left to do, a control's change included."""
    page.wait_for_timeout(120)
    page.wait_for_selector(".python-chip .status-dot[data-state=ready]", timeout=60_000)
    page.wait_for_timeout(120)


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

# Write code and run it


@clip("run")
def run_a_cell(page):
    open_work(page, notebook("First steps", ["python", 'name = "Aoife"\n']))
    fold_column(page)
    caret_at_end(page, cell(page, 0))
    take = film(page, *corner(page.locator(".nb-name"), left=44, top=44))
    take.look(0.5)
    take.type('print("Hello,", name)')
    take.press("Shift+Enter", wait=ran(page, cell(page, 0)), then=2)
    take.still()
    return take


@clip("input")
def answer_a_question(page):
    open_work(page, notebook("Ages", ["python", 'name = input("What is your name? ")\nage = int(input("How old are you? "))\nprint(name, "will be", age + 10, "in ten years.")']))
    fold_column(page)
    c = cell(page, 0)
    caret_at_end(page, c)
    box = c.locator(".output input")
    take = film(page, *corner(c, left=20, top=40))
    take.look(0.6)
    take.click(c.locator(".run-button"), wait=lambda: box.wait_for(timeout=60_000), then=0.5)
    take.type("Niamh", rate=9)
    take.press("Enter", wait=lambda: page.wait_for_timeout(400), then=0.2)
    take.type("16", rate=6)
    take.still()
    take.press("Enter", wait=ran(page, c), then=1.8)
    return take


@clip("file")
def run_a_python_file(page):
    open_work(page, file("times.py", "times = [71, 93, 103, 94]\n\nfor time in times:\n    if time > 90:\n        print(time, 'minutes')\n"), notebook("Lab", ["python", "1"]), python=False)
    page.get_by_role("tree").get_by_text("times.py").click()
    page.locator(".file-cell").wait_for()
    page.reload()   # by itself, with no notebook behind it
    page.locator(".file-cell").wait_for()
    fold_column(page)
    page.locator(".file-cell .cm-content").click()   # Python starts
    idle(page)
    shell = page.locator(".program .py-shell")
    take = film(page, *corner(page.locator(".file-page .nb-name"), left=44, top=44))
    take.look(1)
    take.click(page.locator(".file-cell .run-button"), wait=lambda: (page.locator(".file-cell .output .stream").wait_for(), idle(page)), then=0.3)
    take.pan(y=take.y + 190, seconds=0.5)
    take.look(1)
    take.click(shell.locator(".cm-content"), then=0.2)
    take.type("max(times)")
    take.press("Enter", wait=lambda: shell.locator(".output .result").wait_for(), then=2)
    take.still()
    return take


@clip("suggest")
def take_a_suggestion(page):
    open_work(page, folder("Week 3"), file("films.csv", FILMS, "Week 3"), notebook("Lab", ["python", "import pandas as pd\n"], inside="Week 3"))
    fold_column(page)
    c = cell(page, 0)
    caret_at_end(page, c)
    offered = page.locator(".cm-tooltip-autocomplete")
    take = film(page, *corner(page.locator(".nb-name"), left=44, top=44))
    take.look(0.4)
    take.type('films = pd.read_csv("f', then=0)
    offered.wait_for()
    take.look(0.9)
    take.still()
    take.press("Enter", then=0.3)
    page.keyboard.press("End")
    take.type("\nfilms", rate=12, then=0)
    page.keyboard.press("Escape")
    take.press("Shift+Enter", wait=ran(page, c), then=1.6)
    return take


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


# See what your code makes


@clip("plots")
def draw_a_chart(page):
    open_work(page, notebook("Rain", ["python", 'import matplotlib.pyplot as plt\nrain = [131, 98, 97, 75, 82, 80]\nplt.figure(figsize=(6, 2.4))\nplt.bar(["Jan", "Feb", "Mar", "Apr", "May", "Jun"], rain)\nplt.title("Rain in Cork, in mm");']))
    fold_column(page)
    c = cell(page, 0)
    caret_at_end(page, c)
    take = film(page, *corner(c, left=20, top=12))
    take.look(0.9)
    take.click(c.locator(".run-button"), wait=ran(page, c), then=0.6)
    take.move((take.x + 640, take.y + 100), 0.5)
    take.look(2)
    take.still()
    return take


@clip("slider")
def move_a_slider(page):
    code = ("from ipywidgets import interact\nimport matplotlib.pyplot as plt, numpy as np\nx = np.linspace(0, 10, 300)\n\n@interact(waves=(1, 8))\n"
            "def draw(waves=2):\n    plt.figure(figsize=(6, 1.9))\n    plt.plot(x, np.sin(x * waves))")
    open_work(page, notebook("Waves", ["python", code]))
    fold_column(page)
    c = cell(page, 0)
    caret_at_end(page, c)
    wait = ran(page, c)
    c.locator(".run-button").click()
    wait()
    slider = c.get_by_role("slider")
    take = film(page, *corner(c, left=20, top=8))
    take.look(0.7)
    box = slider.bounding_box()

    def spot(value):
        return box["x"] + 8 + (box["width"] - 16) * (value - 1) / 7, box["y"] + box["height"] / 2
    take.move(spot(2))
    take.press_down()
    for value in (3, 4, 5, 6, 7, 5, 4):
        take.move(spot(value), 0.2)
        idle(page)
        take.look(0.3)
        if value == 5 and not take.keep:
            take.still()
    take.let_go()
    take.look(1)
    return take


@clip("variables")
def see_the_names(page):
    open_work(page, notebook("Marks", ["python", 'marks = {"Aoife": 72, "Cian": 58}\ntop = max(marks.values())'], ["python", 'marks["Sam"] = 81\ntop = max(marks.values())']))
    fold_column(page)
    # A window as narrow as the frame, so that the code and the panel are both whole in it.
    page.set_viewport_size({"width": FRAME[0], "height": WINDOW[1]})
    page.add_style_tag(content=".small-screen-note { display: none !important } .panel { width: 17rem !important }")
    first, second = cell(page, 0), cell(page, 1)
    wait = ran(page, first)
    first.locator(".run-button").click()
    wait()
    caret_at_end(page, second)
    take = film(page, 0, 0)
    take.look(0.5)
    take.click(page.get_by_role("button", name="Variables"), wait=lambda: page.locator(".panel").wait_for(), then=1)
    take.click(second.locator(".cm-content"), then=0.2, seconds=0.4)
    take.press("Shift+Enter", wait=ran(page, second), then=2)
    take.still()
    return take


# Use more than Python


@clip("sql")
def ask_a_table(page):
    open_work(page, notebook("Films", ["sql", FILMS_SQL], ["sql", ""]))
    fold_column(page)
    page.add_style_tag(content="main { padding-bottom: 24rem }")   # so the second cell can go to the top, with room for its answer
    first, second = cell(page, 0), cell(page, 1)
    wait = ran(page, first)
    first.locator(".run-button").click()
    wait()
    second.evaluate("c => c.scrollIntoView({ block: 'start' })")   # room under it for the answer
    caret_at_end(page, second)
    take = film(page, *corner(second, left=20, top=40))
    take.look(0.4)
    take.type("SELECT title, year, rating\nFROM films\nWHERE year > 2010\nORDER BY rating DESC", rate=26)
    page.keyboard.press("Escape")
    take.press("Shift+Enter", wait=ran(page, second), then=2)
    take.still()
    return take


@clip("web")
def make_a_page(page):
    open_work(page, notebook("My page", ["web", "<h1>Hello</h1>\n<p>Press the button.</p>\n<button>Press me</button>", {
        "css": "h1 { color: teal; }", "js": 'document.querySelector("button").onclick = () => {\n  document.querySelector("p").textContent = "It works.";\n};'}]))
    fold_column(page)
    c = cell(page, 0)
    c.locator(".cm-content").first.click()
    take = film(page, *corner(c, left=20, top=40))
    take.look(0.7)
    take.click(c.get_by_role("tab", name="CSS"), then=0.4)
    take.move(word(c, "teal"), 0.4)
    page.mouse.dblclick(*take.pointer)
    take.look(0.2)
    take.type("crimson", rate=14)
    page.keyboard.press("Escape")
    take.press("Shift+Enter", wait=lambda: c.frame_locator("iframe").get_by_role("button").wait_for(), then=0.5)
    take.click(c.frame_locator("iframe").get_by_role("button"), then=1.6)
    take.still()
    return take


@clip("notes")
def write_notes(page):
    open_work(page, notebook("Circles", ["text", ""]), python=False)
    fold_column(page)
    c = cell(page, 0)
    if not c.locator(".cm-content").is_visible():
        c.locator(".text-toggle").click()
    c.locator(".cm-content").click()
    take = film(page, *corner(page.locator(".nb-name"), left=44, top=44))
    take.look(0.4)
    take.type("## Question 1\nThe area of a circle is $A = \\pi r^2$, so doubling **r** makes it four times as big.", rate=30)
    take.click(c.locator(".text-toggle"), wait=lambda: c.locator(".katex").first.wait_for(), then=0.3)
    take.move((take.x + 600, take.y + 360), 0.4)
    take.look(2)
    take.still()
    return take


# Find your way


@clip("reference")
def look_something_up(page):
    open_work(page, notebook("Practice", ["python", "\n"]))
    fold_column(page)
    c = cell(page, 0)
    c.locator(".cm-content").click()
    take = film(page, WINDOW[0] - FRAME[0], 0)
    take.look(0.3)
    take.click(page.locator(".bar").get_by_role("button", name="Reference"), wait=lambda: page.locator(".ref-entry").first.wait_for(), then=0.3)
    take.click(page.locator(".panel .ref-search"), then=0.1, seconds=0.4)
    take.type("for", rate=8)
    entry = page.locator(".panel .ref-entry:visible").first
    if entry.get_attribute("open") is None:
        take.click(entry.locator("summary"), then=0.8, seconds=0.4)
    take.still()
    take.click(entry.get_by_role("button", name="Insert this example"), then=0.2, seconds=0.4)
    take.pan(x=corner(c, left=20)[0])
    take.look(1.6)
    return take


@clip("find")
def find_by_typing(page):
    open_work(page, folder("Week 3"), file("films.csv", FILMS, "Week 3"), notebook("Lab", ["text", "# Films\nUpload your own list, then sort it."], ["python", "print('films')"], inside="Week 3"))
    take = film(page, 160, 0)   # where the whole search box fits
    take.look(0.3)
    take.press("ControlOrMeta+K", wait=lambda: page.locator(".find-results").wait_for(), then=0.3)
    take.type("upload", rate=9, then=1.2)
    take.still()
    take.press("Shift+Enter", wait=lambda: page.locator(".menu").wait_for(), then=0.1)
    take.pan(x=0)
    take.look(1.8)
    return take


# Keep your work in order


@clip("folders")
def sort_into_folders(page):
    open_work(page, folder("Week 1"), notebook("Lab", ["text", "# Lab 1"], inside="Week 1"), file("marks.csv", "name,mark\nAoife,72\n"), notebook("Sorting", ["text", "# Sorting"], ["python", "marks = open('marks.csv').read()"]))
    page.locator(".tree-name", has_text="Week 1").wait_for()
    take = film(page, 0, 50)
    take.look(0.5)
    take.click(page.get_by_role("button", name="New notebook, folder or files"), then=0.3)
    take.click(page.get_by_role("menuitem", name="New folder"), then=0.2, seconds=0.35)
    page.keyboard.press("ControlOrMeta+a")
    take.type("Week 2", rate=12)
    take.press("Enter", then=0.2)
    row = page.get_by_role("treeitem", name="marks.csv", exact=True).locator(".tree-name")
    into = page.get_by_role("treeitem", name="Week 2", exact=True).locator(".tree-name").first
    take.move(row, 0.4)
    take.press_down()
    take.move(into, 0.7)
    take.look(0.3)
    take.still()
    take.let_go()
    take.settle(lambda: page.wait_for_timeout(400))
    warned = page.get_by_role("button", name="Move anyway")
    if warned.is_visible():
        warned.click()
    take.look(1.6)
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


@clip("undo")
def get_it_back(page):
    open_work(page, folder("Week 1"), notebook("Lab", ["text", "# Lab 1"], inside="Week 1"), notebook("Essay notes", ["text", "# Essay notes"]), notebook("Lab 2", ["text", "# Lab 2: loops"], ["python", "for n in range(3):\n    print(n)"]), python=False)
    row = page.get_by_role("treeitem", name="Essay notes", exact=True)
    page.set_viewport_size({"width": 1040, "height": WINDOW[1]})   # so that the message, in the middle, is whole in the frame
    take = film(page, 0, WINDOW[1] - FRAME[1])
    take.pan(y=60, seconds=0.05)
    take.pictures.clear()
    take.look(0.5)
    take.move(row.locator(".tree-name"), 0.4)
    take.click(row.locator(".column-more"), then=0.3, seconds=0.2)
    take.click(page.get_by_role("menuitem", name="Delete", exact=True), wait=lambda: page.locator(".toast").wait_for(), then=0.8)
    take.pan(y=WINDOW[1] - FRAME[1], seconds=0.4)
    take.look(0.6)
    take.still()
    take.click(page.locator(".toast").get_by_role("button", name="Undo"), then=0.3)
    take.pan(y=60, seconds=0.4)
    take.look(1.4)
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


# Hand it in, or take it further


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


# Make it easy on your eyes


@clip("look")
def change_how_it_looks(page):
    open_work(page, notebook("Reading", ["text", "## Three questions\nRead the table, then answer in a sentence each."], ["python", "for n in range(1, 4):\n    print('Question', n)"]))
    fold_column(page)
    run_one = cell(page, 1)
    wait = ran(page, run_one)
    run_one.locator(".run-button").click()
    wait()
    page.locator(".bar-settings").get_by_role("button", name="Settings").click()
    panel = page.locator(".panel")
    panel.get_by_role("group", name="Theme").wait_for()
    take = film(page, WINDOW[0] - FRAME[0], 60)
    take.look(0.6)
    take.click(panel.get_by_role("group", name="Theme").get_by_role("button", name="Dark"), then=1)
    take.still()
    take.click(panel.get_by_role("group", name="Accent colour").get_by_role("button").nth(2), then=0.7, seconds=0.4)
    size = panel.get_by_role("slider", name="Text size")
    box = size.bounding_box()
    take.move((box["x"] + 8 + (box["width"] - 16) * 0.25, box["y"] + box["height"] / 2), 0.4)
    take.press_down()
    take.move((box["x"] + 8 + (box["width"] - 16) * 0.55, box["y"] + box["height"] / 2), 0.4)
    take.let_go()
    take.look(1.4)
    return take


# ---------------------------------------------------------------- film to files

def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *map(str, args)], check=True)


def develop(name, take, sheet=None):
    """The pictures, each for as long as it stays, as two videos and a still."""
    reel = take.folder / "reel.txt"
    lines = [f"file '{f.name}'\nduration {s:.3f}" for f, s in take.pictures]
    lines.append(f"file '{take.pictures[-1][0].name}'")   # the last one again, or its time is lost
    reel.write_text("\n".join(lines))
    source = ["-f", "concat", "-i", reel, "-vf", f"fps={RATE},format=yuv420p", "-an"]
    ffmpeg(*source, "-c:v", "libvpx-vp9", "-crf", 36, "-b:v", 0, "-g", 600, "-row-mt", 1, "-deadline", "good", "-cpu-used", 1, OUT / f"{name}.webm")
    ffmpeg(*source, "-c:v", "libx264", "-crf", 27, "-preset", "veryslow", "-tune", "animation", "-g", 600, "-movflags", "+faststart", OUT / f"{name}.mp4")
    ffmpeg("-i", take.pictures[take.keep][0], "-c:v", "libwebp", "-quality", 80, OUT / f"{name}.webp")
    if sheet:
        ffmpeg("-i", OUT / f"{name}.webm", "-vf", "fps=2,scale=560:-1,tile=4x5:padding=6", "-frames:v", 1, sheet / f"{name}.png")


def main():
    args = argparse.ArgumentParser(description="Record the clips on dewcode's features page.")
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
    sizes = [round((OUT / f"{name}{end}").stat().st_size / 1024) for end in (".webm", ".mp4", ".webp")]
    print(f"{name}: {take.seconds:.1f} s, {len(take.pictures)} pictures; {sizes[0]} KB webm, {sizes[1]} KB mp4, {sizes[2]} KB still", flush=True)
    context.close()


if __name__ == "__main__":
    main()
