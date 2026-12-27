"""The student's own modules: a file changed since Python read it, and the
libraries a cell needs through the files it imports.

The rules are in python/dewcode_modules.py, which doesn't import Pyodide, so
they are checked here in ordinary Python. That the student is told, and when
the line goes, is checked in a browser.
"""

import os
import sys
from pathlib import Path

import pytest
from conftest import needs_python
from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "python"))
import dewcode_modules as modules
from helpers import add_cell, new_notebook, output, restart_python, run, shown


class Notebook:
    """A notebook's Python: a folder of files, and cells that share names."""

    def __init__(self, folder):
        self.folder = folder
        self.ns = {"__name__": "__main__"}
        self.error = None

    def file(self, name, text):
        path = self.folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def cell(self, code):
        """Run a cell; give the files that have changed."""
        self.error = None
        try:
            exec(compile(code, "<cell>", "exec"), self.ns)
        except Exception as exc:
            self.error = exc
        return modules.changed()


@pytest.fixture
def nb(tmp_path, monkeypatch):
    """My work is a new folder, with the notebook at its top."""
    work = tmp_path / "work"
    work.mkdir()
    before = set(sys.modules)
    monkeypatch.setattr(sys, "path", [str(work), *sys.path])
    monkeypatch.setattr(sys, "path_hooks", sys.path_hooks[:])
    monkeypatch.chdir(work)
    modules.install(str(work))
    yield Notebook(work)
    modules.forget()
    for name in set(sys.modules) - before:
        module = sys.modules[name]
        if str(work) in f"{getattr(module, '__file__', '')} {getattr(module, '__path__', '')}":
            del sys.modules[name]


@pytest.mark.parametrize(("code", "wants"), [
    ("import nupmy, os.path\nfrom sea.born import plot", {"nupmy", "sea"}),
    ("def later():\n    import far", {"far"}),
    ("import helpers", {"far"}),                        # helpers.py imports it
    ("from parts import tools", {"near", "wide"}),      # and so do modules in a folder, by .other too
    ("import colours", set()),                          # a file of the student's own
    ("import broken\nimport far", {"far"}),
    ("import far as", set()),                           # Python will say what is wrong
    ("import helpers\nhelpers.table.plot()", {"far"}),
    ("import pandas\ntable.plot.bar()", {"pandas", "matplotlib"}),
    ("from sympy import plot\nplot(x)", {"sympy", "matplotlib"}),
    ("import pandas\npandas.read_excel('marks.xlsx')", {"pandas", "openpyxl"}),
])
def test_the_libraries_a_cell_needs_are_found_through_the_files_it_imports(nb, monkeypatch, code, wants):
    for library in ("pandas", "sympy", "matplotlib", "openpyxl"):   # this computer may have them
        monkeypatch.delitem(sys.modules, library, raising=False)
    nb.file("helpers.py", "import far\nimport helpers\n")
    nb.file("colours.py", "red = 1\n")
    nb.file("broken.py", "def\n")
    nb.file("parts/tools.py", "from . import other\nimport near\n")
    nb.file("parts/other.py", "import wide\n")
    assert modules.libraries(code) == wants


TOOLS = "def area(n):\n    return n * 3\n"
CHANGED = TOOLS.replace("3", "4")   # the same size, so only its contents tell


def test_a_file_has_changed_when_it_holds_something_else_than_python_read(nb):
    nb.file("tools.py", TOOLS)
    nb.file("other.py", "X = 1\n")
    assert nb.cell("import tools, colorsys") == []
    nb.file("other.py", "X = 2\n")                  # never imported
    assert nb.cell("tools.area(2)") == []
    nb.file("tools.py", CHANGED)
    os.utime("tools.py", (1000, 1000))              # whatever its time says
    assert nb.cell("import tools") == ["tools.py"]   # running the import again changes nothing
    nb.file("tools.py", TOOLS)
    assert nb.cell("import tools") == []
    assert not (nb.folder / "__pycache__").exists()


def test_a_module_in_a_folder_is_named_by_its_path(nb):
    nb.file("shapes/__init__.py", "from .flat import area\n")
    nb.file("shapes/flat.py", "def area(n):\n    return n\n")
    nb.file("notes/words.py", "HELLO = 'hello'\n")   # a folder with no __init__.py
    assert nb.cell("import shapes\nfrom notes import words") == []
    assert nb.error is None
    nb.file("shapes/__init__.py", "")
    nb.file("shapes/flat.py", "")
    nb.file("notes/words.py", "")
    assert nb.cell("") == ["notes/words.py", "shapes/__init__.py", "shapes/flat.py"]


def test_a_file_moved_or_deleted_has_not_changed_nor_has_one_in_a_renamed_folder(nb):
    nb.file("week 1/tools.py", TOOLS)
    sys.path[0] = str(nb.folder / "week 1")
    nb.cell("import tools")
    os.rename("week 1", "week one")
    sys.path[0] = str(nb.folder / "week one")
    assert nb.cell("tools.area(2)") == []
    os.remove("week one/tools.py")
    assert nb.cell("tools.area(2)") == []
    assert nb.error is None


def test_a_failed_import_reads_the_file_again_so_nothing_is_old(nb):
    nb.file("tools.py", "area = undefined\n")
    nb.cell("import tools")
    assert isinstance(nb.error, NameError)
    nb.file("tools.py", TOOLS)
    assert nb.cell("import tools") == []
    assert nb.ns["tools"].area(2) == 6


def test_a_reload_in_code_reads_the_file_again(nb):
    nb.file("tools.py", TOOLS)
    nb.cell("import tools")
    nb.file("tools.py", CHANGED)
    assert nb.cell("import importlib\nimportlib.reload(tools)") == []
    assert nb.ns["tools"].area(2) == 8


# ---------------------------------------------------------------- on the page

@needs_python
def test_a_line_under_the_cell_just_run_says_a_module_has_changed_until_python_restarts(page):
    new_notebook(page)
    line = shown(page).locator(".old-modules")
    writes = "open('tools.py', 'w').write('def f(n): return n * {}\\n');"
    first = run(page, add_cell(page, "python", writes.format(1) + "\nimport tools"))
    expect(line).to_have_count(0)
    cell = run(page, add_cell(page, "python", writes.format(2) + "\nprint(tools.f(1))"))
    assert output(cell).startswith("1")
    expect(cell.locator(".old-modules")).to_contain_text("tools.py has changed")
    # One line, under whatever ran last: a control of interact()'s too.
    controls = run(page, add_cell(page, "python", "from ipywidgets import interact\n@interact(n=(1, 9))\ndef show(n):\n    print(tools.f(n))"))
    expect(controls.locator(".old-modules")).to_have_count(1)
    expect(line).to_have_count(1)
    run(page, cell)
    controls.locator("input[type=range]").press("ArrowRight")
    expect(controls.locator(".old-modules")).to_have_count(1)
    expect(line).to_have_count(1)
    # It goes when the file is as it was, and when Python restarts.
    run(page, first)
    expect(line).to_have_count(0)
    run(page, cell)
    expect(line).to_have_count(1)
    restart_python(page)
    expect(line).to_have_count(0)
