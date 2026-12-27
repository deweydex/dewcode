"""What a cell's code did, a line at a time, for a reader to step through once
it has run (app/stepping.js).

Every run is recorded, quietly, so that stepping goes back over the run there
was: the numbers random gave, what was typed, what went wrong. Nothing runs
twice. Python tells of each line itself (sys.monitoring), and only of lines the
student wrote: the libraries they call go at full speed. After so many steps, or
so much time, the recording ends and the code runs on as if there had been none.
It ends too when the code reads the clock, or a student who times two ways to
sort a list would be timing the recording.

A step is a line that has run, and what it changed. These are its parts, and all
but the line are left out where there is nothing to say:

    line    its number, counted from 1. Of a statement over several lines, the first
    into    what is called, on the step that goes into a function,
    code    whose code that is: a number in the list of codes, 0 for the cell's own, and
    from    the line that called it, which waits until it is done
    def     the line it is defined at
    kept    the names it had already, for a function that goes on after a yield
    names   [[which table, name, its value in a line, or null for one that is gone], …].
            Table 0 is the cell's, and each function gone into has the next
    test    whether the test on an if, elif or while was true, where that is known
    back    what a function gives back, on the step that leaves it
    left    how many more functions are left after this step, as an error passes through them
    bad     the error that this line met
    out     how much has been printed by now, in JavaScript's count of letters,
    shown   how many things have been shown, and
    drawn   how many frames a drawing has had, each only where it is more than before
    after   the recording had ended before, so steps are missing here: "long" for a
            run of too many, "clock" for code that times itself

A generator's code, a lambda's and the body of a class are part of the line that
runs them. With each code goes where its functions and its loops end, by the line
each begins at. This module does not import Pyodide, so tests/test_steps.py checks it
in ordinary Python.
"""

from __future__ import annotations

import ast
import json
import marshal
import re
import sys
import time
import types
import weakref
from collections import deque

from dewcode_values import brief

MOST = 20_000          # steps kept,
HEAVIEST = 2_000_000   # letters in their values, and
SLOWEST = 0.25         # seconds they may take
LARGE = 10_000         # a list longer than this is looked at only at its two ends

_watch = sys.monitoring
_ours = 3              # which of Python's six places for a tool, and none of the four it names
_every = _watch.events
_IN_LINES = _every.LINE | _every.CALL | _every.PY_START | _every.PY_RESUME | _every.PY_YIELD | _every.PY_RETURN
_ANYWHERE = _every.RAISE | _every.PY_UNWIND
_FIXED = (int, float, complex, str, bytes, bool, type(None), range)
_GONE = object()

_now = None            # the recording under way
_written = {}          # the student's code by its id: (a weak reference to it, the _Text it is from)
_CLOCKS = {id(clock) for name, clock in vars(time).items() if re.fullmatch(r"(time|perf_counter|monotonic|process_time|thread_time)(_ns)?", name)}
settle = None          # brings a drawing up to date with the code, so that a step has its own part of it
hidden = []            # values that are dewcode's own, and not for the list of names


class _Text:
    """Some code the student wrote, and which lines of it belong together."""

    def __init__(self, source: str, tree: ast.AST, title: str):
        self.source, self.title = source, title
        self.first = {}    # a line inside a statement -> the one it begins at
        self.last = {}     # the line a statement begins at -> where it ends, or its heading does
        self.tests = {}    # the line of an if or a while -> the lines to do where its test is true
        self.functions = {}    # the line a function or a loop begins at -> the last of its lines
        self.loops = {}
        for node in ast.walk(tree):
            if not isinstance(node, (ast.stmt, ast.ExceptHandler, ast.match_case)):
                continue
            begins = node.pattern.lineno if isinstance(node, ast.match_case) else node.lineno
            body = getattr(node, "body", None)
            ends = max(begins, body[0].lineno - 1) if body else node.end_lineno
            if ends > begins:
                self.last[begins] = max(ends, self.last.get(begins, 0))
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                self.functions[begins] = node.end_lineno
            elif isinstance(node, (ast.For, ast.AsyncFor, ast.While)):
                self.loops[begins] = body[-1].end_lineno
            if isinstance(node, (ast.If, ast.While)) and body[0].lineno > node.test.end_lineno:
                self.tests[begins] = range(body[0].lineno, body[-1].end_lineno + 1)
            for line in range(begins, ends + 1):
                self.first[line] = max(begins, self.first.get(line, 0))
            for line in getattr(node, "decorator_list", ()):
                self.first[line.lineno] = begins


