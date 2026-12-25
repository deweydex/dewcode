"""interact()'s rules, tested in ordinary Python, without a browser.

python/dewcode_widgets.py does not import Pyodide, so the rules that turn an
argument into a control, and a control's value back into an argument, are
checked here. tests/test_notebook.py checks the controls on the page.
"""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "python"))
import dewcode_widgets as w


@pytest.fixture
def sent():
    """What the module sends to the page, and what it displays, in order."""
    log = []
    w.forget()
    w.setup(
        send=lambda kind, payload: log.append((kind, {**payload, "widget": w.current_target()})),
        display=lambda obj: obj._dewcode_display_() if hasattr(obj, "_dewcode_display_") else log.append(("display", {"value": obj, "widget": w.current_target()})),
        report=lambda exc: log.append(("error", {"text": f"{type(exc).__name__}: {exc}", "widget": w.current_target()})),
        show_pictures=lambda: None,
    )
    yield log
    w.forget()


def spec(control):
    return control.spec()


@pytest.mark.parametrize(("abbrev", "expected"), [
    ((1, 10), {"kind": "int", "min": 1, "max": 10, "step": 1, "value": 5}),
    ((0, 10, 2), {"kind": "int", "min": 0, "max": 10, "step": 2, "value": 4}),
    ((0.0, 1.0), {"kind": "float", "min": 0.0, "max": 1.0, "step": 0.1, "value": 0.5}),
    ((0.0, 0.5), {"kind": "float", "step": 0.01, "value": 0.25}),
    ((0, 5.0), {"kind": "float", "min": 0.0, "max": 5.0, "step": 0.1, "value": 2.5}),
    ((0, 1, 0.25), {"kind": "float", "step": 0.25, "value": 0.5}),
    (10, {"kind": "int", "min": -10, "max": 30, "value": 10}),
    (0, {"kind": "int", "min": 0, "max": 1, "value": 0}),
    (-2.5, {"kind": "float", "min": -7.5, "max": 2.5, "value": -2.5}),
    (True, {"kind": "check", "value": True}),
    ("Hello", {"kind": "text", "value": "Hello"}),
    (["red", "blue"], {"kind": "select", "options": ["red", "blue"], "value": 0}),
    (("red", "blue"), {"kind": "select", "options": ["red", "blue"], "value": 0}),
    ([1, 5], {"kind": "select", "options": ["1", "5"], "value": 0}),
    ({"Small": 1, "Large": 9}, {"kind": "select", "options": ["Small", "Large"], "value": 0}),
    ([("One", 1), ("Two", 2)], {"kind": "select", "options": ["One", "Two"]}),
])
def test_each_kind_of_argument_makes_the_control_jupyter_makes(abbrev, expected):
    found = spec(w.make_control("x", abbrev))
    assert {k: found[k] for k in expected} == expected
    assert found["label"] == "x"


def test_a_default_in_the_function_sets_where_the_control_starts():
    def f(size=7, colour="blue", shout=False, word="hi"):
        pass
    controls, _ = w.controls_for(f, {"size": (1, 10), "colour": ["red", "blue"], "shout": True, "word": "x"})
    values = {c.name: c.spec()["value"] for c in controls}
    assert values == {"size": 7, "colour": 1, "shout": False, "word": "hi"}


def test_defaults_alone_make_controls_and_fixed_values_pass_through():
    def f(a, n=3, label="hi"):
        pass
    controls, fixed = w.controls_for(f, {"a": w.fixed([1, 2])})
    assert [c.name for c in controls] == ["n", "label"]
    assert fixed == {"a": [1, 2]}


def test_widget_descriptions_written_by_hand_work_as_arguments():
    c = spec(w.make_control("x", w.IntSlider(min=0, max=50, step=5, value=20, description="Speed")))
    assert c == {"name": "x", "kind": "int", "label": "Speed", "min": 0, "max": 50, "step": 5, "value": 20}
    c = spec(w.make_control("x", w.FloatSlider(min=0, max=2, step=0.5)))
    assert (c["kind"], c["value"], c["step"]) == ("float", 1.0, 0.5)
    c = spec(w.make_control("x", w.Dropdown(options=["a", "b"], value="b")))
    assert (c["kind"], c["value"]) == ("select", 1)
    assert spec(w.make_control("x", w.Checkbox(value=True)))["value"] is True
    assert spec(w.make_control("x", w.Text(value="hi", placeholder="type")))["placeholder"] == "type"


