"""The student's own modules: which files have changed since Python read them,
and which libraries a cell needs, through them too.

Python reads a module's file once, the first time it is imported, and keeps
that copy until it restarts. Change tools.py, run `import tools` again, and
nothing happens and nothing is said. So _Loader keeps the source of every
module it imports from My work, and changed() finds each file again, as an
import would, and compares the two. A file can change from the column, the
folder on the computer, an editor or another cell, and nobody has to report it.

The cure offered is a restart, and not importlib.reload(): a function taken
with `from tools import f`, and every object already made, would keep the old
code while the page said all was well.

This module does not import Pyodide, so tests/test_modules.py checks its rules
in ordinary Python.
"""

from __future__ import annotations

import ast
import importlib
import importlib.util
import itertools
import os
import sys
import warnings
from importlib.machinery import SOURCE_SUFFIXES, FileFinder, PathFinder, SourceFileLoader

_work = "/work"                # My work, as Python sees it
_read: dict[str, bytes] = {}   # module name -> its source, as Python read it


# ---------------------------------------------------------------- what Python read

class _Loader(SourceFileLoader):
    """Python's own loader for a .py file, keeping a copy of what it read.

    It leaves out the .pyc: Python trusts one by its file's time, in whole
    seconds, and size, and two versions of a short file can share both.
    """

    def get_code(self, fullname):
        source = self.get_data(self.path)
        code = self.source_to_code(source, self.path)
        _read[fullname] = source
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


def _inside(path: str) -> bool:
    return path == _work or path.startswith(_work + "/")


# ---------------------------------------------------------------- what it would read now

def changed() -> list[str]:
    """The files that are not what Python read, of the modules in use: tools.py, shapes/flat.py.

    A file that was deleted or moved is not among them: the copy Python has
    works on, and starting again would only take it away. Nor is a module whose
    import failed, which Python reads again at the next import.
    """
    out = []
    importlib.invalidate_caches()   # Python remembers what each folder held
    for name, source in _read.items():
        spec = _find(name) if name in sys.modules else None
        if not spec or not spec.has_location:
            continue
        with open(spec.origin, "rb") as f:
            if f.read() != source:
                out.append(name.replace(".", "/") + ("/__init__.py" if spec.submodule_search_locations else ".py"))
    return sorted(out)


def libraries(code: str) -> set[str]:
    """The libraries this code imports that Python hasn't imported yet, in the
    student's own modules that it imports as well.

    pandas and sympy draw with matplotlib and import it only then, so a word
    such as `plot` beside either of them asks for it. In the same way it opens
    a workbook with openpyxl.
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
    if words & {"read_excel", "to_excel", "ExcelFile", "ExcelWriter"}:
        out.add("openpyxl")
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


def _parse(source) -> ast.Module:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")   # Python gives them when it runs the code
        try:
            return ast.parse(source)
        except (SyntaxError, ValueError):
            return ast.Module([], [])
