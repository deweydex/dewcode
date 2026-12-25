"""What a dewcode notebook's Python cells run inside.

engine/worker.js loads this module once Pyodide has started, then calls
run_cell() for a Python cell and run_sql() for a SQL cell. Everything a
student sees from Python reaches the page through emit(), which the worker
passes to setup().

It follows Jupyter wherever Jupyter has a way of doing a thing: the last line's
value shows itself, display() shows a value mid-cell, IPython.display's HTML and
Markdown work, and a value is shown through its richest _repr_*_ method. A
notebook written here then runs unchanged in Jupyter or Colab, and the reverse.
"""

from __future__ import annotations

import ast
import base64
import builtins
import contextlib
import html
import importlib
import importlib.util
import io
import json
import linecache
import operator
import os
import random
import re
import shlex
import sqlite3
import sys
import time
import traceback
import types

import dewcode_canvas as canvas
import dewcode_modules as modules
import dewcode_widgets as widgets
from pyodide.code import eval_code_async

_emit = None          # emit(kind, json_text)            } what the page gives
_read_input = None    # read_input(prompt) -> str | None   } setup(), before
_stoppable = None     # stoppable(on): Stop reaches Python } anything runs
                      # only while it is on                }
_wait = None          # wait(ms) -> whether Stop ended it  } or None, where it can't
_file = None          # the name of the .py file this Python runs, if it runs one and not cells
_told = False         # whether the page was last told of a changed module
_placed = None        # the folder code runs in, first on sys.path
_first_path = []      # sys.path as Python started with it
_missed = ""          # libraries this cell imports that couldn't be fetched
_matplotlib_ready = False

# The student's names. Every Python cell runs in this one namespace, so a name
# one cell makes is there for the next, and Restart begins a new one.
user_ns: dict = {"__name__": "__main__", "__builtins__": builtins}

# The one database every SQL cell uses, and Python sees as `db`. A long
# statement comes back to Python now and then, which is where Stop reaches it.
db = sqlite3.connect(":memory:")
db.set_progress_handler(lambda: 0, 100_000)
user_ns["db"] = db


def setup(emit, read_input, stoppable, wait=None) -> None:
    global _emit, _read_input, _stoppable, _wait
    _first_path[:] = sys.path
    _emit = emit
    _read_input = read_input
    _stoppable = stoppable
    _wait = wait
    if wait is not None:
        time.sleep = _sleep
    builtins.input = _input
    builtins.display = display
    _install_ipython()
    os.environ["MPLBACKEND"] = "Agg"   # figures are drawn to be shown, with no window
    modules.install()
    canvas.setup(_send)
    widgets.setup(send=_send, display=display, report=_report, show_pictures=_show_pictures)
    widgets.install()


def place(folder: str, file: str | None = None) -> None:
    """Run code in this folder from now on, and import from it first: once a
    cell has run (run_cell). Before that, Python's own imports would run a file
    here with a library's name, a jedi.py in a .zip from someone else. file is
    the name of the .py file this Python is for, if it is for one."""
    global _placed, _file
    _file = file
    os.chdir(folder)
    if _placed in sys.path:
        sys.path[sys.path.index(_placed)] = folder
        importlib.invalidate_caches()
    _placed = folder


def libraries(code: str) -> str:
    """The libraries to load before this code runs, as JSON."""
    with contextlib.suppress(Exception), _path_as([_placed, *(p for p in sys.path if p != _placed)]):
        code = _without_magics(code)
        return json.dumps(sorted(modules.libraries(code) | ({"micropip"} - sys.modules.keys() if INSTALL in code else set())))
    return "[]"


def loaded(names: str, missed: str) -> None:
    """The page has loaded these libraries (JSON) but the missed ones. Each is
    imported here first, with the student's folder out of sight: a numbers.py
    of theirs would otherwise be read by numpy in place of Python's own."""
    global _missed
    _missed = missed
    with _path_as([p for p in sys.path if p != _placed]):
        for name in json.loads(names):
            with contextlib.suppress(Exception):   # the cell's own import says what is wrong
                importlib.import_module(name)
        _prepare_matplotlib()


@contextlib.contextmanager
def _path_as(folders):
    was = sys.path[:]
    sys.path[:] = folders
    try:
        yield
    finally:
        sys.path[:] = was


