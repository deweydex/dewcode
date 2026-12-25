"""The drawing that code makes with turtle.py, piece by piece.

Each piece goes to the page as it is made, and app/canvaspane.js draws it in
the panel at the turtle's pace. Once the code has run, the whole drawing is
shown under it too, as an SVG picture: that is what the notebook keeps, and
what Jupyter shows.

A cell starts a new drawing, as it does a new chart, so running it again gives
the same picture and not one on top of the other. A line of the shell carries
on with the drawing there is, as in IDLE.

This module does not import Pyodide, so tests/test_turtle.py checks it in
ordinary Python.
"""

from __future__ import annotations

import html
import math

MOST = 100_000   # pieces in one drawing: more would be slow to draw, and to keep
LONGEST = 360    # px, the longer side of the picture under a cell
MARGIN = 12      # around what is drawn
SIDE = 700       # how many steps wide and high the canvas is, for code that asks: all of them fit on a large screen

_send = lambda kind, payload: None   # noqa: E731  set by setup()


def setup(send) -> None:
    global _send
    _send = send


class Drawing:
    def __init__(self):
        self.pieces = []       # everything done, in order
        self.waiting = []      # what the page hasn't been sent yet
        self.turtles = []      # by the number each piece calls them, who
        self.shown = 0         # how many pieces the picture under the code has
        self.paper = "white"
        self.window = None     # (width, height), once setup() has asked for one
        self.world = None      # setworldcoordinates(): (left, bottom, right, top), in the turtle's own numbers,
        self.world_size = None   # and how many steps wide and high the canvas shows them
        self.title = ""
        self.every = 1         # tracer(): how many steps to a picture; 0 waits for update()
        self.delay = 10        # delay(), in ms
        self.own_pace = False  # whether the code has said how fast to draw

    @property
    def scales(self) -> tuple[float, float]:
        """How many steps on the canvas one of the turtle's own is, across and up."""
        if not self.world:
            return 1, 1
        left, bottom, right, top = self.world
        return self.world_size[0] / (right - left), self.world_size[1] / (top - bottom)

    def show_world(self, world) -> None:
        """Have the canvas go from these numbers to those, for everything in the drawing."""
        self.world, self.world_size = world, self.window or (SIDE, SIDE)
        self.add("world", who=None, at=world, size=self.world_size)

    def join(self, turtle) -> int:
        self.turtles.append(turtle)
        return len(self.turtles) - 1

    def add(self, do: str, **what) -> None:
        if len(self.pieces) >= MOST:
            raise RuntimeError(f"This drawing has {MOST:,} pieces, as many as the canvas can hold. Is there a loop that never ends?")
        piece = {"do": do, **what}
        self.pieces.append(piece)
        self.waiting.append(piece)
        # One at a time to begin with, so a program that waits between steps is
        # seen to; in larger and larger batches as a drawing grows long.
        if self.every and len(self.waiting) > len(self.pieces) // 100:
            self.send()

    def send(self) -> None:
        if self.waiting:
            _send("draw", {"pieces": self.waiting, "new": len(self.waiting) == len(self.pieces)})
            self.waiting = []

    def set_pace(self) -> None:
        if not self.own_pace:
            self.own_pace = True
            self.add("pace")


now = Drawing()


def begin() -> None:
    """Start a new drawing, its turtles in the middle again."""
    global now
    turtles, now = now.turtles, Drawing()
    for turtle in turtles:
        turtle._rest()


def keep_up() -> None:
    """The code is about to wait: what it has drawn is to be seen, unless
    tracer(0) keeps it for update()."""
    if now.every:
        now.send()


def show() -> None:
    """Show the drawing under the code that made it, if there is more of it than last time."""
    if now.shown == len(now.pieces):
        return
    now.send()
    now.shown = len(now.pieces)
    marks = _marks(now.pieces)
    svg = _svg(marks, now)
    if svg:
        _send("display", {"data": {"image/svg+xml": svg, "text/plain": _words(marks, now.title)}, "drawing": True})


# ---------------------------------------------------------------- the picture

def _marks(pieces) -> list[dict]:
    """The pieces that can be seen at the end, the lowest first."""
    marks = []
    for n, piece in enumerate(pieces):
        if piece["do"] == "clear":
            marks = [] if piece["who"] is None else [m for m in marks if m[1]["who"] != piece["who"]]
        elif piece["do"] in ("line", "dot", "fill", "stamp", "write"):
            # A filled shape goes under the lines drawn round it.
            marks.append((piece.get("under", n) - (piece["do"] == "fill") / 2, piece))
    return [piece for _, piece in sorted(marks, key=lambda m: m[0])]


def _words(marks, title) -> str:
    """What is drawn, for whoever can't see it."""
    kinds = [piece["do"] for piece in marks if not piece.get("on")]
    said = [f"{n:,} {word}{'s' if n != 1 else ''}" for do, word in
            (("line", "line"), ("dot", "dot"), ("fill", "filled shape"), ("stamp", "stamp"), ("write", "piece of writing"))
            if (n := kinds.count(do))]
    about = "A turtle drawing" + (f": {', '.join(said)}" if said else "")
    return f"{title}. {about}" if title else about


