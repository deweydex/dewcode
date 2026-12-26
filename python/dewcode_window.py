"""The window that Python's own turtle draws in, for a page that has none.

turtle.py draws with tkinter, Python's way to open windows, and a browser can't
open one. So this module answers to tkinter's names while turtle.py is imported
(dewcode_canvas.py sees to that), and does what tkinter does with each: its
Canvas keeps what is drawn as a list of items, the lowest first, and turtle.py
changes them. The page is sent what has changed since it last looked, and
paints it (app/canvaspane.js). It sends back the keys and clicks the code has
asked to hear of.

Nothing here knows what a turtle is. As on tkinter's canvas, 0, 0 is the middle,
x goes right and y goes down, in px.

This module does not import Pyodide, so tests/test_turtle.py checks it in
ordinary Python.
"""

from __future__ import annotations

import base64
import contextlib
import re
import sys
import time
import types

import dewcode_colours as colours

SCREEN = (1400, 934)   # px, the computer's screen as code is told of it: turtle.py's window is half as wide and 3/4 as high, 700 x 700
MOST = 100_000         # corners in all the lines of one drawing: more would be slow to paint, and to keep
APART = 0.008          # seconds from one frame to the next, at least: a screen shows about 60 a second
TALL = 1.15            # how high a line of writing is, and
BELOW = 0.22           # how much of that is under the letters, for a letter of 1

canvas: Canvas | None = None   # the one there is


# ---------------------------------------------------------------- the page

class Page:
    """What the canvas needs of the page. dewcode_runtime gives another."""

    def send(self, frame: dict) -> None:
        """What has changed."""

    def now(self) -> float:
        """The time, in seconds from no time in particular."""
        return time.monotonic()

    def wait(self, ms: float) -> None:
        """Do nothing for this long."""
        time.sleep(ms / 1000)

    def events(self, ms: float) -> list | None:
        """What the reader has done, waiting up to this long for them to do
        something: [what, x, y, which] for each. None where that can't be known."""
        self.wait(ms)
        return []

    def unseen(self) -> bool:
        """Whether what is drawn is for somewhere that shows only how it ends."""
        return False

    def in_a_hurry(self) -> bool:
        """Whether nobody is watching the turtle walk, or the reader has skipped ahead."""
        return False

    def width(self, words: str, font: dict) -> float:
        """How wide this is written, in px."""
        return 0.55 * font["size"] * len(words)


page = Page()


# ---------------------------------------------------------------- tkinter's names

class TclError(Exception):
    """What tkinter raises for something it can't do."""


TclError.__module__ = "_tkinter"
ROUND, SUNKEN, HORIZONTAL = "round", "sunken", "horizontal"


def _ask(words: str) -> str:
    return input(f"{words} ")


def _ask_number(title, prompt, initialvalue=None, minvalue=None, maxvalue=None, **_):
    while True:
        answer = _ask(prompt if initialvalue is None else f"{prompt} [{initialvalue}]").strip()
        if not answer and initialvalue is not None:
            return initialvalue
        try:
            number = float(answer)
        except ValueError:
            print("That is not a number. Try again.")
            continue
        if minvalue is not None and number < minvalue:
            print(f"The smallest it can be is {minvalue}. Try again.")
        elif maxvalue is not None and number > maxvalue:
            print(f"The largest it can be is {maxvalue}. Try again.")
        else:
            return number


simpledialog = types.ModuleType("tkinter.simpledialog")
simpledialog.askstring = lambda title, prompt, **_: _ask(prompt)
simpledialog.askfloat = _ask_number


def mainloop(*_) -> None:
    """Hear what the code waits for, until nothing is left to wait for."""
    canvas.mainloop()


class Widget:
    """A part of a window. There is no window, so moving and dressing it does nothing."""

    def __init__(self, master=None, **options):
        self.master, self.options = master, options

    tk = property(lambda self: sys.modules[__name__])

    def _nothing(self, *_, **__):
        return None

    pack = grid = grid_forget = rowconfigure = columnconfigure = set = bind = unbind = _nothing
    xview = yview = xview_moveto = yview_moveto = focus_force = focus_set = call = _nothing
    attributes = wm_attributes = protocol = wm_protocol = resizable = minsize = maxsize = lift = iconbitmap = iconphoto = _nothing

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        raise AttributeError(f"the turtle's {type(self).__name__} has no {name} here: dewcode draws on the page, with no window of tkinter's")

    def winfo_toplevel(self):
        return self.master.winfo_toplevel() if self.master else self

    def cget(self, name):
        return self.options.get({"background": "bg"}.get(name, name))

    __getitem__ = cget

    def config(self, **options):
        self.options.update((name, value) for name, value in options.items() if value is not None)

    configure = config