def _send(kind: str, payload: dict) -> None:
    # Output made while an interact() function runs goes under its controls.
    target = widgets.current_target()
    if target is not None:
        payload = {**payload, "widget": target}
    _emit(kind, json.dumps(payload))


# ---------------------------------------------------------------- display

def _bundle(obj) -> dict:
    """The ways to show obj, richest first, as Jupyter's mime bundle."""
    data: dict = {}
    if _is_figure(obj):
        data["image/png"] = _figure_png(obj)
    elif _is_pil_image(obj):
        buffer = io.BytesIO()
        obj.save(buffer, format="PNG")
        data["image/png"] = base64.b64encode(buffer.getvalue()).decode()
    else:
        for method, mime in (
            ("_repr_html_", "text/html"),
            ("_repr_markdown_", "text/markdown"),
            ("_repr_latex_", "text/latex"),
            ("_repr_svg_", "image/svg+xml"),
            ("_repr_png_", "image/png"),
            ("_repr_jpeg_", "image/jpeg"),
        ):
            show = getattr(obj, method, None)
            if show is None or isinstance(obj, type):
                continue
            try:
                value = show()
            except Exception:
                continue
            if value is None:
                continue
            if isinstance(value, bytes):
                value = base64.b64encode(value).decode()
            data[mime] = value
    try:
        data["text/plain"] = repr(obj)
    except Exception as exc:  # a broken __repr__ should not break the cell
        data["text/plain"] = f"<{type(obj).__name__}: repr failed with {exc!r}>"
    return data


def display(*objs, **_ignored) -> None:
    """Show each value below the cell, the way Jupyter's display() does."""
    _flush_stdout()
    for obj in objs:
        show = getattr(obj, "_dewcode_display_", None)
        if show is not None and not isinstance(obj, type):
            show()   # interact()'s controls draw themselves
        else:
            _send("display", {"data": _bundle(obj)})


class HTML:
    def __init__(self, data: str = ""):
        self.data = data

    def _repr_html_(self):
        return self.data


class Markdown:
    def __init__(self, data: str = ""):
        self.data = data

    def _repr_markdown_(self):
        return self.data


class Math:
    """A formula in TeX, drawn as Jupyter draws it: Math(r"\\frac{a}{b}")."""

    def __init__(self, data: str = ""):
        self.data = data.strip().strip("$")

    def _repr_latex_(self):
        return f"$\\displaystyle {self.data}$"


class Latex:
    def __init__(self, data: str = ""):
        self.data = data

    def _repr_latex_(self):
        return self.data


class Image:
    """A picture, given as Jupyter takes it: bytes, a file's name, or an address."""

    def __init__(self, data=None, url=None, filename=None, format=None, embed=None, width=None, height=None, alt=None, **_ignored):
        if isinstance(data, (str, os.PathLike)):
            data = os.fspath(data)
            url, filename, data = (data, filename, None) if re.match(r"https?:", data) else (url, data, None)
        if filename is not None:
            with open(filename, "rb") as f:
                data = f.read()
        if data is None and url is None:
            raise ValueError("Image() needs a picture: the name of its file, as in Image('cat.png').")
        self.src = url or f"data:{_picture_type(data)};base64,{base64.b64encode(data).decode()}"
        self.width, self.height, self.alt = width, height, alt or "A picture from the cell"

    def _repr_html_(self):
        said = {"src": self.src, "width": self.width, "height": self.height, "alt": self.alt}
        return "<img " + " ".join(f'{name}="{html.escape(str(value))}"' for name, value in said.items() if value is not None) + ">"

    def __repr__(self):
        return "<IPython.core.display.Image object>"


def _picture_type(data: bytes) -> str:
    for start, kind in ((b"\x89PNG", "png"), (b"\xff\xd8", "jpeg"), (b"GIF8", "gif"), (b"RIFF", "webp")):
        if data.startswith(start):
            return f"image/{kind}"
    if b"<svg" in data[:1000]:
        return "image/svg+xml"
    raise ValueError("Image() was given something that isn't a picture it knows: a .png, .jpg, .gif, .webp or .svg.")