class _Table:
    """The names that go together: the cell's, or those of one call of a function."""

    __slots__ = ("at", "bad", "carries", "frame", "known", "line", "names", "text")

    def __init__(self, frame, text, names):
        self.frame, self.text = frame, text
        self.names = names      # gives the names it has now, and their values
        self.known = {}         # name -> (its value, what tells whether that has changed, the value in a line)
        self.line = None        # the line that is running,
        self.at = None          # and the last that was
        self.bad = None         # the error that line has met, and
        self.carries = False    # whether that came from a function it called


class Recording:
    def __init__(self, code: types.CodeType, text: _Text, ns: dict):
        self.ns = ns
        self.text = text
        self.codes = [text]                  # that steps are in
        self.steps = []
        self.mentioned = {}                  # the names the code uses, in the order it does
        self.cell = _Table(None, text, self._used)
        self.tables = [self.cell]
        self.asleep = {}                     # functions that will go on, after a yield
        self.error = None                    # the one on its way
        self.ended = None                    # why, once it has before the code has
        self.cost = 0.0                      # seconds
        self.weight = 0
        self.out = self.shown = self.drawn = 0
        self.said = {"out": 0, "shown": 0, "drawn": 0}
        self.uses(code)
        self.before = {name: text for _, name, text in self._changes(0, self.cell)}

    def uses(self, code) -> None:
        for one in _all(code):
            self.mentioned.update(dict.fromkeys(one.co_names))

    def _used(self):
        return ((name, self.ns[name]) for name in self.mentioned if name in self.ns)

    # ------------------------------------------------------------ what Python tells

    def line(self, code, line):
        table = self._table(sys._getframe(2))
        first = table.text.first.get(line, line)
        if first == table.line and not table.bad:
            return
        told = table.text.tests.get(table.line) if not table.bad else None   # where it went says how the test came out
        self._done(table, **({} if told is None else {"test": first in told}))
        table.line = table.at = first

    def start(self, code, _where):
        frame = sys._getframe(2)
        if code.co_name == "<module>":
            self.cell.frame = frame
            return
        self._goes_into(frame, code.co_firstlineno, waits=self.tables[-1].line)

    def resume(self, code, _where):
        frame = sys._getframe(2)
        table = self.asleep.pop(id(frame), None)
        if table is None or table in self.tables:
            return
        waits = self.tables[-1].line
        self.tables.append(table)
        self._add(table.at, **self._into(table, waits), kept={name: text for name, (_, _, text) in table.known.items()})
        table.line = None

    def rest(self, code, _where, value):
        table = self._table(sys._getframe(2))
        if table is self.cell:   # it waits, at an await, and so does the page
            return
        self.asleep[id(table.frame)] = table
        if code.co_flags & 0x80:   # CO_COROUTINE, which waits, and has nothing to give yet
            self._leaves(table)
        else:
            self._gives(table, value)

    def end(self, code, _where, value):
        table = self._table(sys._getframe(2))
        if table is self.cell:
            self._done(table)
        else:
            self._gives(table, value)

    def call(self, code, _where, what, _first):
        """Python asks once for each place that calls something."""
        if id(what) in _CLOCKS or (getattr(what, "__module__", None) == "timeit") or (
                getattr(what, "__name__", None) in ("now", "utcnow", "today") and isinstance(getattr(what, "__self__", None), type)):
            self._stop("clock")
        return _watch.DISABLE

    def error_met(self, code, _where, error):
        if not _text_of(code) or type(error).__name__ == "EvalCodeResultException":   # how Pyodide has a cell's last value
            return
        table = self._table(sys._getframe(2))
        table.bad = _said(error)
        table.carries = error is self.error
        self.error = error

    def error_leaves(self, code, _where, error):
        if not _text_of(code) or isinstance(error, GeneratorExit):
            return
        table = self._table(sys._getframe(2))
        # An error is shown at the line that met it, and not again at each of
        # those that were waiting for that one.
        if not (table.bad and table.carries):
            self._done(table)
        table.bad = table.line = None
        if table is not self.cell:
            self._leaves(table)

    # ------------------------------------------------------------ steps

    def _which(self, text) -> int:
        if text not in self.codes:
            self.codes.append(text)
        return self.codes.index(text)

    def _table(self, frame) -> _Table:
        """The one for what is running. Those above it are for functions that
        went without a word, as one does when it is thrown away half way."""
        if not any(table.frame is frame for table in self.tables):   # it was running before the recording
            self._goes_into(frame, frame.f_code.co_firstlineno)
        while self.tables[-1].frame is not frame:
            self._leaves(self.tables[-1])
        return self.tables[-1]

    def _into(self, table, waits) -> dict:
        first = table.frame.f_code.co_firstlineno
        return {"into": _called(table.frame.f_code), "code": self._which(table.text), "from": waits, "def": table.text.first.get(first, first)}

    def _goes_into(self, frame, line, waits=None, **more) -> None:
        code = frame.f_code
        text = _text_of(code)
        self.uses(code)
        table = _Table(frame, text, lambda: frame.f_locals.items())
        self.tables.append(table)
        table.at = text.first.get(line, line)
        self._add(table.at, **self._into(table, waits), **more)

    def _leaves(self, table) -> None:
        self.tables.remove(table)
        if self.steps:
            self.steps[-1]["left"] = self.steps[-1].get("left", 0) + 1

    def _gives(self, table, value) -> None:
        table.line = table.line or table.at   # nothing, if it gives this as soon as it goes on
        if table.frame.f_code.co_name == "__init__":   # it can give nothing, and to say so would only puzzle
            self._done(table)
            self._leaves(table)
            return
        self._done(table, back=brief(value))
        self.tables.remove(table)

    def _done(self, table, **more) -> None:
        """The line that was running has run."""
        if table.line is not None:
            if table.bad:
                more["bad"] = table.bad
            line, table.line, table.bad = table.line, None, None
            self._add(line, **more)

    def _add(self, line, **more) -> None:
        if self.ended:
            return
        began = time.perf_counter()
        if settle:
            settle()
        step = {"line": line, **more}
        names = self._changes(len(self.tables) - 1, self.tables[-1])
        if len(self.tables) > 1:
            names += self._changes(0, self.cell)
        if names:
            step["names"] = names
        for what in self.said:
            now = getattr(self, what)
            if now != self.said[what]:
                step[what] = self.said[what] = now
        self.steps.append(step)
        self.cost += time.perf_counter() - began
        if len(self.steps) >= MOST or self.weight > HEAVIEST or self.cost > SLOWEST:
            self._stop("long")

    def _stop(self, why) -> None:
        self.ended = why
        _stop_watching()

    def _changes(self, which, table) -> list:
        """The names in this table that are not as they were."""
        changed, seen = [], 0
        for name, value in table.names():
            if name[0] in "_.":
                continue
            was = table.known.get(name)
            if was:
                if was[0] is value and type(value) in _FIXED:
                    seen += 1
                    continue
            elif not _is_theirs(value):
                continue
            seen += 1
            mark, text = _mark(value), None
            if was:
                if type(was[0]) is type(value) and _same(mark, was[1]):
                    table.known[name] = (value, was[1], was[2])
                    continue
                if was[0] is value:
                    changed += self._shared(value, mark, table)
            text = brief(value)
            self.weight += len(text)
            table.known[name] = (value, mark, text)
            changed.append([which, name, text])
        if seen < len(table.known):
            there = {name for name, _ in table.names()}
            for name in [name for name in table.known if name not in there]:
                del table.known[name]
                changed.append([which, name, None])
        return changed

    def _shared(self, value, mark, but) -> list:
        """A list that a function was given is the caller's list too, and there
        it has changed as well."""
        changed = []
        for n, table in enumerate(self.tables):
            if table is but or table is self.cell:   # which is looked at in any case
                continue
            for name, was in table.known.items():
                if was[0] is value and not _same(mark, was[1]):
                    text = brief(value)
                    table.known[name] = (value, mark, text)
                    changed.append([n, name, text])
        return changed

    # ------------------------------------------------------------ once it has run

    def finish(self, error=None) -> None:
        """The code has run, or was stopped. A recording that had ended before
        has one more step: how things are now. Where that is an error's, Python
        still has the names as they were."""
        if not self.ended:
            return
        after, self.ended = {"after": self.ended}, None
        while len(self.tables) > 1:
            self._leaves(self.tables[-1])
        at = _where(error) if error is not None else []
        if not at:
            self._add(None, **after)
            return
        waits = None
        for n, (frame, line, text) in enumerate(at):
            line = text.first.get(line, line)
            if n == len(at) - 1:
                after["bad"] = _said(error)
            if frame.f_code.co_name != "<module>":
                self._goes_into(frame, line, waits, **after)
                after = {}
            elif len(at) == 1:
                self._add(line, **after)
            waits = line

    def as_json(self) -> str:
        return json.dumps({
            "codes": [{"title": text.title, "source": text.source, "last": text.last, "functions": text.functions, "loops": text.loops} for text in self.codes],
            "before": self.before, "steps": self.steps,
        }, separators=(",", ":"))


