"""The student's own modules: which have changed since Python read them, and
which libraries a cell needs, through them too.

Python reads a module's file once, the first time it is imported, and keeps
that copy until it restarts. Change tools.py, run `import tools` again, and
nothing happens and nothing is said. dewcode says it, under the cell it
happened to. Three questions, each answered in one place:

- What did Python read? _Loader keeps the source of every module it imports
  from My work.
- What would it read now? changed() finds each file again, as an import would,
  and compares the two.
- Does this cell use it? used_by() follows the cell's names to the modules
  they came from.

A file can change from the column, the folder on the computer, an editor or
another cell, and nobody has to report it: whatever the way, it ends in the
file Python would read now. Contents are compared, not times, so a file changed
and changed back has not changed, and a folder renamed with its files the same
has not either.

The cure offered is a restart, and not importlib.reload(): a function taken
with `from tools import f`, and every object already made, would keep the old
code while the page said all was well.

This module does not import Pyodide, so tests/test_module_notice.py checks
its rules in ordinary Python.
"""

from __future__ import annotations

import ast
import importlib
import importlib.util
import itertools
import os
import sys
import time
import types
import warnings
from importlib.machinery import SOURCE_SUFFIXES, FileFinder, PathFinder, SourceFileLoader

_work = "/work"                             # My work, as Python sees it
_read: dict[str, _Reading] = {}             # module name -> what Python read
_came: dict[str, tuple[str, object]] = {}   # a name from `from tools import RATE` -> its module, and its value then


# ---------------------------------------------------------------- what Python read

class _Reading:
    """A module's source as Python read it."""

    def __init__(self, path: str, source: bytes, is_package: bool):
        self.path = path
        self.source = source
        self.is_package = is_package
        self.mark = None        # _mark(path) when the file was last seen to hold the same source
        self._imports = None

    def imports(self, name: str) -> set[str]:
        """The student's modules this one imports."""
        if self._imports is None:
            package = name if self.is_package else name.rpartition(".")[0]
            self._imports = [names for node in ast.walk(_parse(self.source)) if (names := _imported(node, package))]
        return set().union(*self._imports) & _read.keys()


class _Loader(SourceFileLoader):
    """Python's own loader for a .py file, keeping a copy of what it read.

    It leaves out the .pyc: Python trusts one by its file's time, in whole
    seconds, and size, and two versions of a short file can share both.
    """

    def get_code(self, fullname):
        source = self.get_data(self.path)
        code = self.source_to_code(source, self.path)
        _read[fullname] = _Reading(self.path, source, self.is_package(fullname))
        return code


def install(work: str = _work) -> None:
    """Read modules in My work with _Loader from now on. Others load as they did."""
    global _work
    _work = work
    find = FileFinder.path_hook((_Loader, SOURCE_SUFFIXES))

    def hook(path):
        if not _inside(os.path.abspath(path)):
            raise ImportError("not in My work")
        return find(path)

    sys.path_hooks.insert(0, hook)
    for path in [p for p in sys.path_importer_cache if _inside(p)]:
        del sys.path_importer_cache[path]


def forget() -> None:
    """Drop every module read from My work, so the next import reads it afresh."""
    for name, module in list(sys.modules.items()):
        about = getattr(module, "__dict__", {})
        # A folder of modules has no file of its own, only a path.
        if any(isinstance(p, str) and _inside(p) for p in (about.get("__file__"), *(about.get("__path__") or ()))):
            del sys.modules[name]
    _read.clear()
    _came.clear()


def _inside(path: str) -> bool:
    return path == _work or path.startswith(_work + "/")


# ---------------------------------------------------------------- what it would read now

def changed() -> dict[str, dict]:
    """The modules in use whose file is not what Python read, by name.

    Each is {"file": "tools.py", "gone": False}. Gone means an import would no
    longer find the file: it was deleted, moved or renamed. A module whose
    first import failed is not among them: Python keeps no copy of it, and
    reads it again at the next import.

    A file whose time and size are as they were is not read again, so a run
    costs one look at each imported file.
    """
    out = {}
    looked = False
    for name, reading in _read.items():
        if name not in sys.modules or (reading.mark and reading.mark == _mark(reading.path)):
            continue
        if not looked:
            importlib.invalidate_caches()   # Python remembers what each folder held
            looked = True
        spec = _find(name)
        path = spec.origin if spec and spec.has_location else None
        if path:
            mark = _mark(path)
            with open(path, "rb") as f:
                same = f.read() == reading.source
            if same:
                reading.path, reading.mark = path, mark
                continue
        file = name.replace(".", "/") + ("/__init__.py" if reading.is_package else ".py")
        out[name] = {"file": file, "gone": path is None}
    return out


def libraries(code: str) -> set[str]:
    """The libraries this code imports that Python hasn't imported yet, in the
    student's own modules that it imports as well.

    pandas and sympy draw with matplotlib and import it only then, so a word
    such as `plot` beside either of them asks for it.
    """
    out, seen, words = set(), set(), set()
    todo = [(code, "")]
    while todo:
        source, package = todo.pop()
        for node in ast.walk(_parse(source)):
            words.add(getattr(node, "attr", None) or getattr(node, "id", None) or "")
            for name in _imported(node, package) - seen:
                seen.add(name)
                spec = _find(name)
                if spec and _inside(spec.origin or next(iter(spec.submodule_search_locations or ()), "")):
                    if spec.origin:   # a folder of modules has none
                        with open(spec.origin, "rb") as f:
                            todo.append((f.read(), name if spec.submodule_search_locations else name.rpartition(".")[0]))
                elif "." not in name and name not in sys.stdlib_module_names:
                    out.add(name)
    if any(w.startswith(("plot", "hist", "boxplot")) for w in words) and {"pandas", "sympy"} & (seen | sys.modules.keys()):
        out.add("matplotlib")
    return out - sys.modules.keys()