def _install_ipython() -> None:
    """A small IPython.display, enough for notebooks written for Jupyter."""
    package = types.ModuleType("IPython")
    package.__path__ = []
    module = types.ModuleType("IPython.display")
    module.display = display
    module.HTML = HTML
    module.Markdown = Markdown
    module.Image = Image
    module.Math = Math
    module.Latex = Latex
    package.display = module
    # matplotlib and others call IPython.get_ipython() when they see IPython
    # loaded; None tells them, truthfully, that no IPython shell is running.
    package.get_ipython = lambda: None
    sys.modules.setdefault("IPython", package)
    sys.modules.setdefault("IPython.display", module)


# ---------------------------------------------------------------- matplotlib

def _prepare_matplotlib() -> None:
    """Have plt.show() show figures under the cell, once matplotlib is there."""
    global _matplotlib_ready
    if _matplotlib_ready or importlib.util.find_spec("matplotlib") is None:
        return
    with contextlib.suppress(ImportError):
        import matplotlib.pyplot as plt
        plt.show = lambda *args, **kwargs: _show_figures()
        _matplotlib_ready = True


def _is_figure(obj) -> bool:
    return type(obj).__name__ == "Figure" and type(obj).__module__.startswith("matplotlib")


def _is_pil_image(obj) -> bool:
    return type(obj).__module__.startswith("PIL.") and hasattr(obj, "save") and hasattr(obj, "mode")


def _figure_png(fig) -> str:
    buffer = io.BytesIO()
    fig.savefig(buffer, format="png", dpi=110, bbox_inches="tight")
    return base64.b64encode(buffer.getvalue()).decode()


def _show_figures() -> None:
    """Show every open figure, then close them, as plt.show() does in Jupyter."""
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return
    _flush_stdout()
    for number in plt.get_fignums():
        figure = plt.figure(number)
        _send("display", {"data": {"image/png": _figure_png(figure), "text/plain": repr(figure)}})
    plt.close("all")


def _show_pictures() -> None:
    """What code drew and hasn't shown, now that it has run: charts, and what a turtle drew."""
    _show_figures()
    _flush_stdout()
    canvas.show()


# ---------------------------------------------------------------- input() and time.sleep()

def _input(prompt: str = "") -> str:
    _flush_stdout()
    canvas.keep_up()
    answer = _read_input(str(prompt))
    if answer is None:
        raise RuntimeError(
            "input() needs this page to be isolated, and the browser has not allowed it. "
            "Reload the page once; if input() still fails, this browser cannot pause Python "
            "to wait for typing."
        )
    if answer == "\x03":
        raise KeyboardInterrupt
    return str(answer)


def _sleep(seconds, /) -> None:
    """time.sleep(). Pyodide's own hands the wait to the browser, and a Stop
    pressed meanwhile is taken by what tidies up after the wait: Python calls
    it an exception ignored, and the student's code runs on."""
    if not isinstance(seconds, float):
        seconds = operator.index(seconds)   # which says what Python's says, of a str
    if not seconds >= 0:
        raise ValueError("sleep length must be non-negative")
    _flush_stdout()
    canvas.keep_up()
    if _wait(seconds * 1000):
        raise KeyboardInterrupt


def _flush_stdout() -> None:
    try:
        sys.stdout.flush()
        sys.stderr.flush()
    except Exception:
        pass


# ---------------------------------------------------------------- running a cell

@contextlib.contextmanager
def _stop_allowed():
    """Let Stop reach Python only while a cell's own code runs.

    Python looks for Stop whenever any Python runs, Pyodide's own included. A
    Stop taken by the code that hands a cell to the browser's event loop is
    lost, and the cell's code then runs on with nothing able to stop it.
    """
    _stoppable(True)
    try:
        yield
    finally:
        _stoppable(False)


# ---------------------------------------------------------------- Jupyter's commands

INSTALL = f"await __import__({__name__!r}).install"
_MAGIC = re.compile(r"^([ \t]*)(?:%matplotlib\b.*|[%!]\s*(?:python3?\s+-m\s+)?pip3?\s+install\s+(.+))$", re.MULTILINE)


