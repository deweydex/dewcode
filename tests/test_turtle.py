"""The turtle: Python's own, on a window that is dewcode's (dewcode_window.py).
That the window does what tkinter's does, what a cell's drawing holds, and the
picture kept of it. In ordinary Python, with no browser."""

import hashlib
import json
import random
import re
import sys
import time
import tracemalloc
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "python"))
import dewcode_canvas as canvas  # noqa: E402
import dewcode_colours as colours  # noqa: E402
import dewcode_runtime as runtime  # noqa: E402
import dewcode_window as window  # noqa: E402
from test_runtime import py as python  # noqa: E402, F401

# What Python's real window had on it (tools/ask_tkinter.py).
TKINTERS = json.loads((ROOT / "tests" / "tkinters_answers.json").read_text(encoding="utf-8"))


class Reader(window.Page):
    """Someone at the page, whose time is counted and not waited for. does is
    what they do, each at its time in ms: (500, "key", 0, 0, "ArrowUp")."""

    def __init__(self):
        self.ms, self.does, self.hurries, self.stops_at = 1000, [], False, 90_000

    def now(self):
        self.ms += 0.001   # even looking takes a while
        return self.ms / 1000

    def wait(self, ms):
        self.ms += ms
        if self.ms > self.stops_at:   # they press Stop
            raise KeyboardInterrupt

    def events(self, ms):
        if self.does and self.does[0][0] <= self.ms + ms:
            self.ms = max(self.ms, self.does[0][0])
            return [list(self.does.pop(0)[1:])]
        self.wait(ms)
        return []

    def in_a_hurry(self):
        return self.hurries


@pytest.fixture
def py(python, monkeypatch):   # noqa: F811
    python.reader = Reader()
    python.reader.send = window.page.send
    monkeypatch.setattr(window, "page", python.reader)
    canvas.forget()
    yield python
    canvas.forget()


def shell(py, code):
    return py.run(code, lambda code, _: runtime.run_cell(code, "<shell 1>"))


def on_canvas(kind=None):
    """What is on the canvas and can be seen, the lowest first."""
    return [item for n, item in window.canvas.items.items() if n not in window.canvas.asleep and window.is_seen(item) and kind in (None, item["kind"])]


def corners(item):
    """An item's corners as the turtle counts them, up being more."""
    return [(x, -y + 0.0) for x, y in zip(item["at"][::2], item["at"][1::2], strict=True)]


def picture(py):
    [shown] = py.shown
    return ET.fromstring(shown["image/svg+xml"]), shown["text/plain"]


def inside(svg, tag):
    return [e for e in svg if e.tag.endswith("}" + tag)]


# ---------------------------------------------------------------- the window is as tkinter's is

@pytest.mark.parametrize("name", TKINTERS["programs"])
def test_the_canvas_holds_what_tkinters_does(py, name):
    program = TKINTERS["programs"][name]
    assert py.run(program["code"] + "\nsaid = repr(globals().get('said'))"), py.error
    assert runtime.user_ns["said"] == program["said"]
    # CSS has names of its own for some colours, which tkinter gave a number for.
    named = {colours.css(name): number for name, number in TKINTERS["colours"].items()}
    assert named[colours.css(window.canvas.cget("bg"))] == program["paper"]
    items = list(window.canvas.items.values())
    assert [item["kind"] for item in items] == [item["kind"] for item in program["items"]]
    for item, theirs in zip(items, program["items"], strict=True):
        assert item["at"] == pytest.approx(theirs["at"], abs=0.02), theirs
        for part in ("fill", "outline"):
            if part in theirs:
                assert named.get(item[part], item[part]) == theirs[part], theirs
        if "width" in theirs:
            assert item["width"] == theirs["width"]
        if theirs["kind"] == "text":
            assert ("\n".join(item["lines"]), item["anchor"]) == (theirs["text"], theirs["anchor"])


def test_turtle_py_is_pythons_own():
    """From Python 3.13.18. Its licence asks that a changed one says so, and a changed one could draw something else."""
    file = (ROOT / "python" / "stdlib" / "turtle.py").read_bytes()
    assert hashlib.sha256(file).hexdigest() == "0c60d423a1da8856751644094dd26bcd682f3e5ce05577325558865d21067796"


