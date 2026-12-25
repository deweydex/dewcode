"""interact() for dewcode: the part of Jupyter's ipywidgets a page can offer.

A student writes what they would write in Jupyter:

    from ipywidgets import interact

    @interact(size=(1, 10), colour=["red", "blue"], label="Hello", grid=True)
    def draw(size, colour, label, grid):
        ...

Each argument becomes a control on the page: a slider, a dropdown, a text box
or a tick box. The page (app/notebook.js) draws the controls from a
description this module sends; when one changes, the page asks the worker to
call the function again with the new values (call() below). What the function
prints, shows or returns appears under the controls, in place of what the
last call showed.

What is offered: interact, interact_manual, interactive and fixed, and
IntSlider, FloatSlider, Dropdown, Text and Checkbox as descriptions passed to
interact. Laying widgets out by hand needs Jupyter's widget machinery, which
a page without a Jupyter server does not have; those names raise an error
that says what to use instead.

This module does not import Pyodide, so its rules can be tested in ordinary
Python (tests/test_widgets.py). dewcode_runtime passes in, through setup(),
the four things it needs from the notebook: how to send to the page, how to
show a value, how to report an error and how to show what the code drew.
"""

from __future__ import annotations

import contextlib
import inspect
import io
import json
import math
import sys
import types
from numbers import Integral, Real

import dewcode_canvas as canvas

MIME = "application/vnd.dewcode.interact+json"

_send = lambda kind, payload: None   # noqa: E731  set by setup()
_display = lambda obj: None          # noqa: E731
_report = lambda exc: None           # noqa: E731
_show_pictures = lambda: None        # noqa: E731

_registry: dict[int, interactive] = {}
_next_id = 1
_target: int | None = None   # the widget whose output is being made now


def setup(send, display, report, show_pictures) -> None:
    global _send, _display, _report, _show_pictures
    _send, _display, _report, _show_pictures = send, display, report, show_pictures


def current_target() -> int | None:
    """The widget that output made now belongs to, or None for the cell's own."""
    return _target


def forget() -> None:
    """Drop every widget, as Restart does."""
    global _next_id
    _registry.clear()
    _next_id = 1


# ---------------------------------------------------------------- descriptions

class fixed:
    """A value passed to the function as it is, with no control."""

    def __init__(self, value):
        self.value = value

    def __repr__(self):
        return f"fixed({self.value!r})"


class _Description:
    """A control described by hand, as ipywidgets' classes are, for interact()."""

    def __init__(self, **settings):
        self.description = str(settings.pop("description", "") or "")
        self.settings = settings
        self.value = settings.get("value")

    def __repr__(self):
        shown = ", ".join(f"{k}={v!r}" for k, v in self.settings.items())
        return f"{type(self).__name__}({shown})"

    def _dewcode_display_(self):
        _send("note", {"text": (
            f"A {type(self).__name__} can't be shown on its own here. Pass it to interact() instead, "
            f"for example interact(f, x={type(self).__name__}(...))."
        )})


class IntSlider(_Description):
    def __init__(self, value=None, min=0, max=100, step=1, description="", **_ignored):
        super().__init__(value=value, min=min, max=max, step=step, description=description)


class FloatSlider(_Description):
    def __init__(self, value=None, min=0.0, max=10.0, step=0.1, description="", **_ignored):
        super().__init__(value=value, min=min, max=max, step=step, description=description)


class Dropdown(_Description):
    def __init__(self, options=(), value=None, description="", **_ignored):
        super().__init__(options=options, value=value, description=description)


class Text(_Description):
    def __init__(self, value="", description="", placeholder="", **_ignored):
        super().__init__(value=value, description=description, placeholder=placeholder)


class Checkbox(_Description):
    def __init__(self, value=False, description="", **_ignored):
        super().__init__(value=value, description=description)


# ---------------------------------------------------------------- controls