@pytest.mark.parametrize(("abbrev", "words"), [
    ((10, 1), "smaller number first"),
    ((0, 10, 0), "more than 0"),
    ([], "empty"),
    (None, "can't make a control"),
    (object(), "can't make a control"),
])
def test_an_argument_it_cannot_use_says_what_would_work(abbrev, words):
    with pytest.raises((TypeError, ValueError), match=words):
        w.make_control("x", abbrev)


def test_a_missing_argument_names_itself_and_shows_how_to_give_it():
    def draw(size, colour):
        pass
    with pytest.raises(ValueError, match=r"draw needs a value for colour.*interact\(draw, colour="):
        w.controls_for(draw, {"size": (1, 3)})


def test_values_from_the_page_are_read_back_as_python_values():
    c = w.make_control("x", (0, 10))
    assert c.read(3.0) == 3 and isinstance(c.read(3.0), int)
    assert c.read(99) == 10
    c = w.make_control("x", (0.0, 1.0, 0.1))
    assert c.read(0.30000000000000004) == 0.3
    c = w.make_control("x", {"Small": [1], "Large": [9]})
    assert c.read(1) == [9]
    with pytest.raises(ValueError):
        c.read(5)


def test_interact_shows_controls_then_the_first_result_under_them(sent):
    @w.interact(n=(1, 5))
    def square(n):
        print("n is", n)
        return n * n

    kinds = [k for k, _ in sent]
    assert kinds[0] == "display"
    description = sent[0][1]["data"][w.MIME]
    assert description["function"] == "square" and description["controls"][0]["value"] == 3
    assert sent[0][1]["widget"] is None                   # the controls belong to the cell
    under = [(k, p) for k, p in sent[1:]]
    assert all(p["widget"] == description["id"] for _, p in under)
    assert "".join(p["text"] for k, p in under if k == "stream") == "n is 3\n"
    assert under[-1] == ("display", {"value": 9, "widget": description["id"]})
    assert square(4) == 16                                # the decorator gives the function back
    assert w.is_interact_result(square)


def test_a_changed_control_calls_the_function_again(sent):
    seen = []
    w.interact(lambda colour, n: seen.append((colour, n)), colour=["red", "blue"], n=(0, 4))
    widget_id = sent[0][1]["data"][w.MIME]["id"]
    assert w.call(widget_id, json.dumps({"colour": 1, "n": 4})) is True
    assert seen == [("red", 2), ("blue", 4)]


def test_an_error_in_the_function_appears_under_the_controls_and_the_cell_goes_on(sent):
    w.interact(lambda n: 1 / n, n=(0, 2))
    widget_id = sent[0][1]["data"][w.MIME]["id"]
    sent.clear()
    assert w.call(widget_id, json.dumps({"n": 0})) is False
    assert sent == [("error", {"text": "ZeroDivisionError: division by zero", "widget": widget_id})]


def test_manual_controls_wait_for_the_run_button(sent):
    seen = []
    w.interact_manual(lambda n: seen.append(n), n=(0, 4))
    description = sent[0][1]["data"][w.MIME]
    assert description["manual"] and description["manual_name"] == "Run" and seen == []
    w.interact.options(manual=True, manual_name="Draw")(lambda n: None, n=3)
    assert sent[-1][1]["data"][w.MIME]["manual_name"] == "Draw"


def test_controls_from_before_a_restart_say_how_to_use_them_again(sent):
    w.interact(lambda n: None, n=(0, 4))
    widget_id = sent[0][1]["data"][w.MIME]["id"]
    w.forget()
    sent.clear()
    assert w.call(widget_id, "{}") is False
    assert sent[0][0] == "error" and "Run the cell" in sent[0][1]["text"]


def test_the_module_answers_import_ipywidgets_and_names_what_it_lacks():
    w.install()
    try:
        from ipywidgets import fixed, interact, widgets
        assert interact is w.interact and fixed is w.fixed and widgets.IntSlider is w.IntSlider
        with pytest.raises(ImportError, match="isn't available in dewcode"):
            from ipywidgets import Button  # noqa: F401
    finally:
        sys.modules.pop("ipywidgets", None)
        sys.modules.pop("ipywidgets.widgets", None)