def _without_magics(code: str) -> str:
    """The code with the two commands that most Jupyter notebooks begin with
    made into Python: %matplotlib, which has nothing to do here, and
    %pip install (or !pip install). The lines stay where they are."""
    def python(line):
        indent, wanted = line.groups()
        if wanted is None:
            return f"{indent}pass"
        try:
            words = shlex.split(wanted, comments=True)
        except ValueError:   # a quotation mark is never closed
            return line[0]
        if any(re.match(r"-[a-zA-Z]*[rciet]$|--(requirement|constraint|index-url|extra-index-url|editable|target)\b", word) for word in words):
            return line[0]   # these take the word after them, and nothing here can follow it
        return f"{indent}{INSTALL}({', '.join(repr(word) for word in words if not word.startswith('-'))})"
    try:
        ast.parse(code)
    except (SyntaxError, ValueError):
        return _MAGIC.sub(python, code)
    return code


async def install(*names: str) -> None:
    """What a pip install line does here."""
    import micropip
    await micropip.install(list(names))
    _prepare_matplotlib()
    print(f"Installed {' and '.join(names)}.")


# ---------------------------------------------------------------- a changed module

def tell_modules(what=None) -> None:
    """Tell the page which imported modules have changed since Python read them,
    and which of those `what` uses: a cell's code, or an interact() function.

    Nothing is sent while nothing has changed, which is nearly always.
    """
    global _told
    with contextlib.suppress(Exception):   # a slip in here must not cost a student their result
        changed = modules.changed()
        if changed or _told:
            used = sorted(modules.used_by(what, user_ns) & changed.keys()) if what is not None else None
            _send("modules", {"changed": changed, "used": used})
        _told = bool(changed)


@contextlib.contextmanager
def _telling_modules(what):
    """Told before the code runs, so that Stop is there for a long run on an old
    version; and again after, since the code may have changed a file itself, or
    read one again."""
    tell_modules(what)
    try:
        yield
    finally:
        if isinstance(what, str):
            with contextlib.suppress(Exception):
                modules.remember(what, user_ns)
        tell_modules(what)


async def run_cell(code: str, filename: str, is_file: bool = False) -> bool:
    """Run a Python cell. True when it finished without an error."""
    if _placed not in sys.path:
        sys.path.insert(0, _placed)
    linecache.cache[filename] = (len(code), None, code.splitlines(True), filename)
    if not is_file:   # a .py file is Python and nothing else
        code = _without_magics(code)
    if not filename.startswith("<shell"):   # a line there goes on with the drawing
        canvas.begin()
    try:
        with _telling_modules(code), _stop_allowed():
            result = await eval_code_async(code, globals=user_ns, filename=filename)
    except BaseException as exc:
        _show_pictures()
        _report(exc)
        return False
    _show_pictures()
    if not is_file and result is not None:
        user_ns["_"] = result
        # interact(f, ...) on the last line gives back f, which Jupyter shows as
        # "<function f>" under the controls; that line says nothing to a student.
        if not widgets.is_interact_result(result):
            display(result)
    _flush_stdout()
    return True


async def run_file(code: str, filename: str) -> bool:
    """Run a .py file from nothing, as anywhere else Python runs one: a value on
    a line of its own isn't shown, and __file__ is its path. Its names stay
    after it, for the shell and the list of variables.
    """
    _start_afresh()
    user_ns["__file__"] = os.path.join(_placed, filename)
    return await run_cell(code, filename, is_file=True)


def _start_afresh() -> None:
    """Put things as they are when Python starts, without the wait: no names, no
    module of the student's read, no figure, style or seed left from before, and
    code standing in its own folder."""
    user_ns.clear()
    user_ns.update({"__name__": "__main__", "__builtins__": builtins})
    modules.forget()
    widgets.forget()
    sys.modules.pop("turtle", None)   # with what it was told of colours and angles
    os.chdir(_placed)
    sys.path[:] = _first_path
    random.seed()
    if "numpy" in sys.modules:
        sys.modules["numpy"].random.seed()
    if "matplotlib.pyplot" in sys.modules:
        sys.modules["matplotlib.pyplot"].close("all")
        sys.modules["matplotlib"].rcdefaults()


async def run_aside(code: str, filename: str) -> bool:
    """Run a cell that isn't the notebook's (the band's under the mark), in
    names of its own: the notebook's cells see nothing it made, nor it theirs.
    """
    global user_ns
    notebook_ns, user_ns = user_ns, {"__name__": "__main__", "__builtins__": builtins}
    try:
        return await run_cell(code, filename)
    finally:
        user_ns = notebook_ns