def test_the_colours_are_tkinters():
    for name, number in TKINTERS["colours"].items():
        assert colours.css(name) in (number, name.replace(" ", "").lower()), name
    assert [colours.css(name) for name in ("#fc0", "#ffcc00", "#fffcccc00000")] == ["#ffcc00"] * 3
    assert [colours.css(name) for name in ("blurple", "#12", "#12345", "red5", "gray101", "gray007", "", "#ggg")] == [None] * 8


def test_keys_have_tkinters_names(py):
    assert py.run("from turtle import *\nfor name in ('Up', 'space', 'Return', 'a', 'A', '7', 'period', 'F5', 'Shift_L'):\n    onkey(print, name)\nlisten()\nupdate()")
    assert py.told("draw")[0]["hears"]["keys"] == [" ", ".", "7", "A", "ArrowUp", "Enter", "F5", "Shift", "a"]
    for wrong in ("up", "Esc", ".", "left"):
        py.run(f"from turtle import *\nonkey(print, {wrong!r})")
        assert py.error["text"].endswith(f'TclError: bad event type or keysym "{wrong}"') and "capital" in py.error["hint"], py.error


def test_what_only_a_window_could_do_is_let_be_and_the_rest_says_so(py):
    assert py.run("import turtle\nscreen = turtle.Screen()\nscreen.getcanvas().winfo_toplevel().attributes('-topmost', True)\nscreen._root.resizable(False, False)"), py.error
    py.run("import turtle\nturtle.getcanvas().create_oval(1, 2, 3, 4)")
    assert "dewcode draws on the page, with no window of tkinter's" in py.error["text"]
    py.run("import turtle\nturtle.getcanvas().bind('<Motion>', print)")
    assert "it hears keys, clicks and drags" in py.error["text"]


def test_tkinter_itself_is_no_more_here_than_it_was(py):
    was = sys.modules.get("tkinter")
    py.run("import turtle")
    assert sys.modules.get("tkinter") is was


# ---------------------------------------------------------------- a cell's drawing

def test_a_cell_draws_as_the_turtle_goes_and_keeps_one_picture(py):
    assert py.run("from turtle import *\nfor side in range(4):\n    forward(100)\n    left(90)")
    frames = py.told("draw")
    assert [frame.get("new", False) for frame in frames] == [True] + [False] * (len(frames) - 1)
    times = [frame["at"] for frame in frames]
    assert times == sorted(times) and 800 < times[-1] < 1600 and len(frames) > 60, "a step at a time, 10 ms from one to the next"
    svg, words = picture(py)
    assert words == "A turtle drawing: 4 lines"
    line, turtle = inside(svg, "path")
    assert line.get("d") == "M0 0L100 0L100 -100L0 -100L0 0" and turtle.get("fill") == "black"
    assert py.told("display")[0]["drawing"] is True
    # A name brought in is not one the student made.
    assert "forward" not in [v["name"] for v in json.loads(runtime.variables())]


def test_a_cell_run_again_draws_the_same_picture(py):
    code = "from turtle import *\nforward(50)\ncolor('red')\npensize(5)\nleft(30)\nforward(50)\nshape('turtle')\nspeed(9)"
    py.run(code)
    first, frames = py.shown, len(py.told("draw"))
    py.run(code)
    assert py.shown == first and len(py.told("draw")) == frames
    # And when the code before it went wrong half way, or changed how everything is measured.
    py.run("from turtle import *\ntracer(0)\nbgcolor('navy')\nsetup(300, 300)\nsetworldcoordinates(0, 0, 1, 1)\nforward(1)\nbegin_fill()\nleft(9)\n1 / 0")
    assert len(py.shown) == 1 and py.error["ename"] == "ZeroDivisionError"
    py.run(code)
    assert py.shown == first and len(py.told("draw")) == frames