class Control:
    """One control: what the page draws, and how to read back what it sends."""

    def __init__(self, name: str, kind: str, value, label: str, **extra):
        self.name, self.kind, self.value, self.label, self.extra = name, kind, value, label, extra
        self.choices: list[tuple[str, object]] = []

    def spec(self) -> dict:
        spec = {"name": self.name, "kind": self.kind, "label": self.label, **self.extra}
        if self.kind == "select":
            spec["options"] = [label for label, _ in self.choices]
            spec["value"] = next(i for i, (_, v) in enumerate(self.choices) if v is self.value or v == self.value)
        else:
            spec["value"] = self.value
        return spec

    def read(self, raw):
        """The Python value for what the page sent."""
        if self.kind == "int":
            return max(self.extra["min"], min(self.extra["max"], round(float(raw))))
        if self.kind == "float":
            value = max(self.extra["min"], min(self.extra["max"], float(raw)))
            return round(value, _decimals(self.extra["step"]))
        if self.kind == "check":
            return bool(raw)
        if self.kind == "text":
            return str(raw)
        index = int(raw)
        if not 0 <= index < len(self.choices):
            raise ValueError(f"There is no choice number {index} for {self.name}.")
        return self.choices[index][1]


def _decimals(step: float) -> int:
    text = f"{step:.10g}"
    if "e-" in text:
        return int(text.split("e-")[1])
    return len(text.split(".")[1]) if "." in text else 0


def _is_number(x) -> bool:
    return isinstance(x, Real) and not isinstance(x, bool)


def _around(value):
    """The range ipywidgets gives a lone number: below and above it."""
    if value == 0:
        return value, value + 1
    if value > 0:
        return -value, 3 * value
    return 3 * value, -value


def _float_step(low, high) -> float:
    span = high - low
    if span >= 1:
        return 0.1
    return 10 ** math.floor(math.log10(span / 10))


def _slider(name, label, low, high, step, value, default):
    whole = all(isinstance(x, Integral) and not isinstance(x, bool) for x in (low, high, step) if x is not None)
    if whole and value is not None and not isinstance(value, Integral):
        whole = False
    if not low < high:
        raise ValueError(f"The range for {name} needs its smaller number first: ({high}, {low}), not ({low}, {high}).")
    if step is None:
        step = 1 if whole else _float_step(low, high)
    if step <= 0:
        raise ValueError(f"The step for {name} must be more than 0.")
    if value is None and _is_number(default) and low <= default <= high:
        value = default
    if value is None:
        middle = low + (high - low) / 2
        value = low + math.floor((middle - low) / step + 1e-9) * step   # 1e-9: 2.5 / 0.1 is 24.999…
    value = max(low, min(high, value))
    if whole:
        return Control(name, "int", int(value), label, min=int(low), max=int(high), step=int(step))
    places = _decimals(step)
    return Control(name, "float", round(float(value), places), label,
                   min=float(low), max=float(high), step=float(step))


def _choices(name, options) -> list[tuple[str, object]]:
    if isinstance(options, dict):
        found = [(str(k), v) for k, v in options.items()]
    else:
        found = []
        for item in options:
            if isinstance(item, tuple) and len(item) == 2 and isinstance(item[0], str):
                found.append(item)
            else:
                found.append((str(item), item))
    if not found:
        raise ValueError(f"The list of choices for {name} is empty; give it at least one.")
    return found


def _select(name, label, options, value, default):
    control = Control(name, "select", None, label)
    control.choices = _choices(name, options)
    values = [v for _, v in control.choices]
    for wanted in (value, default):
        if wanted is not None and any(v is wanted or v == wanted for v in values):
            control.value = wanted
            break
    else:
        control.value = values[0]
    return control


_HOW = ("Give a range like (0, 10) or (0.0, 1.0, 0.1), a list of choices like ['red', 'blue'], "
        "a word like 'Hello', or True or False.")