class Frame(Widget):
    pass


class Scrollbar(Widget):
    pass


class Tk(Widget):
    """The window: what code says of its size and its title."""

    def __init__(self):
        super().__init__()
        self.forget()

    def forget(self):
        self.asked = None     # (width, height), once the code has said
        self.words = ""

    def winfo_screenwidth(self):
        return SCREEN[0]

    def winfo_screenheight(self):
        return SCREEN[1]

    def geometry(self, size):
        # turtle.py gives each new window its own size, before the code can.
        wide, high = map(int, re.match(r"(\d+)x(\d+)", size).groups())
        self.asked = None if (wide, high) == (SCREEN[0] // 2, SCREEN[1] * 3 // 4) else (wide, high)

    def title(self, words=None):
        if words is None:
            return self.words
        self.words = str(words)

    wm_title = title

    def destroy(self):
        canvas.close()


class PhotoImage:
    """A picture from a file. The page can show whatever a web page can."""

    def __init__(self, file=None, width=0, height=0, **_):
        self.size, self.data = (width, height), None
        if file is None:
            return
        try:
            with open(file, "rb") as f:
                data = f.read()
        except OSError:
            raise TclError(f'couldn\'t open "{file}": no such file or directory') from None
        if data[:4] == b"GIF8":
            kind, self.size = "gif", tuple(int.from_bytes(data[i:i + 2], "little") for i in (6, 8))
        elif data[:4] == b"\x89PNG":
            kind, self.size = "png", tuple(int.from_bytes(data[i:i + 4], "big") for i in (16, 20))
        else:
            raise TclError(f'couldn\'t recognize data in image file "{file}"')
        self.data = f"data:image/{kind};base64,{base64.b64encode(data).decode()}"

    def blank(self):
        self.data = None

    def width(self):
        return self.size[0]

    def height(self):
        return self.size[1]


# ---------------------------------------------------------------- the canvas

class Event:
    def __init__(self, x, y):
        self.x, self.y = x, y


# The names tkinter has for keys, and a web page's for the same ones.
_KEYS = {
    "Up": "ArrowUp", "Down": "ArrowDown", "Left": "ArrowLeft", "Right": "ArrowRight", "space": " ", "Return": "Enter",
    "Escape": "Escape", "Tab": "Tab", "BackSpace": "Backspace", "Delete": "Delete", "Insert": "Insert", "Home": "Home",
    "End": "End", "Prior": "PageUp", "Next": "PageDown", "Caps_Lock": "CapsLock", **{f"F{n}": f"F{n}" for n in range(1, 13)},
    **{f"{name}_{side}": key for name, key in (("Shift", "Shift"), ("Control", "Control"), ("Alt", "Alt"), ("Meta", "Meta")) for side in "LR"},
    "exclam": "!", "quotedbl": '"', "numbersign": "#", "dollar": "$", "percent": "%", "ampersand": "&", "apostrophe": "'",
    "quoteright": "'", "parenleft": "(", "parenright": ")", "asterisk": "*", "plus": "+", "comma": ",", "minus": "-",
    "period": ".", "slash": "/", "colon": ":", "semicolon": ";", "less": "<", "equal": "=", "greater": ">", "question": "?",
    "at": "@", "bracketleft": "[", "backslash": "\\", "bracketright": "]", "asciicircum": "^", "underscore": "_",
    "grave": "`", "quoteleft": "`", "braceleft": "{", "bar": "|", "braceright": "}", "asciitilde": "~", "sterling": "£", "EuroSign": "€",
}
_HEARD = re.compile(r"<(?:(KeyPress)(?:-(.+))?|(KeyRelease)-(.+)|(Button)-([1-5])|Button([1-5])-(ButtonRelease|Motion))>", re.DOTALL)


def _what(sequence: str) -> tuple:
    """What tkinter's words for something the reader does are, as the page tells of it: (what, which)."""
    found = _HEARD.fullmatch(sequence)
    if not found:
        raise NotImplementedError(f"dewcode's canvas can't tell code of {sequence}: it hears keys, clicks and drags")
    press, pressed, _, released, _, button, held, then = found.groups()
    if button:
        return "down", int(button)
    if held:
        return ("up" if then == "ButtonRelease" else "drag"), int(held)
    if press and not pressed:
        return "key", None
    name = pressed or released
    if name not in _KEYS and not re.fullmatch(r"[0-9A-Za-z]", name):
        raise TclError(f'bad event type or keysym "{name}"')
    return ("key" if press else "keyup"), _KEYS.get(name, name)


def _font(font) -> dict:
    """What a font given as tkinter has it is, in px: a size is in points, of
    which there are 72 to an inch, and a screen has 96 px to one."""
    given = font.split() if isinstance(font, str) else list(font)
    name, size = [*given, 10][:2]
    kind = " ".join(map(str, given[2:])).split()
    try:
        size = int(size)
    except ValueError:
        raise TclError(f'expected integer but got "{size}"') from None
    return {"name": str(name), "size": round(size * 4 / 3 if size > 0 else -size, 2), "bold": "bold" in kind, "italic": "italic" in kind}


def is_seen(item) -> bool:
    """Whether an item leaves any mark. turtle.py makes most of them before it has a use for them."""
    return bool(item.get("fill") or item.get("outline") or item.get("image"))


def _inside(x, y, corners) -> bool:
    """Whether a place is in the shape with these corners."""
    odd = False
    ax, ay = corners[-1]
    for bx, by in corners:
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            odd = not odd
        ax, ay = bx, by
    return odd


ruled = dict   # what the page is told of the numbers along its edges, which are the turtle's: dewcode_canvas sets it


class Canvas(Widget):
    """Tkinter's canvas, as far as turtle.py goes with it.

    An item is a dict that the page can have as it is: its kind (line, polygon,
    text or image), at (its corners, as x, y, x, y ...) and how it looks.
    """

    def __init__(self, master=None, **options):
        global canvas
        if canvas and not canvas.closed:
            raise NotImplementedError("dewcode has one canvas, and the turtle's own screen is on it")
        super().__init__(master, **options)
        self.root = self.winfo_toplevel()
        self.last = 0            # the number of the newest item
        self.begin()
        canvas = self

    def begin(self) -> None:
        """Start again with nothing on it, heard by nobody."""
        self.items = {}          # number -> item, the lowest first
        self.corners = 0         # in all of them
        self.fresh = True        # nothing of this drawing has been sent
        self.changed = {}        # what the page hasn't been sent: number -> 1 if it went to the top, -1 to the bottom, 0 if it stayed
        self.gone = []
        self.said = {}           # what it was last told of the canvas itself
        self.asleep = {}         # number -> the others made with it. See unseen()
        self.closed = False
        self.over = False        # the code has ended, and hears nothing more
        self.waited = False      # it has been in mainloop(),
        self.looping = False     # and is there now
        self.bound = {}          # (an item's number or None, what, which) -> the functions to call
        self.held = None         # the item under the mouse when its button went down
        self.listens = 0         # how often it has asked for the keyboard, with listen()
        self.timers = []         # [when, number, function]
        self.owed = False        # update() has been asked for, and the page not sent it yet
        self.sent = 0.0          # when it was last sent anything
        self.started = None      # when it was first,
        self.skipped = 0.0       # and how much waiting there would have been since, if nobody had been in a hurry
        self.whole = {}          # the items as they were then
        self.pictured = ""       # the picture of it under the code, as dewcode_canvas last made it
        self.options["bg"] = "white"
        self.root.forget()

    def close(self) -> None:
        """The window is shut: nothing can be done in it any more, but what was drawn is kept."""
        self.closed = True
        self.bound, self.timers = {}, []

    # ------------------------------------------------------------ items

    def _new(self, kind, at, **look) -> int:
        self.last = n = self.last + 1
        self.items[n] = {"kind": kind, "at": [], **look}
        self.changed[n] = 1
        self._put(n, at)
        return n

    def create_line(self, *at, fill="", width=1, **_):
        return self._new("line", at, fill=self._colour(fill), width=width)

    def create_polygon(self, at, fill="", outline="", width=1, **_):
        return self._new("polygon", at, fill=self._colour(fill), outline=self._colour(outline), width=width)

    def create_text(self, x, y, text="", anchor="s", fill="", font=("Arial", 8), **_):
        font = _font(font)
        lines = str(text).split("\n")
        return self._new("text", (x, y), lines=lines, anchor=anchor, fill=self._colour(fill), font=font, wide=max(round(page.width(line, font), 1) for line in lines))

    def create_image(self, x, y, image="", **_):
        n = self._new("image", (x, y), image=None)
        self.itemconfigure(n, image=image)
        return n

    def _put(self, n, at) -> None:
        item = self.items[n]
        self.corners += (len(at) - len(item["at"])) // 2
        item["at"] = [round(place, 3) + 0.0 for place in at]   # -0.0 is 0
        if self.corners > MOST and not self.over:
            raise RuntimeError(f"This drawing has {MOST:,} lines, as many as the canvas can hold. Is there a loop that never ends?")

    def _touched(self, n, to=0) -> None:
        """This item is to be sent. to: 1 when it has gone to the top, -1 to the bottom."""
        for one in self.asleep.get(n, ()):
            if self.asleep.pop(one, None):
                self.items[one] = self.items.pop(one)
                self.changed[one] = 1
        if to:
            self.changed.pop(n, None)   # so that the last to go to the top is the last the page is sent
            self.changed[n] = to
        else:
            self.changed.setdefault(n, 0)

    def coords(self, n, *at):
        item = self.items.get(n)
        if item is None:
            return []
        if not at:
            return item["at"]
        was = item["at"]
        self._put(n, at[0] if isinstance(at[0], (tuple, list)) else at)
        if item["at"] != was:
            self._touched(n)

    def itemconfigure(self, n, **look):
        item = self.items.get(n)
        if item is None:
            return
        for name, value in look.items():
            if name in ("fill", "outline"):
                value = self._colour(value)
            elif name == "image":
                value = {"data": value.data, "size": value.size} if isinstance(value, PhotoImage) and value.data else None
            if item.get(name) != value:
                item[name] = value
                self._touched(n)

    itemconfig = itemconfigure

    def tag_raise(self, n):
        item = self.items.pop(n, None)
        if item is None:
            return
        self.items[n] = item
        # turtle.py raises every turtle whenever any of them moves, and that
        # isn't to bring back one that nobody has used.
        if n not in self.asleep or item["kind"] == "line":
            self._touched(n, 1)

    def tag_lower(self, n):
        if n in self.items:
            self.items = {n: self.items.pop(n), **self.items}
            if n not in self.asleep:
                self._touched(n, -1)

    def delete(self, n):
        for one in list(self.items) if n == "all" else [n]:
            item = self.items.pop(one, None)
            if item:
                self.corners -= len(item["at"]) // 2
                self.gone.append(one)
                self.changed.pop(one, None)
                self.asleep.pop(one, None)

    @contextlib.contextmanager
    def unseen(self):
        """What is made in here isn't shown until some of it is used, and then all of it is."""
        first, changed, sent = self.last + 1, self.changed, self.said
        self.changed, self.sleeping = {}, True
        try:
            yield
        finally:
            made = tuple(n for n in range(first, self.last + 1) if n in self.items)
            self.changed, self.said, self.sleeping, self.gone = changed, sent, False, []
            self.asleep.update((n, made) for n in made)

    sleeping = False

    def find_all(self):
        return tuple(self.items)

    def type(self, n):
        return self.items[n]["kind"] if n in self.items else None

    def bbox(self, n):
        """How far an item goes: left, top, right, bottom."""
        item = self.items[n]
        xs, ys = item["at"][::2], item["at"][1::2]
        if item["kind"] == "text":
            left = xs[0] - item["wide"] * {"sw": 0, "s": 0.5, "se": 1}[item["anchor"]]
            return left, ys[0] - len(item["lines"]) * TALL * item["font"]["size"], left + item["wide"], ys[0]
        if item["kind"] == "image":
            wide, high = item["image"]["size"] if item["image"] else (0, 0)
            return xs[0] - wide / 2, ys[0] - high / 2, xs[0] + wide / 2, ys[0] + high / 2
        return min(xs), min(ys), max(xs), max(ys)

    @staticmethod
    def _colour(name) -> str:
        if name == "":
            return ""
        colour = colours.css(name)
        if colour is None:
            raise TclError(f'{"invalid" if str(name).startswith("#") else "unknown"} color name "{name}"')
        return colour

    def winfo_rgb(self, colour):
        self._colour(colour)   # turtle.py asks only whether there is such a colour

    def winfo_width(self):
        return (self.root.asked or (SCREEN[0] // 2, 0))[0]

    def winfo_height(self):
        return (self.root.asked or (0, SCREEN[1] * 3 // 4))[1]

    def canvasx(self, x):
        return x

    canvasy = canvasx

    # ------------------------------------------------------------ showing them

    def show(self) -> None:
        """Send the page what it hasn't seen."""
        self.owed = False
        if self.sleeping:
            return
        about = {"paper": self._colour(self.options["bg"]), "size": self.root.asked, "hears": self._hears(), "listens": self.listens, "waits": self.waited and not self.over, **ruled()}
        told = {name: value for name, value in about.items() if self.said.get(name) != value}
        if self.fresh and about["paper"] == "white" and not about["hears"] and not any(is_seen(self.items[n]) for n in self.changed):
            return   # nothing has been drawn yet
        if not (told or self.changed or self.gone):
            return
        now = page.now()
        self.started = self.started or now
        frame = {"at": round((now - self.started + self.skipped) * 1000), "items": [[n, to, self.items[n]] for n, to in self.changed.items()], **told}
        if self.gone:
            frame["gone"] = self.gone
        if self.fresh:
            frame["new"] = True
        self.fresh, self.changed, self.gone, self.said, self.sent = False, {}, [], about, now
        self.whole = dict(self.items)
        page.send(frame)

    update_idletasks = show

    def update(self) -> None:
        """tkinter's: show what there is, and let the code hear what has happened."""
        if self.sleeping:
            return
        self.owed = True
        if page.now() - self.sent >= APART:
            self.show()
        if (self.bound or self.timers) and not self.over:
            self._hear(0)

    def keep_up(self) -> None:
        """The code is about to wait: what it has asked to have shown is to be seen."""
        if self.owed:
            self.show()

    def after(self, ms, function=None):
        if function:
            self.timers.append((page.now() + ms / 1000, function))
        elif ms > 0 and not self.sleeping:
            if page.in_a_hurry():
                self.skipped += ms / 1000
                return
            self.keep_up()
            page.wait(ms)

    def after_idle(self, function):
        self.after(0, function)

    # ------------------------------------------------------------ keys, clicks and timers

    def bind(self, what, function=None, add=None):
        self.tag_bind(None, what, function, add)

    def tag_bind(self, n, what, function=None, add=None):
        for one in n if isinstance(n, list) else [n]:   # a shape of several parts is a list of them
            key = (one, *_what(what))
            self.bound[key] = [*(self.bound.get(key, ()) if add else ()), function]

    def unbind(self, what, _=None):
        self.tag_unbind(None, what)

    def tag_unbind(self, n, what):
        for one in n if isinstance(n, list) else [n]:
            self.bound.pop((one, *_what(what)), None)

    def focus_force(self):
        self.listens += 1

    def _hears(self) -> dict | None:
        """What the page is to tell the code of, rather than do itself."""
        if self.over or not self.bound:
            return None
        whats = {(what, which) for _, what, which in self.bound}
        keys = {which for what, which in whats if what in ("key", "keyup") and self.listens}
        return {"keys": "any" if None in keys else sorted(keys),
                "buttons": sorted({which for what, which in whats if what in ("down", "up", "drag")})}

    def mainloop(self) -> None:
        self.waited = self.looping = True
        while (self.bound or self.timers) and not self.closed:
            self.show()
            first = min((when for when, _ in self.timers), default=page.now() + 60)
            self._hear(max(0, first - page.now()) * 1000)
        self.looping = False
        self.show()

    def _hear(self, ms) -> None:
        """Call the functions that wait for what has happened, waiting up to this long for something to."""
        for what, x, y, which in self._events(ms):
            on = [None]
            if what in ("down", "up", "drag"):
                if what == "down":
                    self.held = self._under(x, y)
                on = [self.held, None] if self.held else [None]
            for n in on:
                for key in (which, None) if what == "key" else (which,):
                    for function in self.bound.get((n, what, key), ()):
                        function(Event(x, y))
                        if self.closed:
                            return
        now = page.now()
        due = sorted((timer for timer in self.timers if timer[0] <= now), key=lambda timer: timer[0])
        self.timers = [timer for timer in self.timers if timer[0] > now]
        for _, function in due:
            function()
            if self.closed:
                return

    def _events(self, ms) -> list:
        if not self.bound:
            if ms:
                page.wait(ms)
            return []
        events = page.events(ms)
        if events is None:
            raise RuntimeError(
                "Keys and clicks need this page to be isolated, and the browser has not allowed it. "
                "Reload the page once; if it still fails, this browser cannot tell your code of them."
            )
        return events

    def _under(self, x, y) -> int | None:
        """The item that is waiting for a click and is under this place, the highest if there are several."""
        waiting = {n for n, what, _ in self.bound if what in ("down", "up", "drag")}
        for n in reversed(self.items):
            if n not in waiting:
                continue
            at = self.items[n]["at"]
            if self.items[n]["kind"] == "polygon":
                if _inside(x, y, list(zip(at[::2], at[1::2], strict=True))):
                    return n
            else:
                left, top, right, bottom = self.bbox(n)
                if left <= x <= right and top <= y <= bottom:
                    return n
        return None
