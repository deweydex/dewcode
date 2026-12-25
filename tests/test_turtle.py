"""The turtle: that it walks as Python's own does, what each cell's drawing
holds, and the picture kept of it. In ordinary Python, with no browser."""

import importlib.util
import json
import math
import random
import re
import sys
import sysconfig
import types
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "python"))
import dewcode_canvas as canvas  # noqa: E402
import dewcode_runtime as runtime  # noqa: E402
from test_runtime import py  # noqa: E402, F401


def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def ours():
    canvas.begin()
    return load(ROOT / "python" / "turtle.py", "our_turtle")


@pytest.fixture(scope="module")
def pythons():
    """Python's own turtle, which only needs tkinter to be there for its window."""
    path = Path(sysconfig.get_paths()["stdlib"]) / "turtle.py"
    if not path.exists():
        pytest.skip("this Python came without its turtle")
    had = {name: sys.modules.get(name) for name in ("tkinter", "tkinter.simpledialog")}
    tk, dialog = types.ModuleType("tkinter"), types.ModuleType("tkinter.simpledialog")
    for name in ("Frame", "Canvas", "Tk", "Pack", "Grid", "Place"):
        setattr(tk, name, type(name, (), {}))
    tk.simpledialog, tk.mainloop = dialog, None
    sys.modules.update({"tkinter": tk, "tkinter.simpledialog": dialog})
    try:
        yield load(path, "pythons_turtle")
    finally:
        for name, module in had.items():
            sys.modules.pop(name) if module is None else sys.modules.update({name: module})


# ---------------------------------------------------------------- the same as Python's

def walk(rng):
    """A few dozen things a student might ask, any after any other."""
    far, turn = (lambda: rng.choice([rng.randint(-200, 200), rng.uniform(-99, 99)])), (lambda: rng.choice([90, 60, 144, -45, rng.randint(-400, 400), rng.uniform(-99, 99)]))
    asks = [("forward", far), ("back", far), ("left", turn), ("right", turn), ("setheading", turn), ("goto", far, far), ("setx", far), ("sety", far),
            ("circle", far), ("circle", far, turn), ("circle", far, turn, lambda: rng.randint(1, 9)), ("home",)]
    return [(name, *(value() for value in values)) for name, *values in rng.choices(asks, k=40)]


@pytest.mark.parametrize("mode", ["standard", "logo"])
def test_it_goes_where_pythons_turtle_goes(ours, pythons, mode):
    ours.mode(mode)
    for seed in range(60):
        rng = random.Random(seed)
        mine, theirs = ours.Turtle(), pythons.TNavigator(mode)
        if seed % 3 == 0:
            mine.radians()
            theirs.radians()
        for ask, *values in walk(rng):
            getattr(mine, ask)(*values)
            getattr(theirs, ask)(*values)
            assert mine.position() == pytest.approx(tuple(theirs.position()), abs=1e-6), (seed, ask, values)
            whole = math.tau if seed % 3 == 0 else 360
            apart = abs(mine.heading() - theirs.heading()) % whole
            assert min(apart, whole - apart) < 1e-6, (seed, ask, values)
        place = rng.randint(-99, 99), rng.randint(-99, 99)
        assert mine.towards(*place) == pytest.approx(theirs.towards(*place), abs=1e-6)
        assert mine.distance(*place) == pytest.approx(theirs.distance(*place))
        canvas.begin()


def test_its_shape_is_where_pythons_would_be_whatever_the_canvas_goes_from_and_to(ours, pythons):
    for world in ((-1, -1, 1, 1), (0, -1, 360, 1), (0, 600, 800, 0), (-5, 0, 5, 40)):
        ours.setworldcoordinates(*world)
        assert ours.mode() == "world"
        t = ours.Turtle("turtle")
        t.goto(0.5, 0.25)
        for heading in (0, 30, 90, 200, 315):
            t.setheading(heading)
            across, up = canvas.now.scales
            turn = math.radians(heading)
            screen = types.SimpleNamespace(xscale=across, yscale=up)
            theirs = types.SimpleNamespace(screen=screen, _position=(0.5, 0.25), _orient=(math.cos(turn), math.sin(turn)))
            # Python's own shapes face up, and ours along.
            shape = [(-y, x) for x, y in ours._SHAPES["turtle"]]
            for mine, his in zip(t._points(), pythons.RawTurtle._polytrafo(theirs, shape), strict=True):
                assert mine == pytest.approx(his)
        ours.mode("standard")
    with pytest.raises(ours.TurtleGraphicsError, match="from one number to another"):
        ours.setworldcoordinates(0, 0, 0, 5)