def make_control(name: str, abbrev, default=inspect.Parameter.empty) -> Control | fixed:
    """The control for one argument, following ipywidgets' rules."""
    default = None if default is inspect.Parameter.empty else default
    if isinstance(abbrev, fixed):
        return abbrev
    if isinstance(abbrev, _Description):
        s = abbrev.settings
        label = abbrev.description or name
        if isinstance(abbrev, IntSlider):
            return _slider(name, label, int(s["min"]), int(s["max"]), int(s["step"]), s["value"], default)
        if isinstance(abbrev, FloatSlider):
            value = s["value"]
            return _slider(name, label, float(s["min"]), float(s["max"]), float(s["step"]),
                           None if value is None else float(value), default)
        if isinstance(abbrev, Dropdown):
            return _select(name, label, s["options"], s["value"], default)
        if isinstance(abbrev, Text):
            return Control(name, "text", str(s["value"] or default or ""), label, placeholder=str(s["placeholder"]))
        return Control(name, "check", bool(s["value"]), label)
    if isinstance(abbrev, bool):
        return Control(name, "check", default if isinstance(default, bool) else abbrev, name)
    if isinstance(abbrev, str):
        return Control(name, "text", default if isinstance(default, str) else abbrev, name, placeholder="")
    if _is_number(abbrev):
        low, high = _around(abbrev)
        return _slider(name, name, low, high, None, abbrev, default)
    if isinstance(abbrev, tuple) and len(abbrev) in (2, 3) and all(_is_number(x) for x in abbrev):
        low, high, *step = abbrev
        return _slider(name, name, low, high, step[0] if step else None, None, default)
    if isinstance(abbrev, (list, tuple, dict, range)):
        return _select(name, name, abbrev, None, default)
    raise TypeError(f"interact can't make a control for {name} from {abbrev!r}. {_HOW}")


def controls_for(f, abbrevs: dict) -> tuple[list[Control], dict]:
    """The controls for f's arguments, and the fixed values passed as they are."""
    try:
        parameters = inspect.signature(f).parameters
    except (TypeError, ValueError):
        parameters = {}
    controls, fixed_values = [], {}
    names = list(abbrevs)
    for name, p in parameters.items():
        if name not in abbrevs and p.default is not inspect.Parameter.empty and p.kind in (
                p.POSITIONAL_OR_KEYWORD, p.KEYWORD_ONLY):
            names.append(name)
    for name in names:
        p = parameters.get(name)
        default = p.default if p is not None else inspect.Parameter.empty
        abbrev = abbrevs[name] if name in abbrevs else default
        made = make_control(name, abbrev, default if name in abbrevs else inspect.Parameter.empty)
        if isinstance(made, fixed):
            fixed_values[name] = made.value
        else:
            controls.append(made)
    missing = [name for name, p in parameters.items()
               if name not in names and p.default is inspect.Parameter.empty
               and p.kind in (p.POSITIONAL_OR_KEYWORD, p.KEYWORD_ONLY)]
    if missing:
        name = missing[0]
        raise ValueError(f"{_name(f)} needs a value for {name}, and interact wasn't given one. "
                         f"Add it, for example interact({_name(f)}, {name}=(0, 10)).")
    return controls, fixed_values


def _name(f) -> str:
    return getattr(f, "__name__", "the function")


# ---------------------------------------------------------------- interactive

class _Stream(io.TextIOBase):
    """print() inside the function, sent to the page under the controls."""

    def __init__(self, name: str):
        self.name = name

    def writable(self):
        return True

    def write(self, text):
        if text:
            _send("stream", {"name": self.name, "text": text})
        return len(text)