def _on_canvas(piece, scales) -> dict:
    """A piece with its places in the canvas's steps. How wide a line is stays as it was."""
    def put(place):
        return place[0] * scales[0], place[1] * scales[1]
    return piece | {key: put(piece[key]) for key in ("at", "from", "to") if key in piece} | \
        ({"points": [put(point) for point in piece["points"]]} if "points" in piece else {})


def facing(degrees, scales) -> float:
    """Which way a turtle is seen to face, where across and up are stretched differently."""
    if scales[0] == scales[1] > 0:
        return degrees
    turn = math.radians(degrees)
    return math.degrees(math.atan2(math.sin(turn) * scales[1], math.cos(turn) * scales[0]))


def _n(x: float) -> str:
    """A number as short as it can be, to a tenth of a step."""
    text = f"{x:.1f}".removesuffix(".0")
    return "0" if text == "-0" else text


def _at(point) -> str:
    return f"{_n(point[0])} {_n(-point[1])}"   # in a picture, down is more


def _shape(points, fill, stroke=None, width=0) -> str:
    edge = f' stroke="{stroke}" stroke-width="{_n(width)}"' if stroke else ""
    return f'<path d="M{"L".join(map(_at, points))}Z" fill="{fill}"{edge}/>'


def _svg(marks, drawing) -> str:
    """The drawing as a picture, just large enough for what is in it."""
    scales = drawing.scales
    if drawing.world:
        marks = [_on_canvas(m, scales) for m in marks]
    out, box = [], []   # box: (x, y, how far round it) of everything
    path = None         # a line that goes on from the last is one path with it
    for m in marks:
        if m["do"] == "line":
            box += [(*m["from"], m["width"] / 2), (*m["to"], m["width"] / 2)]
            if path and path[0] == (m["who"], m["colour"], m["width"]) and path[1] == m["from"]:
                path[2].append(_at(m["to"]))
            else:
                _close(path, out)
                path = [(m["who"], m["colour"], m["width"]), None, [_at(m["from"]), _at(m["to"])]]
            path[1] = m["to"]
            continue
        _close(path, out)
        path = None
        if m["do"] == "dot":
            box.append((*m["at"], m["size"] / 2))
            x, y = _at(m["at"]).split()
            out.append(f'<circle cx="{x}" cy="{y}" r="{_n(m["size"] / 2)}" fill="{m["colour"]}"/>')
        elif m["do"] == "fill":
            box += [(*p, 0) for p in m["points"]]
            out.append(_shape(m["points"], m["colour"]))
        elif m["do"] == "stamp":
            box += [(*p, m["width"]) for p in m["points"]]
            out.append(_shape(m["points"], m["fill"], m["colour"], m["width"]))
        else:
            left = m["at"][0] - m["wide"] * {"left": 0, "center": 0.5, "right": 1}[m["align"]]
            box += [(left, m["at"][1] - m["size"] / 4, 0), (left + m["wide"], m["at"][1] + m["size"], 0)]
            x, y = _at(m["at"]).split()
            anchor = {"left": "start", "center": "middle", "right": "end"}[m["align"]]
            out.append(f'<text x="{x}" y="{y}" fill="{m["colour"]}" font-family="{html.escape(m["font"])}, sans-serif" font-size="{_n(m["size"])}"'
                       f' font-weight="{"bold" if m["bold"] else "normal"}" font-style="{"italic" if m["italic"] else "normal"}" text-anchor="{anchor}">{html.escape(m["words"])}</text>')
    _close(path, out)
    for turtle in drawing.turtles:
        points = turtle._points() if turtle._shown else []
        if points:
            points = [(x * scales[0], y * scales[1]) for x, y in points]
            box += [(*p, turtle._stretch[2]) for p in points]
            out.append(_shape(points, turtle._css(turtle._fill), turtle._css(turtle._pen), turtle._stretch[2]))
    if not out:
        return ""
    if drawing.world:
        wide, high = drawing.world_size
        left, top = min(x * scales[0] for x in drawing.world[::2]), max(y * scales[1] for y in drawing.world[1::2])
    elif drawing.window:
        wide, high = drawing.window
        left, top = -wide / 2, high / 2
    else:
        left, right = min(x - r for x, y, r in box) - MARGIN, max(x + r for x, y, r in box) + MARGIN
        low, top = min(y - r for x, y, r in box) - MARGIN, max(y + r for x, y, r in box) + MARGIN
        wide, high = right - left, top - low
    scale = min(1, LONGEST / max(wide, high))
    place = f'{_at((left, top))} {_n(wide)} {_n(high)}'
    x, y, w, h = place.split()
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{round(wide * scale)}" height="{round(high * scale)}" viewBox="{place}">'
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{drawing.paper}"/>' + "".join(out) + "</svg>")


def _close(path, out) -> None:
    if path:
        (_, colour, width), _, points = path
        out.append(f'<path d="M{"L".join(points)}" fill="none" stroke="{colour}" stroke-width="{_n(width)}" stroke-linecap="round" stroke-linejoin="round"/>')