def call_widget(widget_id: int, values_json: str) -> bool:
    """Run an interact() function again with its controls' new values."""
    try:
        with _telling_modules(widgets.function_of(widget_id)), _stop_allowed():
            return widgets.call(widget_id, values_json)
    finally:
        _flush_stdout()


def run_sql(code: str, filename: str) -> bool:
    """Run a SQL cell's statements against db, and show what the last one gives."""
    statements = _split_sql(code)
    if not statements:
        return True
    try:
        with _stop_allowed():
            for statement in statements:
                cursor = db.execute(statement)
                rows = cursor.fetchall()   # a SELECT is worked out as its rows are taken
        db.commit()
    except (sqlite3.Error, KeyboardInterrupt) as exc:
        _report(exc, sql=True)
        return False
    if cursor.description:
        _send("display", {"data": _table([d[0] for d in cursor.description], rows)})
    elif cursor.rowcount >= 0:
        changed = cursor.rowcount
        _send("note", {"text": f"{changed} row{'s' if changed != 1 else ''} changed."})
    else:
        _send("note", {"text": "Done."})
    return True


def _split_sql(code: str) -> list[str]:
    """A cell's statements, each ending where SQLite says it does: not at a
    semicolon inside words, a comment or a trigger."""
    statements, current = [], ""
    for piece in re.split("(?<=;)", code):
        current += piece
        if sqlite3.complete_statement(current):
            statements.append(current)
            current = ""
    statements.append(current)
    comments = re.compile(r"--[^\n]*|/\*.*?(\*/|$)", re.DOTALL)
    return [s.strip() for s in statements if comments.sub("", s).strip("; \t\r\n")]


def _table(columns, rows, limit: int = 200) -> dict:
    head = "".join(f"<th>{html.escape(str(c))}</th>" for c in columns)
    body = "".join(
        "<tr>" + "".join(f"<td>{html.escape('NULL' if v is None else str(v))}</td>" for v in row) + "</tr>"
        for row in rows[:limit]
    )
    more = f"<p class=\"note\">Showing {limit} of {len(rows)} rows.</p>" if len(rows) > limit else ""
    count = f"<p class=\"note\">{len(rows)} row{'s' if len(rows) != 1 else ''}</p>" if len(rows) <= limit else ""
    text = " | ".join(map(str, columns)) + "\n" + "\n".join(" | ".join(map(str, r)) for r in rows[:limit])
    return {"text/html": f"<table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>{more}{count}",
            "text/plain": text}


# ---------------------------------------------------------------- errors

def _report(exc: BaseException, sql: bool = False) -> None:
    _flush_stdout()
    if isinstance(exc, KeyboardInterrupt) or (isinstance(exc, sqlite3.OperationalError) and str(exc) == "interrupted"):
        _send("error", {"ename": "KeyboardInterrupt", "evalue": "",
                        "text": "Stopped.", "hint": ""})
        return
    if sql:
        text = f"{type(exc).__name__}: {exc}"
    else:
        te = traceback.TracebackException(type(exc), exc, exc.__traceback__)
        # Only the student's own lines, in modules of theirs too: dewcode's and Pyodide's frames say nothing to them.
        te.stack = traceback.StackSummary.from_list(
            [frame for frame in te.stack if frame.filename.startswith(("<cell", "<shell", "/work/")) or frame.filename == _file]
        )
        text = "".join(te.format()).rstrip()
    _send("error", {"ename": type(exc).__name__, "evalue": str(exc),
                    "text": text, "hint": hint_for(exc)})