def test_a_turtle_made_in_one_cell_draws_in_the_next_with_its_own_pen(py):
    py.run("import turtle\nturtle.colormode(255)\npip = turtle.Turtle(shape='circle')\nold = turtle.Turtle()\npip.color(0, 128, 128)\npip.shapesize(2)\npip.penup()\npip.forward(30)\npip.legs = 4")
    py.run("pip.left(90)\npip.forward(100)\npip.undo()\npip.forward(100)")
    [line], [shape] = on_canvas("line"), [i for i in on_canvas("polygon") if i["fill"]]
    assert corners(line) == [(0, 0), (0, 100)] and line["fill"] == shape["fill"] == "#008080", "and the other turtle, which did nothing, isn't there"
    assert runtime.user_ns["pip"].shapesize() == (2, 2, 1) and runtime.user_ns["pip"].legs == 4
    assert next(v for v in json.loads(runtime.variables()) if v["name"] == "pip")["value"] == "at (0, 100), facing 90"
    # tracer() has every turtle drawn afresh, and still that isn't using them.
    py.run("import turtle\nturtle.tracer(0)\npip.dot(10)\nturtle.update()\nturtle.colormode()")
    assert len([i for i in on_canvas("polygon") if i["fill"]]) == 1 and py.shown[-1]["text/plain"] == "255"
    py.run("2 + 2")     # nothing of a turtle's in it, so no drawing
    assert py.told("draw") == [] and [d["text/plain"] for d in py.shown] == ["4"]


def test_turtles_nobody_has_a_name_for_are_let_go(py):
    for _ in range(3):
        py.run("import turtle\nfor n in range(5):\n    turtle.Turtle().forward(n)\nhow_many = len(turtle.turtles())")
        assert runtime.user_ns["how_many"] == 5


def test_a_line_of_the_shell_goes_on_with_the_drawing(py):
    py.run("from turtle import *\nforward(100)")
    shell(py, "left(90)")
    shell(py, "forward(100)")
    assert not any("new" in frame for frame in py.told("draw"))
    assert picture(py)[1] == "A turtle drawing: 2 lines"
    shell(py, "position()")
    assert [d["text/plain"] for d in py.shown] == ["(100.00,100.00)"]   # and no picture again
    shell(py, "undo()")
    assert picture(py)[1] == "A turtle drawing: 1 line"


def test_a_file_starts_with_a_new_turtle_module(py):
    code = "import turtle\nassert turtle.colormode() == 1.0\nturtle.colormode(255)\nturtle.mode('logo')\nturtle.forward(10)"
    for _ in range(2):
        assert py.run(code, runtime.run_file), py.error


def test_a_students_own_turtle_py_is_the_one_used(py, tmp_path, monkeypatch):
    monkeypatch.setattr(runtime.modules, "_work", str(tmp_path))
    (tmp_path / "turtle.py").write_text("legs = 4")
    assert py.run("import turtle\nturtle.legs", runtime.run_file)
    (tmp_path / "turtle.py").unlink()
    # And a file of theirs named as one of Python's is not read in its place.
    (tmp_path / "copy.py").write_text("1 / 0")
    assert py.run("import turtle\nturtle.forward(1)", runtime.run_file), py.error


def test_the_picture_has_what_can_be_seen_the_lowest_first(py):
    py.run("from turtle import *\nhideturtle()\ncolor('black', 'gold')\nbegin_fill()\nfor side in range(3):\n    forward(90)\n    left(120)\nend_fill()\ndot(9, 'red')")
    svg, words = picture(py)
    assert [(e.tag.split("}")[1], e.get("fill")) for e in svg] == [("rect", "white"), ("path", "gold"), ("path", "none"), ("circle", "red")]
    assert words == "A turtle drawing: 3 lines, 1 dot, 1 filled shape" and svg[1].get("fill-rule") == "evenodd"
    py.run("from turtle import *\nann, ben = Turtle(), Turtle()\nann.forward(9)\nben.dot(5)\nann.clear()\nben.write('Ben & <co>')\nstamped = ben.stamp()")
    svg, words = picture(py)
    assert words == "A turtle drawing: 1 dot, 1 stamp, 1 piece of writing" and inside(svg, "text")[0].text == "Ben & <co>"
    # A line that bends a little at each step is one line.
    py.run("from turtle import *\ncircle(20)\npenup()\nforward(90)\npendown()\nfor side in range(3):\n    forward(9)\n    left(120)")
    assert picture(py)[1] == "A turtle drawing: 4 lines"


