"""The window matplotlib opens, for a page that has none.

matplotlib draws a chart, and leaves how it comes to be seen to a "backend":
one for each kind of window there is. This is one for dewcode. A chart that is
finished is a picture under the code that made it, as in Jupyter. One that
changes while the code runs, as with plt.pause() or an animation, plays on the
page's canvas (app/canvaspane.js), and is a picture under the code at the end.

Nothing here is read before matplotlib is there (dewcode_runtime.py). How the
code waits, and what is sent to the page, are the turtle's too: window.page
(dewcode_window.py).
"""

from __future__ import annotations

import base64
import io
import itertools
import math
import struct
import sys
import weakref

import dewcode_runtime as runtime
import dewcode_window as window
from matplotlib import cbook, is_interactive
from matplotlib._pylab_helpers import Gcf
from matplotlib.backend_bases import CloseEvent, FigureManagerBase, TimerBase
from matplotlib.backends.backend_agg import FigureCanvasAgg
from PIL import Image

INCH = 110     # px on the page for each inch of a chart
SHARP = 2      # and how many dots to a px, for screens that have as many, and for looking closer
SELDOM = 0.4   # seconds from one picture to the next, at least, where the code isn't to wait
BLINK = 0.03   # and in a plt.pause() shorter than this nobody sees one of them
LONG = 1.0     # seconds waited at a time, where nothing says for how long

# A program written elsewhere can ask for a kind of window by its name, as in
# matplotlib.use("TkAgg"). Whichever it is, this is the one there is.
cbook._backend_module_name = lambda name: __name__

_on = None        # the figure's canvas that the page's shows, and
_since = 0.0      # when it began to
_sent = 0.0       # when the last picture went, and
_took = 0.0       # how long it took to draw
_playing = False  # plt.show() is at work, or was when Stop was pressed


class Timer(TimerBase):
    """matplotlib's own timers do nothing until a window makes them go off."""

    due = None   # when it next does, if it is running

    def _timer_start(self):
        self.due = window.page.now() + self.interval / 1000
        for animation in self.animations():
            animation._repeat = False   # see FigureCanvas.play()

    def _timer_stop(self):
        self.due = None

    def animations(self) -> list:
        kind = getattr(sys.modules.get("matplotlib.animation"), "TimedAnimation", ())
        owners = [getattr(function, "__self__", None) for function, *_ in self.callbacks]
        return [owner for owner in owners if isinstance(owner, kind)]

    def endless(self) -> bool:
        """Whether nothing but Stop will end it, so far as anyone can tell."""
        animations = self.animations()
        return not animations or any(getattr(one, "_iter_gen", None) is itertools.count for one in animations)

    def go_off(self) -> None:
        was = self.due
        self._on_timer()
        if self.due is None:
            return
        self.due = None if self.single_shot else max(window.page.now(), was + self.interval / 1000)


class FigureManager(FigureManagerBase):
    @classmethod
    def pyplot_show(cls, *, block=None):
        """plt.show(). It waits for the windows to be shut, but where the code
        says it is not to, with block=False or plt.ion()."""
        if block or (block is None and not is_interactive()):
            runtime.show_figures()
            return
        for manager in Gcf.get_all_fig_managers():
            manager.canvas.open = True

    def destroy(self):
        CloseEvent("close_event", self.canvas)._process()   # which ends an animation