class interactive:
    """The controls for one function, and the function's latest result."""

    def __init__(self, f, options=None, /, **abbrevs):
        global _next_id
        options = options or {}
        self.f = f
        self.manual = bool(options.get("manual", False))
        self.manual_name = str(options.get("manual_name") or "Run")
        self.controls, self.fixed = controls_for(f, abbrevs)
        self.kwargs = {**{c.name: c.value for c in self.controls}, **self.fixed}
        self.result = None
        self.id = _next_id
        _next_id += 1
        _registry[self.id] = self

    def spec(self) -> dict:
        return {"id": self.id, "function": _name(self.f), "manual": self.manual,
                "manual_name": self.manual_name, "controls": [c.spec() for c in self.controls]}

    def __repr__(self):
        shown = ", ".join(f"{k}={v!r}" for k, v in self.kwargs.items())
        return f"interactive({_name(self.f)}: {shown})"

    def _dewcode_display_(self):
        _send("display", {"data": {MIME: self.spec(), "text/plain": repr(self)}})
        if not self.manual:
            self.update(self.kwargs, first=True)

    def update(self, kwargs: dict, first: bool = False) -> bool:
        """Call the function; its output goes under the controls. True if it raised nothing."""
        global _target
        canvas.show()    # what the cell drew before this is the cell's
        canvas.begin()
        previous = _target
        _target = self.id
        self.kwargs = kwargs
        ok = True
        try:
            with contextlib.redirect_stdout(_Stream("stdout")), contextlib.redirect_stderr(_Stream("stderr")):
                try:
                    self.result = self.f(**kwargs)
                    _show_pictures()
                    if self.result is not None:
                        _display(self.result)
                except KeyboardInterrupt as exc:
                    if first:
                        raise          # Stop during the cell stops the cell
                    _show_pictures()
                    _report(exc)
                    ok = False
                except Exception as exc:
                    _show_pictures()
                    _report(exc)
                    ok = False
        finally:
            _target = previous
        return ok


def function_of(widget_id: int):
    """The function a widget's controls run, or None once Python no longer has it."""
    w = _registry.get(int(widget_id))
    return w and w.f


def call(widget_id: int, values_json: str) -> bool:
    """Run a widget's function with the values its controls now show."""
    global _target
    w = _registry.get(int(widget_id))
    if w is None:
        _target = int(widget_id)
        try:
            _send("error", {"ename": "Stale", "evalue": "", "hint": "", "text": (
                "These controls stopped working when Python started again. Run the cell to use them.")})
        finally:
            _target = None
        return False
    values = json.loads(values_json)
    kwargs = dict(w.fixed)
    for control in w.controls:
        kwargs[control.name] = control.read(values[control.name]) if control.name in values else w.kwargs[control.name]
    return w.update(kwargs)


class _Interact:
    """interact and interact_manual, used as a function or a decorator."""

    def __init__(self, options=None):
        self._options = dict(options or {})

    def options(self, **options):
        return _Interact({**self._options, **options})

    def __call__(self, f=None, /, **abbrevs):
        if f is None:
            return lambda g: self(g, **abbrevs)
        w = interactive(f, self._options, **abbrevs)
        with contextlib.suppress(AttributeError, TypeError):
            f.widget = w
        _display(w)
        return f


interact = _Interact()
interact_manual = _Interact({"manual": True})


def is_interact_result(value) -> bool:
    """True for a function interact() returned, which a cell's last line need not show."""
    return callable(value) and not isinstance(value, interactive) and isinstance(getattr(value, "widget", None), interactive)


# ---------------------------------------------------------------- the module

_OFFERED = ("interact", "interact_manual", "interactive", "fixed",
            "IntSlider", "FloatSlider", "Dropdown", "Text", "Checkbox")


def _missing(name: str):
    if name.startswith("__"):
        raise AttributeError(name)
    raise ImportError(
        f"ipywidgets.{name} isn't available in dewcode. interact() is, with sliders, dropdowns, "
        "text boxes and tick boxes: see 'Explore with a slider' in the Tour.",
        name=name,
    )


def install() -> None:
    """Put this module's names where `import ipywidgets` finds them."""
    module = types.ModuleType("ipywidgets", "The part of ipywidgets dewcode offers: interact().")
    for name in _OFFERED:
        setattr(module, name, globals()[name])
    module.widgets = module
    module.__getattr__ = _missing
    module.__all__ = list(_OFFERED)
    sys.modules["ipywidgets"] = module
    sys.modules["ipywidgets.widgets"] = module