def test_the_picture_is_as_large_as_the_drawing_or_the_size_asked_for(py):
    def size(code):
        py.run("from turtle import *\nhideturtle()\n" + code)
        svg = picture(py)[0]
        return [int(svg.get("width")), int(svg.get("height"))], svg.get("viewBox")
    assert size("forward(100)") == ([125, 25], "-12.5 -12.5 125 25")
    assert size("forward(3576)") == ([360, 2], "-12.5 -12.5 3601 25")
    assert size("setup(400, 200)\nforward(3000)") == ([360, 180], "-200 -100 400 200")
    assert size("bgcolor('navy')\ntitle('Night')\ndot(100)")[0] == [124, 124]
    assert py.shown[0]["text/plain"].startswith("Night. ") and 'fill="navy"' in py.shown[0]["image/svg+xml"]
    # From one number to another, as the code has it: the picture is all of that and no more.
    assert size("setworldcoordinates(0, -1, 360, 1)\ngoto(180, 1)\ngoto(900, 0)") == ([360, 360], "0 -340 680 680")
    assert [frame["steps"] for frame in py.told("draw") if "steps" in frame][-1] == pytest.approx([680 / 360, 340])


def test_the_numbers_along_the_edges_are_the_turtles_from_the_first_cell_on(py):
    py.run("from turtle import *\nsetworldcoordinates(0, 0, 10, 10)\ngoto(5, 5)")
    told = [frame for frame in py.told("draw") if "steps" in frame][-1]
    left, top, right, bottom = told["world"]
    assert told["steps"] == pytest.approx([(right - left) / 10, (bottom - top) / 10])
    py.run("from turtle import *\nforward(5)")
    assert (py.told("draw")[0]["steps"], py.told("draw")[0].get("world")) == ([1, 1], None)


def test_a_picture_file_can_be_the_background_or_a_shape(py, tmp_path):
    gif = b"GIF89a\x02\x00\x03\x00\x80\x00\x00\xff\xff\xff\x00\x00\x00,\x00\x00\x00\x00\x02\x00\x03\x00\x00\x02\x03D\x02\x05\x00;"
    (tmp_path / "fox.gif").write_bytes(gif)
    assert py.run("from turtle import *\nbgpic('fox.gif')\nregister_shape('fox.gif')\nshape('fox.gif')\nforward(10)"), py.error
    svg, words = picture(py)
    assert [(e.get("x"), e.get("width"), e.get("height")) for e in inside(svg, "image")] == [("-1", "2", "3"), ("9", "2", "3")]
    assert words == "A turtle drawing: 1 line, 1 picture" and svg[1].tag.endswith("image"), "the background is the lowest"
    py.run("from turtle import *\nbgpic('wolf.gif')")
    assert "couldn't open \"wolf.gif\": no such file" in py.error["text"]


def test_a_long_drawing_can_be_undone_without_a_copy_of_it_kept_for_each_step(py):
    steps = "from turtle import *\nhideturtle()\ntracer(0)\nfor step in range({}):\n    pencolor('red' if step % 2 else 'navy')\n    forward(9)\n    left(7)"
    tracemalloc.start()
    try:
        assert py.run(steps.format(4_000)), py.error
        kept = tracemalloc.get_traced_memory()[0]
    finally:
        tracemalloc.stop()
    assert kept < 10_000_000   # where a thousand copies of 4,000 lines are 32 MB alone
    assert py.run(steps.format(200) + "\nfor step in range(3 * 150):\n    undo()"), py.error
    undone = [item["at"] for item in on_canvas("line")]
    assert py.run(steps.format(50)), py.error
    assert undone == [item["at"] for item in on_canvas("line")] and len(undone) == 50


def test_a_game_that_is_stopped_keeps_the_last_whole_picture(py):
    game = "from turtle import *\nhideturtle()\ntracer(0)\nonkey(print, 'a')\nlisten()\nclear()\ndot(9)\nforward(5)\nupdate()\nclear()\nforward(5)\nraise KeyboardInterrupt"
    assert not py.run(game)
    assert picture(py)[1] == "A turtle drawing: 1 line, 1 dot"
    whole, end = py.told("draw")[-2:]
    assert [item["kind"] for _, _, item in whole["items"]].count("line") >= 1 and whole["hears"]["keys"]
    assert end["items"] == [] and "gone" not in end and end["hears"] is None   # and the page hears that it is over
    # What it was half way through is still there for the shell to go on with.
    shell(py, "update()")
    assert picture(py)[1] == "A turtle drawing: 1 line"