# ---------------------------------------------------------------- values

def _is_theirs(value) -> bool:
    """Whether a name for this is one to show. What a library is imported as,
    or gives, is not: a function or a class is, if the student wrote it."""
    if isinstance(value, types.ModuleType) or any(value is one for one in hidden):
        return False
    return not callable(value) or getattr(value, "__module__", None) == "__main__"


def _mark(value):
    """What is another for a value that has changed, deep inside as well."""
    kind = type(value)
    if kind in _FIXED:
        return value
    if isinstance(value, dict):
        value = dict(value)      # a Counter's, too
    elif isinstance(value, deque):
        value = list(value)
    try:
        if type(value) in (list, tuple, dict, set, frozenset):
            if len(value) > LARGE and type(value) in (list, tuple):
                return len(value), marshal.dumps((value[:100], value[-100:]), 2)
            return marshal.dumps(value, 2)   # the fastest way to all of it. Its later versions count who else has a value
        if kind.__name__ == "ndarray":
            return value.shape, value.tobytes() if value.nbytes < 1_000_000 else brief(value)
    except ValueError:
        pass   # something in it is an object
    if isinstance(value, (list, tuple, set, frozenset, dict)):
        return brief(value), len(value), [id(one) for one in (value.values() if isinstance(value, dict) else value)][:LARGE]
    return brief(value)


