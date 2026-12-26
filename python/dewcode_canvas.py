"""Python's own turtle, drawing on the page.

`import turtle` gets the turtle.py that Python comes with, unchanged
(python/stdlib/turtle.py: Pyodide leaves it out), with dewcode_window.py in
tkinter's place while it is read. What the turtles draw goes to the canvas in
the panel as they draw it (app/canvaspane.js), at their own pace, and the code
waits for them as it does anywhere else. Once the code has run, the drawing is
shown under it too, as an SVG picture: that is what the notebook keeps, and
what Jupyter shows.

A cell starts a new drawing, as it does a new chart, so running it again gives
the same picture and not one on top of the other. A line of the shell carries
on with the drawing there is, as in IDLE.

This module does not import Pyodide, so tests/test_turtle.py checks it in
ordinary Python.
"""

from __future__ import annotations

import copy  # noqa: F401  turtle.py's imports, read now, so that a student's copy.py isn't read for Python's
import functools
import html
import inspect  # noqa: F401
import math
import os
import sys
import weakref
from importlib.machinery import PathFinder, SourceFileLoader
from importlib.util import spec_from_file_location

import dewcode_window as window

FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "stdlib", "turtle.py")
LONGEST = 360    # px, the longer side of the picture under a cell
MARGIN = 12      # around what is drawn
BEND = 40        # degrees: a line that turns by less at each step is one line, bending, and a circle is one of those

_send = lambda kind, payload: None   # noqa: E731  set by setup()


# ---------------------------------------------------------------- finding it

class _Loader(SourceFileLoader):
    """Reads turtle.py with the window here as its tkinter. Code that imports
    tkinter for itself hears from Pyodide that it isn't here, as before."""

    def exec_module(self, module):
        ours = {"tkinter": window, "tkinter.simpledialog": window.simpledialog}
        were = {name: sys.modules.get(name) for name in ours}
        sys.modules.update(ours)
        try:
            super().exec_module(module)
        finally:
            for name, was in were.items():
                sys.modules.pop(name)
                if was:
                    sys.modules[name] = was
        _settle(module)


class _Finder:
    """Finds it as any module is found, a student's own turtle.py first, but
    for the one that Python has beside its other modules: that is the same
    file, and would look for a tkinter that isn't there."""

    @staticmethod
    def find_spec(name, path=None, target=None):
        if name != "turtle":
            return None
        theirs = PathFinder.find_spec(name, path)
        if theirs and os.path.dirname(theirs.origin or "") != os.path.dirname(os.__file__):
            return theirs
        return spec_from_file_location(name, FILE, loader=_Loader(name, FILE))


class _Items(list):
    """What one turtle has drawn, as the canvas's numbers for it.

    turtle.py copies the whole list at every step and keeps the last thousand
    copies, for undo(). Each step of a long drawing then takes longer than the
    one before, and the copies fill the memory long before the drawing does.
    Every new item has a higher number, and only undo() takes one away, so the
    highest says as much as a copy.
    """

    def __getitem__(self, which):
        return _UpTo(self[-1]) if which == slice(None) else super().__getitem__(which)


class _UpTo(int):
    def __contains__(self, item):
        return item <= self


def _settle(turtle) -> None:
    """Change three things: what undo() keeps, and two that shut a window, where there is only a page."""
    turtle.RawTurtle.items = property(lambda self: self._items, lambda self, items: setattr(self, "_items", _Items(items)))
    screen = turtle._Screen

    @functools.wraps(screen.exitonclick)
    def exitonclick(self):
        # It keeps the window open until a click. With nothing else to listen
        # for, there is no window to keep, and the code is done.
        if self.cv._canvas.bound or self.cv._canvas.timers:
            whole(self)
    whole, screen.exitonclick = screen.exitonclick, exitonclick

    def _destroy(self):
        # Its turtles stay on the canvas, for the next cell to begin with.
        turtle.TurtleScreen._RUNNING = False
        self._root.destroy()
    screen._destroy = _destroy


def setup(send, page=None) -> None:
    """send(kind, payload) is how the page hears of a drawing, and page (a
    dewcode_window.Page) how the code waits, and hears of keys and clicks."""
    global _send
    _send = send
    window.page = page or window.Page()
    window.page.send = lambda frame: send("draw", frame)
    window.ruled = _ruled
    if _Finder not in sys.meta_path:
        sys.meta_path.insert(0, _Finder)


def forget() -> None:
    """Python is as new: so is the turtle, with nothing it was told of colours and angles."""
    sys.modules.pop("turtle", None)
    window.canvas = None


# ---------------------------------------------------------------- a drawing

def _screen():
    """The turtles' screen, once they have one."""
    turtle = sys.modules.get("turtle")
    return turtle.Turtle._screen if window.canvas and isinstance(getattr(turtle, "__loader__", None), _Loader) else None