def test_a_slider_draws_afresh_each_time_it_moves_and_at_once(py, monkeypatch):
    monkeypatch.setattr(py.reader, "in_a_hurry", lambda: runtime.widgets.current_target() is not None)
    py.run("from ipywidgets import interact\nfrom turtle import *\ndot(3)\ndef star(points=5):\n    for point in range(points):\n        forward(80)\n        right(180 - 180 / points)\ninteract(star, points=(3, 9, 2))")
    assert [d["data"]["text/plain"] for d in py.told("display") if "drawing" in d] == ["A turtle drawing: 1 dot", "A turtle drawing: 5 lines"]
    widget = py.told("display")[-1]["widget"]
    py.sent.clear()
    waited = py.reader.ms
    assert runtime.call_widget(widget, '{"points": 7}')
    assert picture(py)[1] == "A turtle drawing: 7 lines" and all(frame["widget"] == widget for frame in py.told("draw"))
    assert py.reader.ms - waited < 1


def test_a_colour_it_does_not_know_is_explained(py):
    py.run("from turtle import color\ncolor('blurple')")
    assert py.error["text"].endswith("TurtleGraphicsError: bad color string: blurple") and "doesn't know that colour" in py.error["hint"]
    assert "turtle.py" not in py.error["text"]


# ---------------------------------------------------------------- time, and what the reader does

def test_what_is_printed_and_asked_comes_in_step_with_the_turtle(py):
    py.typed = ["Sam", "lots", "40", "7"]
    py.run("from turtle import *\nimport sys\nforward(5)\nname = textinput('Hello', 'Your name?')\nforward(5)\nsides = numinput('Shape', 'How many sides?', maxval=9)")
    kinds = [kind for kind, _ in py.sent]
    asked = kinds.index("input")
    assert "draw" in kinds[:asked] and "draw" in kinds[asked:] and runtime.user_ns["sides"] == 7.0
    assert py.told("input")[0]["prompt"].strip() == "Your name?"


def test_the_pace_is_pythons_and_nobody_waits_for_a_turtle_that_nobody_sees(py):
    def takes(code):
        began = py.reader.ms
        py.run("from turtle import *\n" + code)
        return py.reader.ms - began, len(py.told("draw"))
    slow, quick = takes("speed('slowest')\nforward(100)"), takes("speed('fast')\nforward(100)")
    assert slow[0] > 5 * quick[0] > 0 and slow[1] > 5 * quick[1]
    # With tracer(0) each update() is one frame, and one that is forgotten at the end is made up for.
    assert takes("tracer(0)\nfor turn in range(3):\n    clear()\n    circle(50)\n    update()\n    ontimer(print, 0)\n    getcanvas().after(20)\nleft(90)\nforward(10)")[1] == 4
    assert picture(py)[1] == "A turtle drawing: 2 lines"
    at = py.told("draw")[-1]["at"]
    py.reader.hurries = True
    assert takes("speed('slowest')\nforward(100)")[0] < 1
    assert py.told("draw")[-1]["at"] == pytest.approx(slow[0], abs=20) and at < 100, "it can be played again as it would have been"


STEER = "from turtle import *\nspeed(0)\ndef go():\n    forward(20)\ndef turn():\n    left(90)\nonkey(go, 'Up')\nonkeypress(turn, 'Left')\nlisten()\ndone()"


def test_code_hears_keys_until_it_is_stopped(py):
    up = [("key", 0, 0, "ArrowUp"), ("keyup", 0, 0, "ArrowUp")]
    py.reader.does = [(1000 * n, *event) for n, event in enumerate([*up, *up, ("key", 0, 0, "ArrowLeft"), ("key", 0, 0, "x"), *up], 1)]
    assert py.run(STEER) and py.told("error") == [], "Stop is how it ends, and nothing has gone wrong"
    assert corners(on_canvas("line")[0]) == [(0, 0), (20, 0), (40, 0), (40, 20)]
    heard = [frame["hears"] for frame in py.told("draw") if "hears" in frame]
    assert heard[-2] == {"keys": ["ArrowLeft", "ArrowUp"], "buttons": []} and heard[-1] is None, "and then the page has its keys again"
    assert [frame["waits"] for frame in py.told("draw") if "waits" in frame] == [False, True, False]
    assert picture(py)[1] == "A turtle drawing: 2 lines"


def test_only_code_that_listens_ends_well_with_stop(py):
    for code in ("while True:\n    left(1)", "onkey(bye, 'q')\nlisten()\nontimer(bye, 5)\ndone()\nwhile True:\n    getcanvas().after(10)"):
        py.reader.stops_at = py.reader.ms + 1000
        assert not py.run("from turtle import *\n" + code)
        assert py.error["text"].startswith("Stopped")
    py.reader.stops_at = py.reader.ms + 1000
    py.run("from turtle import *\nontimer(lambda: forward('far'), 5)\ndone()")
    assert py.error["ename"] == "TypeError", "and what goes wrong while it listens is told"