def test_every_name_of_pythons_turtle_is_here_or_says_why_not(ours, pythons):
    window = {"ScrolledCanvas", "TurtleScreen", "RawTurtle", "RawPen", "write_docstringdict"}   # for making a window with tkinter
    assert set(pythons.__all__) - window <= set(ours.__all__)
    for name in ours._LEFT_OUT:
        for owner in (ours, ours.Turtle(), ours.Screen()):
            with pytest.raises(NotImplementedError, match=rf"dewcode's turtle has no {name}\(\)\. .+\.$"):
                getattr(owner, name)(print, "space")


def test_colours_are_read_as_pythons_turtle_reads_them(ours):
    t = ours.Turtle()
    t.color("light blue", "#2a7f62")
    assert t.color()[0] == "light blue" and t.fillcolor() == pytest.approx((42 / 255, 127 / 255, 98 / 255))
    t.pencolor(1, 0.5, 0)
    ours.colormode(255)
    assert t.pencolor() == pytest.approx((255, 128, 0))
    t.color((1, 2, 3))
    assert t.color() == ((1, 2, 3), (1, 2, 3))
    t.color("#fc0")
    assert t.pencolor() == (255, 204, 0)
    for wrong, says in ((("blurple",), "string: blurple"), (("#12",), "string: #12"), ((300, 0, 0), "sequence"), ((1, 2), "sequence"), ((None,), "sequence")):
        with pytest.raises(ours.TurtleGraphicsError, match=f"bad color {says}"):
            t.pencolor(*wrong)


# ---------------------------------------------------------------- a cell's drawing

def pieces(it, *kinds):
    return [p for sent in it.told("draw") for p in sent["pieces"] if not kinds or p["do"] in kinds]


def picture(it):
    [shown] = it.shown
    return ET.fromstring(shown["image/svg+xml"]), shown["text/plain"]


def inside(svg, tag):
    return [e for e in svg if e.tag.endswith("}" + tag)]


def test_a_cell_draws_piece_by_piece_and_keeps_one_picture(py):   # noqa: F811
    assert py.run("from turtle import *\nfor side in range(4):\n    forward(100)\n    left(90)")
    assert [p["to"] for p in pieces(py, "line")] == [pytest.approx(p, abs=1e-9) for p in ([100, 0], [100, 100], [0, 100], [0, 0])]
    assert [what["new"] for what in py.told("draw")] == [True] + [False] * (len(py.told("draw")) - 1)
    svg, words = picture(py)
    assert words == "A turtle drawing: 4 lines"
    line, turtle = inside(svg, "path")
    assert line.get("d") == "M0 0L100 0L100 -100L0 -100L0 0" and turtle.get("fill") == "black"
    assert py.told("display")[0]["drawing"] is True
    # A name brought in is not one the student made.
    assert "forward" not in [v["name"] for v in json.loads(runtime.variables())]


def test_a_cell_run_again_draws_the_same_picture(py):   # noqa: F811
    code = "from turtle import *\nforward(50)\ncolor('red')\npensize(5)\nleft(30)\nforward(50)\nshape('turtle')\nspeed(9)"
    py.run(code)
    first = py.shown
    py.run(code)
    assert py.shown == first
    # And when the code before it went wrong half way.
    py.run("from turtle import *\nforward(10)\nbegin_fill()\nleft(9)\n1 / 0")
    assert len(py.shown) == 1 and py.error["ename"] == "ZeroDivisionError"
    py.run(code)
    assert py.shown == first


def test_a_turtle_made_in_one_cell_draws_in_the_next_with_its_own_pen(py):   # noqa: F811
    py.run("import turtle\npip = turtle.Turtle()\npip.color('teal')\npip.forward(30)")
    py.run("pip.left(90)\npip.forward(100)")
    [line] = pieces(py, "line")
    assert line["from"] == [0, 0] and line["to"] == pytest.approx([0, 100]) and line["colour"] == "teal"
    assert next(v for v in json.loads(runtime.variables()) if v["name"] == "pip")["value"] == "at (0, 100), facing 90"
    py.run("2 + 2")     # nothing of a turtle's in it, so no drawing
    assert py.told("draw") == [] and [d["text/plain"] for d in py.shown] == ["4"]