def begin(goes_on: bool = False) -> None:
    """Code is about to run. goes_on: with the drawing there is."""
    screen = _screen()
    if not screen:
        return
    sys.modules["turtle"].TurtleScreen._RUNNING = True
    canvas = window.canvas
    canvas.over = canvas.closed = canvas.waited = canvas.looping = False
    if goes_on:
        return
    # A turtle that somebody has a name for is there for the next drawing too,
    # back in the middle with the pen it had. The one that forward() alone
    # moves is as new, or the same cell run twice could draw two pictures.
    turtles = [weakref.ref(turtle) for turtle in screen._turtles]
    numbers = screen.colormode()
    canvas.begin()
    screen._keys = []   # which are let go of now, and one that there isn't would be refused again
    with canvas.unseen():
        screen.clear()
        if screen.mode() == "world":   # which was this drawing's
            screen.mode("standard")
        screen.colormode(numbers)
    for turtle in filter(None, (ref() for ref in turtles)):
        with canvas.unseen():
            _start(turtle, screen)


def _start(turtle, screen) -> None:
    """Put a turtle on a screen that has been cleared, as it was when it was made but for its pen."""
    pen, shape, turn, undo = turtle.pen(), turtle.shape(), turtle._fullcircle, turtle._undobuffersize
    sys.modules["turtle"].RawTurtle.__init__(turtle, screen, shape, undo, pen["shown"])
    turtle.degrees(turn)
    turtle.pen(pen, pendown=True)
    turtle.setundobuffer(undo)


def _ruled() -> dict:
    """What the lines behind the drawing count: how many px one of the turtle's
    steps is, across and up, and what setworldcoordinates() has the canvas go
    from and to, in px."""
    screen = _screen()
    if not screen:
        return {}
    world = screen.mode() == "world"
    return {"steps": [screen.xscale, screen.yscale], "world": [float(n) for n in screen.cv.cget("scrollregion")] if world else None}


def keep_up() -> None:
    """The code is about to wait: what it has drawn is to be seen."""
    if _screen():
        window.canvas.keep_up()


def show(stopped: bool = False) -> None:
    """Show the drawing under the code that made it, if there is more of it than
    last time. stopped: by Stop, wherever the code was."""
    screen = _screen()
    if not screen:
        return
    canvas = window.canvas
    canvas.over = True
    items = canvas.items
    if stopped and not screen._tracing and not canvas.fresh:
        # A game wipes its picture and draws the next, and says with update()
        # when that is whole. Stop comes anywhere: the last whole one stays.
        canvas.items = canvas.whole
        kept, canvas.changed, canvas.gone = (canvas.changed, canvas.gone), {}, []
        canvas.show()     # that nothing listens now, and no more
        canvas.changed, canvas.gone = kept
    else:
        if screen._tracing != 1 and not canvas.closed and not canvas.fresh:
            screen.update()   # tracer() has kept some of it back
        canvas.show()
    try:
        marks = _marks(canvas, screen)
        picture = _svg(marks, canvas, screen)
        words = _words(marks, canvas)
    finally:
        canvas.items = items
    if picture and picture != canvas.pictured:
        canvas.pictured = picture
        _send("display", {"data": {"image/svg+xml": picture, "text/plain": words}, "drawing": True})


def listening() -> bool:
    """Whether what has just stopped was listening, in done() or mainloop()."""
    return bool(_screen() and window.canvas.looping)


def unheard() -> bool:
    """Whether the code asked to hear of keys, clicks or time, and ended without waiting for any."""
    canvas = _screen() and window.canvas
    return bool(canvas and (canvas.bound or canvas.timers) and not canvas.waited)


# ---------------------------------------------------------------- the picture