def test_a_click_goes_to_the_turtle_under_it_and_to_the_screen(py):
    py.reader.does = [(1100, "down", 5, 0, 1), (1200, "drag", 60, -40, 1), (1300, "up", 60, -40, 1), (1400, "down", 5, 0, 1), (1500, "down", 5, 0, 3), (1600, "down", 60, -40, 1)]
    py.reader.stops_at = 3000
    py.run("from turtle import *\nshape('circle')\nspeed(0)\npenup()\nheard = []\nondrag(goto)\nonclick(lambda x, y: heard.append(('turtle', x, y)))\nonscreenclick(lambda x, y: heard.append((x, y)))\ndone()")
    assert runtime.user_ns["heard"] == [("turtle", 5, 0), (5, 0), (5, 0), ("turtle", 60, 40), (60, 40)]


def test_timers_go_off_in_their_order_and_the_code_ends_with_the_last(py):
    began = py.reader.ms
    assert py.run("from turtle import *\nsaid = []\nontimer(lambda: said.append('late'), 900)\nontimer(lambda: (said.append('soon'), ontimer(lambda: said.append('then'), 100)), 300)\ndone()\nsaid.append('over')")
    assert runtime.user_ns["said"] == ["soon", "then", "late", "over"] and py.reader.ms - began >= 900
    # One that sets itself again leaves room for the keys.
    py.reader.does = [(py.reader.ms + 50, "key", 0, 0, "q")]
    assert py.run("from turtle import *\ndef again():\n    ontimer(again, 0)\nagain()\nonkeypress(bye, 'q')\nlisten()\ndone()\nover = 1")


def test_with_nothing_to_wait_for_the_code_is_done(py):
    for last in ("done()", "mainloop()", "exitonclick()", "Screen().exitonclick()", "bye()"):
        assert py.run(f"from turtle import *\nforward(50)\n{last}"), last
        assert picture(py)[1] == "A turtle drawing: 1 line" and py.told("note") == []
    # exitonclick() listens too, where there is something to hear.
    py.reader.does = [(py.reader.ms + 5000, "keyup", 0, 0, "ArrowUp"), (py.reader.ms + 6000, "down", 0, 0, 1)]
    assert py.run("from turtle import *\nonkey(lambda: forward(9), 'Up')\nlisten()\nexitonclick()")
    assert picture(py)[1] == "A turtle drawing: 1 line"


def test_code_that_asks_to_hear_and_then_ends_is_told_what_is_missing(py):
    py.run(STEER.removesuffix("\ndone()"))
    assert "turtle.done()" in py.told("note")[0]["text"]
    shell(py, "listen()")
    assert py.told("note") == []


def test_a_browser_that_can_not_tell_of_keys_is_said_to_be_one(py, monkeypatch):
    monkeypatch.setattr(py.reader, "events", lambda ms: None)
    py.run(STEER)
    assert "Reload the page once" in py.error["text"]


def first_examples():
    """What there is to try on a first visit, each as it opens and with the
    number the page suggests."""
    text = (ROOT / "app" / "firstexamples.js").read_text(encoding="utf-8")
    for name, change, to, code in re.findall(r'name: "(.+?)", change: "(.+?)", to: "(.+?)",.*?code: `(.*?[^\\])`,\n', text, re.S):
        code = re.sub(r"\\([\\`$])", r"\1", code)
        for number in (change, to):
            yield pytest.param(name, code.replace(f" = {change}\n", f" = {number}\n", 1), id=f"{name} {number}")


@pytest.mark.parametrize(("name", "code"), list(first_examples()))
def test_what_there_is_to_try_first_ends_by_itself_with_nothing_wrong(py, monkeypatch, name, code):
    monkeypatch.setattr(time, "sleep", lambda seconds: py.reader.wait(seconds * 1000))
    random.seed(1)
    began = py.reader.ms
    ended = py.run(code)
    if name == "Marble":   # which falls until Stop
        assert not ended and py.error["text"].startswith("Stopped")
    else:
        assert ended, py.error["text"]
        assert 3_000 < py.reader.ms - began < 60_000, "slow enough to follow, and over before anyone tires of it"
    assert len(on_canvas()) > 5