def _same(one, other) -> bool:
    try:
        return one is other or bool(one == other)
    except Exception:
        return False


def _said(error) -> str:
    if isinstance(error, KeyboardInterrupt):
        return "Stopped here"
    try:
        words = str(error)
    except Exception:
        words = ""
    kind = type(error).__name__
    return f"{kind}: {words}" if words else kind


def _where(error) -> list:
    """The student's lines that were running when this came: [(frame, line, _Text), …]."""
    at, trace = [], error.__traceback__
    while trace:
        code = trace.tb_frame.f_code
        if text := _text_of(code):
            at.append((trace.tb_frame, trace.tb_lineno, text))
        trace = trace.tb_next
    return at[:1] + at[1:][-50:]


# ---------------------------------------------------------------- code

def _all(code):
    """This code, and that of the functions in it."""
    yield code
    for one in code.co_consts:
        if isinstance(one, types.CodeType):
            yield from _all(one)


def _text_of(code):
    """What the student wrote that this is from, or None if it isn't theirs."""
    theirs, text = _written.get(id(code), (None, None))
    return text if theirs and theirs() is code else None


def _is_function(code) -> bool:
    return bool(code.co_flags & 1) and not code.co_name.startswith("<")   # CO_OPTIMIZED: a class's body isn't


def _called(code) -> str:
    return code.co_qualname.rsplit("<locals>.", 1)[-1]


def _tell_of(code, what) -> None:
    _watch.set_local_events(_ours, code, what)


def _start_watching() -> None:
    if _watch.get_tool(_ours) is None:
        _watch.use_tool_id(_ours, "dewcode")
        for event, name in ((_every.LINE, "line"), (_every.CALL, "call"), (_every.PY_START, "start"), (_every.PY_RESUME, "resume"), (_every.PY_YIELD, "rest"),
                            (_every.PY_RETURN, "end"), (_every.RAISE, "error_met"), (_every.PY_UNWIND, "error_leaves")):
            _watch.register_callback(_ours, event, lambda *told, name=name: getattr(_now, name)(*told) if _now else None)
    for number, (code, _) in list(_written.items()):
        if code():
            _tell_of(code(), _IN_LINES)
        else:
            del _written[number]
    _watch.restart_events()
    _watch.set_events(_ours, _ANYWHERE)


def _stop_watching() -> None:
    _watch.set_events(_ours, 0)
    for code, _ in _written.values():
        if code():
            _tell_of(code(), 0)


def text_of(source: str, tree: ast.AST, title: str) -> _Text:
    """Some code of the student's. title: what to call it where a later cell
    uses a function of its."""
    return _Text(source, tree, title)


def begin(code: types.CodeType, text: _Text, ns: dict) -> Recording:
    """This code is about to run, in these names."""
    global _now
    for one in _all(code):
        if one is code or _is_function(one):
            _written[id(one)] = (weakref.ref(one), text)
    _now = Recording(code, text, ns)
    _start_watching()
    return _now


def end(error: BaseException | None = None) -> Recording | None:
    """It has run. Gives the recording, if there was one."""
    global _now
    recording, _now = _now, None
    if recording:   # there is none of code that couldn't be read, or that isn't kept
        _stop_watching()
        recording.finish(error)
    return recording


def printed(text: str) -> None:
    if _now:
        _now.out += len(text) if text.isascii() else len(text.encode("utf-16-le", "surrogatepass")) // 2


def showed(drawing: bool = False) -> None:
    if not _now:
        return
    if drawing:
        _now.drawn += 1
    else:
        _now.shown += 1


def forget() -> None:
    _written.clear()