def _find(name: str):
    """Where an import would find this module if Python started again now: its spec, or None."""
    parent = name.rpartition(".")[0]
    folders = None   # sys.path
    if parent:
        spec = _find(parent)
        folders = spec and spec.submodule_search_locations
        if folders is None:
            return None
    return PathFinder.find_spec(name, folders)


def _mark(path: str):
    """What shows a file is as it was without reading it, or None when nothing can.

    A file written this moment can be written again with the same time, so it
    is read each time until it has stood for a little. sys.path is part of the
    mark, since where Python looks decides which file it reads.
    """
    try:
        s = os.stat(path)
    except OSError:
        return None
    if time.time() - s.st_mtime < 0.1:
        return None
    return (s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns, *sys.path)


# ---------------------------------------------------------------- what a cell uses

def used_by(what, ns: dict) -> set[str]:
    """The student's modules that a cell (its code) or a function uses.

    A cell uses a module when it imports it, names it, or names something that
    came from it: a function, a class, an object of that class, a value taken
    with `from`. It also uses what the notebook's own functions use when it
    names them, and what those modules import in turn. ns is the notebook's
    names.
    """
    found: set = set()
    values: list = []
    names: set[str] = set()

    def take(name):
        if name in names or name not in ns:
            return
        names.add(name)
        value = ns[name]
        values.append(value)
        if name in _came and _came[name][1] is value:
            found.add(_came[name][0])

    if isinstance(what, str):
        for node in ast.walk(_parse(what)):
            found |= _imported(node)
            if isinstance(node, ast.Name):
                take(node.id)
            elif isinstance(node, ast.Attribute):
                values.append(_through(node, ns))   # pkg.tools, or tools.area
    else:
        values.append(what)

    seen = set()
    while values:
        value = values.pop()
        if id(value) in seen:
            continue
        seen.add(id(value))
        if isinstance(value, types.ModuleType):
            found.add(value.__name__)
        elif isinstance(value, types.MethodType):
            values += [value.__func__, value.__self__]
        elif isinstance(value, types.FunctionType):
            found.add(value.__module__)
            if value.__globals__ is ns:   # one of the notebook's own: what it names, the cell uses
                for name in _names_in(value.__code__):
                    take(name)
            if hasattr(value, "__wrapped__"):
                values.append(value.__wrapped__)
        else:
            kind = value if isinstance(value, type) else type(value)
            for cls in kind.__mro__:
                found.add(cls.__module__)
                if cls.__module__ == ns.get("__name__"):
                    values += [f for f in vars(cls).values() if isinstance(f, types.FunctionType)]
            if isinstance(value, (list, tuple, set, dict)):   # a list of dogs is as old as its Dogs
                items = value.values() if isinstance(value, dict) else value
                values += {type(item) for item in itertools.islice(items, 100)}

    # What a module imports is part of it: change tools.py, and shapes.py,
    # which imports it, gives old answers too.
    found &= _read.keys()
    todo = list(found)
    while todo:
        name = todo.pop()
        more = _read[name].imports(name) - found
        found |= more
        todo += more
    return found


def remember(code: str, ns: dict) -> None:
    """After a cell: keep which names its `from tools import RATE` made.

    A function or a class says which module it came from; a number doesn't.
    """
    if not _read or "import" not in code:
        return
    for node in ast.walk(_parse(code)):
        if not isinstance(node, ast.ImportFrom) or node.module not in _read or node.module not in sys.modules:
            continue
        there = vars(sys.modules[node.module])
        for alias in node.names:
            names = [n for n in there if n in ns and ns[n] is there[n]] if alias.name == "*" else [alias.asname or alias.name]
            _came.update({n: (node.module, ns[n]) for n in names if n in ns and not n.startswith("__")})


def _imported(node: ast.AST, package: str = "") -> set[str]:
    """The student's modules an import statement reads: for `import a.b`, a as well as a.b."""
    if isinstance(node, ast.Import):
        names = [alias.name for alias in node.names]
    elif isinstance(node, ast.ImportFrom):
        base = node.module or ""
        if node.level:
            try:
                base = importlib.util.resolve_name("." * node.level + base, package)
            except ImportError:
                return set()
        names = [base, *(f"{base}.{alias.name}" for alias in node.names)]   # what follows `import` may be a module
    else:
        return set()
    return {part for name in names for part in itertools.accumulate(name.split("."), "{}.{}".format)}


def _through(node: ast.AST, ns: dict):
    """What a.b.c stands for, as far as it goes through modules. No attribute
    of the student's own objects is read, since reading one can run code."""
    if isinstance(node, ast.Name):
        return ns.get(node.id)
    if isinstance(node, ast.Attribute):
        owner = _through(node.value, ns)
        if isinstance(owner, types.ModuleType):
            return vars(owner).get(node.attr)
    return None


def _names_in(code: types.CodeType) -> set[str]:
    """Every name a function's code uses, in functions inside it too."""
    inside = (c for c in code.co_consts if isinstance(c, types.CodeType))
    return set(code.co_names).union(*(_names_in(c) for c in inside))


def _parse(source) -> ast.Module:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")   # Python gives them when it runs the code
        try:
            return ast.parse(source)
        except (SyntaxError, ValueError):
            return ast.Module([], [])