def hint_for(exc: BaseException) -> str:
    """One plain sentence for the errors students meet most often."""
    message = str(exc)
    if isinstance(exc, NameError):
        name = getattr(exc, "name", None) or (message.split("'")[1] if "'" in message else "that name")
        if _file:
            return (f"Python doesn't know the name {name!r} yet. The line that makes it has to run "
                    "before this one; otherwise check the spelling, capitals included.")
        return (f"Python doesn't know the name {name!r} yet. If a cell above makes it, run that cell "
                "first; otherwise check the spelling, capitals included.")
    if isinstance(exc, IndentationError):
        return ("The spaces at the start of a line don't line up. Lines in the same block need the "
                "same indent, and a line ending in a colon needs an indented line after it.")
    if isinstance(exc, SyntaxError) and (exc.text or "").lstrip().startswith(("%", "!")):
        return ("That line is a command for Jupyter, not Python, and dewcode doesn't have it. "
                "Take the line out, or put # in front of it.")
    if isinstance(exc, SyntaxError):
        return ("Python couldn't read this line. Look for a missing bracket, quote mark or colon, "
                "on this line or the one before.")
    if isinstance(exc, ModuleNotFoundError) and _missed:
        return (f"dewcode has {_missed}, but couldn't fetch it. A library comes from the internet the first time "
                "it is imported: check that this computer is online, then press Run again.")
    if isinstance(exc, ModuleNotFoundError):
        return ("Python found nothing of that name to import. A .py file of your own has to be in the same folder as "
                f"{'this file' if _file else 'this notebook'}. A library can often be installed first: "
                f"{'in the shell, ' if _file else ''}run  %pip install its-name")
    if isinstance(exc, ValueError) and "pure Python 3 wheel" in message:
        return ("That library can't be installed in a browser. Part of it is written in another language, "
                "and nobody has made a version of it for the browser. It will need Python on a computer.")
    if isinstance(exc, ValueError) and "Can't fetch metadata" in message:
        return ("No library of that name could be found. Check the spelling, and that this computer is online: "
                "the name to install can differ from the name to import.")
    if isinstance(exc, ZeroDivisionError):
        return "A number was divided by zero somewhere on this line."
    if type(exc).__name__ == "TurtleGraphicsError" and message.startswith("bad color"):
        return ("The turtle doesn't know that colour. Try a name such as 'teal' or 'orange', or a code such as "
                "'#2a7f62' from Colours in the Reference.")
    if isinstance(exc, KeyError) and type(exc).__module__ == "builtins":
        return ("That key isn't there. For a pandas table, check the column's exact name with "
                "df.columns; for a dictionary, with d.keys().")
    if isinstance(exc, sqlite3.OperationalError) and "no such table" in message:
        return "That table doesn't exist yet. Run the cell that makes it, or check the spelling."
    if isinstance(exc, sqlite3.OperationalError) and "syntax error" in message:
        return "SQL couldn't read the statement near the word it names. Check commas and quote marks."
    if isinstance(exc, TypeError) and "not supported between" in message:
        return "Those two values are different types; convert one first, for example with int() or str()."
    return ""


# ---------------------------------------------------------------- the panel

def variables() -> str:
    """The student's names, for the list in the panel, as JSON."""
    rows = []
    for name, value in list(user_ns.items()):
        if name.startswith("_") or name in ("db",) or isinstance(value, types.ModuleType):
            continue
        if callable(value) and getattr(value, "__module__", None) == "turtle":
            continue   # from turtle import * brings a hundred of them
        rows.append({"name": name, "type": type(value).__name__, "value": _summary(value)})
    rows.sort(key=lambda r: r["name"].lower())
    return json.dumps(rows)


def _count(n: int, word: str) -> str:
    return f"{n} {word}" if n == 1 else f"{n} {word}s"


def _summary(value) -> str:
    kind = type(value).__name__
    try:
        if kind == "DataFrame":
            r, c = value.shape
            return f"{_count(r, 'row')}, {_count(c, 'column')}: " + ", ".join(map(str, list(value.columns)[:6]))
        if kind == "Series":
            return _count(len(value), "value")
        if kind == "ndarray":
            return f"shape {value.shape}, {value.dtype}"
        if kind == "Turtle" and type(value).__module__ == "turtle":
            x, y = value.position()
            return f"at ({x:.0f}, {y:.0f}), facing {value.heading():.0f}"
        if isinstance(value, (list, tuple, set, frozenset, dict)):
            text = repr(value)
            return f"{_count(len(value), 'item')}: " + (text if len(text) <= 60 else text[:57] + "…")
        if callable(value):
            return "function" if isinstance(value, types.FunctionType) else kind
        text = repr(value)
        return text if len(text) <= 80 else text[:77] + "…"
    except Exception:
        return kind


def complete(code: str, line: int, column: int) -> str:
    """Name completions from the live session, through jedi when it is loaded."""
    try:
        import jedi
    except ImportError:
        return "[]"
    try:
        script = jedi.Interpreter(code, [user_ns])
        found = script.complete(line, column)
    except Exception:
        return "[]"
    return json.dumps([{"label": c.name, "type": c.type} for c in found[:80]])
