"""What a value is, in a line: for the list of names in the panel, and for
stepping through a run (dewcode_steps.py).

This module does not import Pyodide, so its tests run in ordinary Python.
"""

from __future__ import annotations

import itertools
import re
import types


def count(n: int, word: str) -> str:
    return f"{n} {word}" if n == 1 else f"{n} {word}s"


MANY = (list, tuple, set, frozenset, dict)


def spelt(value, most: int) -> str:
    """repr(value), or a beginning of it with more letters than most. All of a
    list of a million would be spelt out after every run."""
    kind = type(value)
    if isinstance(value, (str, bytes, bytearray)):
        return repr(value[:most])
    if kind not in (list, tuple, set, dict):
        if isinstance(value, dict) and len(value) > 100:   # a Counter sorts all it has to say what it is
            return spelt(dict(itertools.islice(value.items(), 100)), most)
        return repr(value)
    if not value:
        return repr(value)
    opens, closes = {list: "[]", tuple: "()", set: "{}", dict: "{}"}[kind]
    parts, long = [], 1
    for one in value:
        text = spelt(one, most - long)
        if kind is dict:
            text += ": " + spelt(value[one], most - long - len(text))
        parts.append(text)
        long += len(text) + 2
        if long > most + 2:
            break
    return opens + ", ".join(parts) + ("," if kind is tuple and len(parts) == 1 else "") + closes


def cut(text: str, most: int) -> str:
    return text if len(text) <= most else text[:most - 3] + "…"


def is_plain(value) -> bool:
    """Whether it is an object of a student's class that says nothing of itself
    but where it is in memory."""
    return type(value).__repr__ is object.__repr__ and bool(getattr(value, "__dict__", None))


def summary(value) -> str:
    kind = type(value).__name__
    try:
        if kind == "DataFrame":
            r, c = value.shape
            return f"{count(r, 'row')}, {count(c, 'column')}: " + ", ".join(map(str, list(value.columns)[:6]))
        if kind == "Series":
            return count(len(value), "value")
        if kind == "ndarray":
            return f"shape {value.shape}, {value.dtype}"
        if kind == "Turtle" and type(value).__module__ == "turtle":
            x, y = value.position()
            return f"at ({x:.0f}, {y:.0f}), facing {value.heading():.0f}"
        if isinstance(value, MANY):
            return f"{count(len(value), 'item')}: " + cut(spelt(value, 60), 60)
        if callable(value):
            return "function" if isinstance(value, types.FunctionType) else kind
        if is_plain(value):
            # One of them inside another is only named: a chain of them can go round.
            inside = {name: type(its).__name__ if is_plain(its) else brief(its) for name, its in vars(value).items()}
            return cut(", ".join(f"{name} = {text}" for name, text in inside.items()), 80)
        return cut(spelt(value, 80), 80)
    except Exception:
        return kind


def brief(value) -> str:
    """The same for where only the value itself is seen, and not beside it what
    kind it is. What a value looks like in code is how it is shown, if that is
    short."""
    kind = type(value).__name__
    try:
        if isinstance(value, MANY):
            text = _nameless(spelt(value, 60))
            return text if len(text) <= 60 else f"{count(len(value), 'item')}: {cut(text, 60)}"
        if kind == "ndarray" and value.size <= 12:
            return " ".join(repr(value).split())
        if kind in ("DataFrame", "Series", "ndarray"):
            return f"{kind}, {summary(value)}"
        if isinstance(value, type):
            return "class"
        if is_plain(value) and type(value).__module__ != "turtle":
            return cut(f"{kind}: {summary(value)}", 80)
        if type(value).__module__ == "turtle":
            return f"{kind} {summary(value)}" if kind == "Turtle" else kind
        return _nameless(summary(value))
    except Exception:
        return kind


def _nameless(text: str) -> str:
    """Without where things are in memory, which says nothing to a student and
    is another number at each run."""
    return re.sub(r"<(?:__main__\.)?([\w. <>]+?) at 0x[0-9a-f]+>", r"<\1>", text)