def shell(py, code):   # noqa: F811
    return py.run(code, lambda code, _: runtime.run_cell(code, "<shell 1>"))


def test_a_line_of_the_shell_goes_on_with_the_drawing(py):   # noqa: F811
    py.run("from turtle import *\nforward(100)")
    shell(py, "left(90)")
    shell(py, "forward(100)")
    assert [what["new"] for what in py.told("draw")] == [False]
    assert picture(py)[1] == "A turtle drawing: 2 lines"
    shell(py, "position()")
    assert [d["text/plain"] for d in py.shown] == ["(100.00,100.00)"]   # and no picture again


def test_a_file_starts_with_a_new_turtle_module(py):   # noqa: F811
    code = "import turtle\nassert turtle.colormode() == 1.0\nturtle.colormode(255)\nturtle.mode('logo')\nturtle.forward(10)"
    for _ in range(2):
        assert py.run(code, runtime.run_file), py.error


def test_a_students_own_turtle_py_is_the_one_used(py, tmp_path, monkeypatch):   # noqa: F811
    monkeypatch.setattr(runtime.modules, "_work", str(tmp_path))
    (tmp_path / "turtle.py").write_text("legs = 4")
    assert py.run("import turtle\nturtle.legs", runtime.run_file)
    (tmp_path / "turtle.py").unlink()
    assert py.run("import turtle\nturtle.forward(1)", runtime.run_file), py.error


def test_a_filled_shape_goes_under_the_lines_round_it(py):   # noqa: F811
    py.run("from turtle import *\nhideturtle()\ncolor('black', 'gold')\nbegin_fill()\nfor side in range(3):\n    forward(90)\n    left(120)\nend_fill()\ndot(9, 'red')")
    svg, words = picture(py)
    assert [(e.tag.split("}")[1], e.get("fill")) for e in svg] == [("rect", "white"), ("path", "gold"), ("path", "none"), ("circle", "red")]
    assert words == "A turtle drawing: 3 lines, 1 dot, 1 filled shape"


def test_clear_rubs_out_one_turtles_drawing_and_clearscreen_all_of_it(py):   # noqa: F811
    py.run("from turtle import *\nann, ben = Turtle(), Turtle()\nann.forward(9)\nben.dot(5)\nann.clear()\nben.write('Ben & <co>')")
    svg, words = picture(py)
    assert words == "A turtle drawing: 1 dot, 1 piece of writing" and inside(svg, "text")[0].text == "Ben & <co>"
    py.run("ann.forward(9)\nScreen().clear()\nTurtle().circle(20)")
    assert picture(py)[1] == "A turtle drawing: 1 line"


def test_the_picture_is_as_large_as_the_drawing_or_the_size_asked_for(py):   # noqa: F811
    def size(code):
        py.run("from turtle import *\nhideturtle()\n" + code)
        svg = picture(py)[0]
        return [int(svg.get("width")), int(svg.get("height"))], svg.get("viewBox")
    assert size("forward(100)") == ([125, 25], "-12.5 -12.5 125 25")
    assert size("forward(3576)") == ([360, 2], "-12.5 -12.5 3601 25")
    assert size("setup(400, 200)\nforward(3000)") == ([360, 180], "-200 -100 400 200")
    assert size("bgcolor('navy')\ntitle('Night')\ndot(100)")[0] == [124, 124]
    assert py.shown[0]["text/plain"].startswith("Night. ") and 'fill="navy"' in py.shown[0]["image/svg+xml"]