class FigureCanvas(FigureCanvasAgg):
    """A figure, and what of it the page has still to see."""

    manager_class = FigureManager
    _timer_cls = Timer

    def __init__(self, figure=None):
        super().__init__(figure)
        self.timers = weakref.WeakSet()
        self.open = False      # it is to be seen while the code goes on,
        self.played = False    # and has been
        self.undrawn = False   # it has changed since it was last drawn,
        self.owed = False      # or since it was last seen
        self.waits = False     # nothing but Stop will end it

    def new_timer(self, interval=None, callbacks=None):
        timer = super().new_timer(interval, callbacks)
        self.timers.add(timer)
        return timer

    def draw(self):
        self.undrawn = False
        super().draw()
        self.owed = True

    def draw_idle(self, *args, **kwargs):
        self.undrawn = self.owed = True

    def blit(self, bbox=None):   # an animation has drawn over the part that moves
        self.owed = True

    def start_event_loop(self, timeout=0):
        """What plt.pause() waits in: the chart is seen, and its timers go off."""
        self._looping = True
        self.sharpen()
        self.live(lambda: self._looping, timeout if timeout > 0 else math.inf, late=0 < timeout < BLINK)
        self._looping = False

    def flush_events(self):
        self.be_seen()

    def play(self) -> None:
        """Have what the figure is to do be seen: its animations, and its timers.

        An animation begins again when it ends, until its window is shut. In a
        notebook the next cell waits for that, so here it ends, and the canvas
        can play it again."""
        global _playing
        if window.page.unseen():
            return
        if "matplotlib.animation" in sys.modules:
            self.sharpen()
            self.draw()   # which is what an animation waits for
        if not self.running():
            return
        _playing = True
        self.live(self.running)
        _playing = False

    def sharpen(self) -> None:
        # Not for code that paints on the canvas itself: what it has kept of
        # the canvas would no longer fit.
        if self._set_device_pixel_ratio(SHARP):
            self.undrawn = self.owed = True

    def running(self) -> list:
        return [timer for timer in self.timers if timer.due is not None]

    def live(self, going, seconds=math.inf, late=False) -> None:
        """Let time pass, for this long or while going() is so. late: there is
        less of it than drawing takes."""
        page = window.page
        until = page.now() + seconds
        while going():
            timers = self.running()
            due = min([until, *(timer.due for timer in timers)])
            endless = any(timer.endless() for timer in timers)
            self.waits = endless and until == math.inf
            self.be_seen(late=late or due < page.now())
            wait = due - page.now()
            if page.in_a_hurry() and due < math.inf and not endless:
                until -= max(0, wait)
                for timer in timers:
                    timer.due -= max(0, wait)
            elif wait > 0:
                page.wait(min(wait, LONG) * 1000)
                if wait > LONG:
                    continue
            if page.now() >= until:
                return
            for timer in timers:
                if timer.due is not None and timer.due <= page.now():
                    timer.go_off()

    def be_seen(self, late=False, last=False) -> None:
        """Send the page a picture, if there is something new. Drawing one takes
        longer than most of what a program does in between. So where time is
        short no more than half of it goes on that, and some are left out: what
        is seen then keeps up with the code."""
        global _on, _since, _sent, _took
        page = window.page
        if not self.owed or page.unseen():
            return
        hurried = page.in_a_hurry()
        least = 0 if last or _on is not self else SELDOM if hurried else _took if late else 0
        began = page.now()
        if began - _sent < least:
            return
        if self.undrawn:
            self.draw()
        self.owed = False
        self.played = True
        wide, high = self.get_width_height(physical=True)
        paint = io.BytesIO()
        dots = Image.frombuffer("RGBA", (wide, high), self.buffer_rgba(), "raw", "RGBA", 0, 1).convert("RGB")
        dots.save(paint, "PNG", compress_level=1, compress_type=3)   # the quickest there is
        size = self.get_width_height()
        image = {"data": f"data:image/png;base64,{base64.b64encode(paint.getvalue()).decode()}", "size": size}
        frame = {"items": [[1, 0, {"kind": "image", "at": [0, 0], "image": image}]], "picture": True, "waits": self.waits}
        now = page.now()
        if _on is not self:
            _on, _since = self, now
            frame |= {"new": True, "size": size, "paper": "white"}
        if hurried:
            frame["hurried"] = True
        _sent, _took = now, now - began
        page.send({"at": round((now - _since) * 1000), **frame})


# ---------------------------------------------------------------- what dewcode_runtime asks for

def begin() -> None:
    """Code is about to run, and what it plays is new."""
    global _on, _playing
    _on, _playing = None, False


def keep_up() -> None:
    """The code is about to wait: a chart it has open is to be seen as it is."""
    manager = Gcf.get_active()
    canvas = manager and manager.canvas
    if isinstance(canvas, FigureCanvas) and (canvas.open or is_interactive()):
        if canvas.figure.stale:
            canvas.draw_idle()
        canvas.be_seen()


def stopped_as_it_played() -> bool:
    """Whether what has just stopped was in plt.show(), as if its window had been shut."""
    return _playing


def figures(play: bool):
    """Every figure that is open, one after another: the figure, and whether it
    has been on the canvas. play: what is to move in it does, first."""
    for manager in Gcf.get_all_fig_managers():
        canvas = manager.canvas
        ours = isinstance(canvas, FigureCanvas)
        if play and ours:
            canvas.play()
        if ours and canvas.played:
            canvas.be_seen(last=True)
        yield canvas.figure, ours and canvas.played


def close() -> None:
    Gcf.destroy_all()


def picture_of(figure) -> tuple[str, dict]:
    """A figure as a PNG, with nothing round it, and how large to show it, in px."""
    paint = io.BytesIO()
    figure.savefig(paint, format="png", dpi=INCH * SHARP, bbox_inches="tight")
    png = paint.getvalue()
    wide, high = struct.unpack(">II", png[16:24])
    return base64.b64encode(png).decode(), {"width": round(wide / SHARP), "height": round(high / SHARP)}