def _marks(canvas, screen) -> list[tuple]:
    """What can be seen, the lowest first: (what it is, the item's number)."""
    turtles, stamps = set(), {}
    for turtle in screen.turtles():
        turtles.update(_all(turtle.turtle._item))
        for stamp in turtle.stampItems:
            first, *others = _all(stamp)   # a shape of several parts has an item for each
            stamps |= {first: "stamp", **dict.fromkeys(others, "part")}
    marks = []
    for n, item in canvas.items.items():
        if n in canvas.asleep or not window.is_seen(item):
            continue
        kind, at = item["kind"], item["at"]
        if kind == "line":
            kind = "line" if at[:2] * (len(at) // 2) != at else "dot" if item["width"] > 2 else "speck"   # which forward(0) leaves
        elif n in turtles:
            kind = "turtle"
        elif kind == "polygon":
            kind = stamps.get(n, "shape")
        marks.append((kind, n))
    return marks


def _all(item):
    return item if isinstance(item, (list, tuple)) else (item,)


_CALLED = {"line": ("line", "lines"), "dot": ("dot", "dots"), "shape": ("filled shape", "filled shapes"), "stamp": ("stamp", "stamps"),
           "text": ("piece of writing", "pieces of writing"), "image": ("picture", "pictures")}


def _words(marks, canvas) -> str:
    """What is drawn, for whoever can't see it."""
    counts = dict.fromkeys(_CALLED, 0)
    end = turned = None   # where the last line stopped and how it looked, and which way it was going
    for kind, n in marks:
        if kind == "line":
            item = canvas.items[n]
            at, look = item["at"], (item["fill"], item["width"])
            for i in range(0, len(at) - 2, 2):
                x, y, u, v = at[i:i + 4]
                if (x, y) == (u, v):
                    continue
                way = math.degrees(math.atan2(v - y, u - x))
                if end != (x, y, look) or abs((way - turned + 180) % 360 - 180) > BEND:
                    counts["line"] += 1
                end, turned = (u, v, look), way
        elif kind in counts:
            counts[kind] += 1
    said = [f"{n:,} {_CALLED[kind][n != 1]}" for kind, n in counts.items() if n]
    about = "A turtle drawing" + (f": {', '.join(said)}" if said else "")
    title = canvas.root.words
    return f"{title}. {about}" if title else about


def _n(x: float) -> str:
    """A number as short as it can be, to a tenth of a px."""
    text = f"{x:.1f}".removesuffix(".0")
    return "0" if text == "-0" else text


def _svg(marks, canvas, screen) -> str:
    """The drawing as a picture, just large enough for what is in it."""
    out, box = [], []   # box: how far each goes, as (left, top, right, bottom)
    for kind, n in marks:
        item = canvas.items[n]
        at, look = item["at"], item.get("fill") or "none"
        xs, ys = at[::2], at[1::2]
        edge = item["width"] if item["kind"] == "line" or item.get("outline") else 0
        path = "L".join(f"{_n(x)} {_n(y)}" for x, y in zip(xs, ys, strict=True))
        if kind in ("dot", "speck"):
            out.append(f'<circle cx="{_n(xs[0])}" cy="{_n(ys[0])}" r="{_n(edge / 2)}" fill="{look}"/>')
        elif kind == "line":
            out.append(f'<path d="M{path}" fill="none" stroke="{look}" stroke-width="{_n(edge)}" stroke-linecap="round" stroke-linejoin="round"/>')
        elif item["kind"] == "polygon":
            line = f' stroke="{item["outline"]}" stroke-width="{_n(edge)}" stroke-linejoin="round"' if edge else ""
            out.append(f'<path d="M{path}Z" fill="{look}" fill-rule="evenodd"{line}/>')
        elif item["kind"] == "text":
            out.append(_written(item))
        else:
            wide, high = item["image"]["size"]
            out.append(f'<image x="{_n(xs[0] - wide / 2)}" y="{_n(ys[0] - high / 2)}" width="{wide}" height="{high}" href="{item["image"]["data"]}"/>')
        if item["kind"] in ("text", "image"):
            box.append(canvas.bbox(n))
        else:
            box.append((min(xs) - edge / 2, min(ys) - edge / 2, max(xs) + edge / 2, max(ys) + edge / 2))
    if not out:
        return ""
    if screen.mode() == "world":
        left, top, right, bottom = map(float, screen.cv.cget("scrollregion"))
    elif canvas.root.asked:
        wide, high = canvas.root.asked
        left, top, right, bottom = -wide / 2, -high / 2, wide / 2, high / 2
    else:
        left, top = (min(side) - MARGIN for side in list(zip(*box, strict=True))[:2])
        right, bottom = (max(side) + MARGIN for side in list(zip(*box, strict=True))[2:])
    wide, high = right - left, bottom - top
    scale = min(1, LONGEST / max(wide, high))
    x, y, w, h = map(_n, (left, top, wide, high))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{round(wide * scale)}" height="{round(high * scale)}" viewBox="{x} {y} {w} {h}">'
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{canvas.said.get("paper", "white")}"/>' + "".join(out) + "</svg>")


def _written(item) -> str:
    font, (x, y) = item["font"], item["at"]
    size, lines = font["size"], item["lines"]
    if len(lines) == 1:   # from the place it was written at, however wide the letters come out
        ends = {"sw": "", "s": ' text-anchor="middle"', "se": ' text-anchor="end"'}[item["anchor"]]
    else:                 # tkinter has the lines of a longer text begin together
        ends, x = "", x - {"sw": 0, "s": 0.5, "se": 1}[item["anchor"]] * item["wide"]
    look = (f'fill="{item["fill"]}" font-family="{html.escape(font["name"])}, sans-serif" font-size="{_n(size)}"'
            f' font-weight="{"bold" if font["bold"] else "normal"}" font-style="{"italic" if font["italic"] else "normal"}"{ends}')
    return "".join(f'<text x="{_n(x)}" y="{_n(y - size * (window.BELOW + window.TALL * (len(lines) - 1 - i)))}" {look}>{html.escape(line)}</text>'
                   for i, line in enumerate(lines))