def test_the_code_chooses_the_numbers_the_canvas_goes_from_and_to(py):   # noqa: F811
    py.run("from turtle import *\nforward(100)\nsetworldcoordinates(0, -1, 360, 1)\npensize(3)\ngoto(180, 1)\ngoto(360, 0)\ndot(8)\nsaid = mode(), position()")
    svg, words = picture(py)
    assert words == "A turtle drawing: 2 lines, 1 dot", "what was there before is rubbed out, as in Python's"
    assert svg.get("viewBox") == "0 -350 700 700" and [svg.get("width"), svg.get("height")] == ["360", "360"]
    line, dot = inside(svg, "path")[0], inside(svg, "circle")[0]
    assert line.get("d") == "M0 0L350 -350L700 0" and line.get("stroke-width") == "3" and dot.get("r") == "4"
    assert runtime.user_ns["said"] == ("world", (360, 0))
    # Asked again, what is drawn already is seen from there too, and nothing is rubbed out.
    py.run("from turtle import *\nsetworldcoordinates(-10, -10, 10, 10)\nforward(5)\nsetworldcoordinates(0, 0, 10, 10)")
    assert inside(picture(py)[0], "path")[0].get("d") == "M0 0L350 0"
    # The next drawing goes by steps again.
    py.run("from turtle import *\nforward(5)\nsaid = mode()")
    assert inside(picture(py)[0], "path")[0].get("d") == "M0 0L5 0" and runtime.user_ns["said"] == "standard"


def test_the_pace_is_the_students_once_they_say(py):   # noqa: F811
    py.run("from turtle import *\nforward(100)\nleft(90)")
    assert [p["ms"] > 0 for p in pieces(py, "line", "turn")] == [True, True] and pieces(py, "pace") == []
    slow = pieces(py, "line")[0]["ms"]
    py.run("from turtle import *\nspeed('slowest')\nforward(100)\nspeed(0)\nforward(100)")
    assert [p["ms"] > slow for p in pieces(py, "line")] == [True, False] and pieces(py, "line")[1]["ms"] == 0 and len(pieces(py, "pace")) == 1
    # With tracer(0), each update() is sent as one.
    py.run("from turtle import *\ntracer(0)\nfor turn in range(3):\n    clear()\n    circle(50)\n    update()\nforward(10)")
    assert [what["pieces"][-1]["do"] for what in py.told("draw")] == ["wait"] * 3 + ["line"]


def test_a_drawing_that_never_ends_is_stopped_and_shown(py):   # noqa: F811
    assert not py.run("from turtle import *\nwhile True:\n    forward(9)\n    left(7)")
    assert "never ends" in py.error["text"] and re.search("line [34]", py.error["text"])
    assert sum(len(what["pieces"]) for what in py.told("draw")) == canvas.MOST
    assert len(py.told("draw")) < 2000 and len(py.shown) == 1


def test_a_slider_draws_afresh_each_time_it_moves(py):   # noqa: F811
    py.run("from ipywidgets import interact\nfrom turtle import *\ndot(3)\ndef star(points=5):\n    for point in range(points):\n        forward(80)\n        right(180 - 180 / points)\ninteract(star, points=(3, 9, 2))")
    assert [d["data"]["text/plain"] for d in py.told("display") if "drawing" in d] == ["A turtle drawing: 1 dot", "A turtle drawing: 5 lines"]
    widget = py.told("display")[-1]["widget"]
    py.sent.clear()
    assert runtime.call_widget(widget, '{"points": 7}')
    assert picture(py)[1] == "A turtle drawing: 7 lines" and all(what["widget"] == widget for what in py.told("draw"))


def test_a_colour_it_does_not_know_is_explained(py):   # noqa: F811
    py.run("from turtle import color\ncolor('blurple')")
    assert py.error["text"].endswith("TurtleGraphicsError: bad color string: blurple") and "doesn't know that colour" in py.error["hint"]
    assert "turtle.py" not in py.error["text"]


def test_questions_are_asked_as_input_asks_them(py):   # noqa: F811
    py.typed = ["Sam", "lots", "40", "7"]
    py.run("from turtle import *\nforward(5)\nname = textinput('Hello', 'Your name?')\nsides = numinput('Shape', 'How many sides?', maxval=9)\nprint(name, sides)")
    kinds = [k for k, _ in py.sent]
    assert kinds.index("draw") < kinds.index("input") and runtime.user_ns["sides"] == 7.0


def test_the_words_for_each_name_are_the_students(ours):
    for name in ours.__all__:
        if callable(getattr(ours, name)) and name not in ("Vec2D", "TurtleGraphicsError", "Terminator"):
            assert re.match(r"[A-Z\"t].+\.", getattr(ours, name).__doc__ or ""), name
