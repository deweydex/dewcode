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


def opens(value) -> bool:
    """Whether there is more to it than fits beside its name: the panel then
    has the whole of it folded away (whole())."""
    try:
        if type(value).__name__ in ("DataFrame", "Series", "ndarray"):
            return value.size > 0
        if isinstance(value, MANY):
            return len(value) > 0
        return (isinstance(value, str) and len(value) > 60) or (is_plain(value) and type(value).__module__ != "turtle")
    except Exception:
        return False


ROWS, COLUMNS, LETTERS = 100, 20, 5000   # of a whole value that the panel is given


def whole(value) -> dict:
    """What is in a value that opens(): its rows, each a list of texts with the
    place or the name first, and how many more there are. Rows may have a head,
    and a long text is only its words."""
    kind = type(value).__name__
    if isinstance(value, str):
        return {"text": value[:LETTERS], "more": max(0, len(value) - LETTERS)}
    if kind == "DataFrame":
        some = value.iloc[:ROWS, :COLUMNS]
        rows = [[str(at), *(cut(str(one), 200) for one in row)] for at, row in zip(some.index, some.itertuples(index=False, name=None), strict=True)]
        return {"head": ["", *map(str, some.columns)], "rows": rows, "more": len(value) - len(some), "moreColumns": max(0, value.shape[1] - COLUMNS)}
    if kind == "Series":
        rows = [[str(at), cut(str(one), 200)] for at, one in value.iloc[:ROWS].items()]
    elif kind == "ndarray":
        rows = [[str(at), " ".join(str(one).split())[:200]] for at, one in enumerate(value[:ROWS])] if value.ndim else [["", str(value)]]
        if value.ndim == 2 and value.shape[1] <= COLUMNS:
            rows = [[str(at), *map(str, row)] for at, row in enumerate(value[:ROWS].tolist())]
        return {"rows": rows, "more": max(0, len(value) - ROWS) if value.ndim else 0}
    elif isinstance(value, (list, tuple)):
        rows = [[str(at), _inside(one)] for at, one in enumerate(value[:ROWS])]
    elif isinstance(value, dict):
        rows = [[cut(spelt(key, 60), 60), _inside(value[key])] for key in itertools.islice(value, ROWS)]
    elif isinstance(value, MANY):
        rows = [["", _inside(one)] for one in itertools.islice(value, ROWS)]
    else:
        its = vars(value)
        rows = [[name, _inside(its[name])] for name in itertools.islice(its, ROWS)]
        return {"rows": rows, "more": max(0, len(its) - ROWS)}
    return {"rows": rows, "more": max(0, len(value) - ROWS)}


def _inside(value) -> str:
    if is_plain(value) or type(value).__name__ in ("DataFrame", "Series", "ndarray"):
        return brief(value)
    return _nameless(cut(spelt(value, 200), 200))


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
