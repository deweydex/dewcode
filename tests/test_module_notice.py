"""A module changed since Python read it, said under the cell that used it.

The rules (what counts as changed, and which cells use what) are in
python/dewcode_modules.py, which doesn't import Pyodide, so most are checked
here in ordinary Python. The page is checked in a browser: where the notice
shows, what its button does and when it goes.
"""

import os
import sys
from pathlib import Path

import pytest
from conftest import needs_python
from helpers import PYTHON_START, add_cell, new_notebook, output, restart_python, run
from playwright.sync_api import expect
from test_folders import add_files, item, move_to, named_notebook, new_folder, notebook_here, open_row, row_menu
from test_real_folder import STAND_IN, look, start, write

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "python"))
import dewcode_modules as modules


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
        """Run a cell; give the files its notice would name."""
        self.error = None
        try:
            exec(compile(code, "<cell>", "exec"), self.ns)
        except Exception as exc:
            self.error = exc
        modules.remember(code, self.ns)
        changed = modules.changed()
        return sorted(changed[name]["file"] for name in modules.used_by(code, self.ns) & changed.keys())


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


TOOLS = "SCALE = 3\ndef area(n):\n    return n * SCALE\nclass Dog:\n    def speak(self):\n        return 'woof'\n"
CHANGED = TOOLS.replace("3", "4")   # the same size, so only its contents tell


@pytest.mark.parametrize(("imports", "uses"), [
    ("import tools", "tools.area(2)"),
    ("import tools as t", "t.area(2)"),
    ("from tools import area", "area(2)"),
    ("from tools import area as a", "a(2)"),
    ("from tools import SCALE", "SCALE * 2"),
    ("from tools import *", "SCALE * 2"),
    ("from tools import Dog\nrex = Dog()", "rex.speak()"),
    ("from tools import Dog\ndogs = [Dog(), Dog()]", "for d in dogs: d.speak()"),
    ("import tools\ndef twice(n): return tools.area(n) * 2", "twice(2)"),
    ("from tools import SCALE\ndef scaled(n): return [n * SCALE for _ in 'ab']", "scaled(2)"),
    ("import tools\nclass Puppy(tools.Dog): pass", "Puppy().speak()"),
])
def test_a_cell_that_uses_a_changed_module_is_told_however_it_was_imported(nb, imports, uses):
    nb.file("tools.py", TOOLS)
    assert nb.cell(imports) == []
    assert nb.cell(uses) == []
    nb.file("tools.py", CHANGED)
    assert nb.cell(uses) == ["tools.py"]
    assert nb.cell(imports) == ["tools.py"]     # running the import again changes nothing
    assert nb.cell("x = 1\nprint(x)") == []     # a cell that has nothing to do with it isn't told
    assert nb.error is None


def test_a_function_added_since_and_not_found_is_explained(nb):
    nb.file("tools.py", TOOLS)
    nb.cell("import tools")
    nb.file("tools.py", TOOLS + "def volume(n):\n    return n ** 3\n")
    assert nb.cell("tools.volume(2)") == ["tools.py"]
    assert isinstance(nb.error, AttributeError)
    assert nb.cell("from tools import volume") == ["tools.py"]
    assert isinstance(nb.error, ImportError)


def test_a_package_and_its_parts_are_told_apart(nb):
    nb.file("shapes/__init__.py", "from .flat import area\n")
    nb.file("shapes/flat.py", "def area(n):\n    return n\n")
    nb.file("shapes/solid.py", "from . import flat\ndef volume(n):\n    return flat.area(n) * n\n")
    nb.file("notes/words.py", "HELLO = 'hello'\n")   # a folder with no __init__.py
    nb.cell("import shapes, shapes.solid\nfrom notes import words")
    assert nb.error is None
    nb.file("shapes/solid.py", "from . import flat\ndef volume(n):\n    return 0\n")
    assert nb.cell("shapes.solid.volume(2)") == ["shapes/solid.py"]
    assert nb.cell("shapes.area(2)") == []           # that part hasn't changed
    nb.file("shapes/flat.py", "def area(n):\n    return 0\n")
    assert nb.cell("shapes.area(2)") == ["shapes/flat.py"]
    nb.file("shapes/__init__.py", "")
    assert nb.cell("from shapes import solid") == ["shapes/__init__.py", "shapes/flat.py", "shapes/solid.py"]
    nb.file("notes/words.py", "HELLO = 'hallo'\n")
    assert nb.cell("words.HELLO") == ["notes/words.py"]


def test_a_module_that_another_module_imports_is_named_too(nb):
    nb.file("tools.py", TOOLS)
    nb.file("shapes.py", "from tools import SCALE\ndef square(n):\n    return n * n * SCALE\n")
    nb.cell("import shapes")
    nb.file("tools.py", CHANGED)
    assert nb.cell("shapes.square(2)") == ["tools.py"]
    assert nb.cell("import shapes") == ["tools.py"]


def test_a_file_changed_and_changed_back_has_not_changed(nb):
    nb.file("tools.py", TOOLS)
    nb.cell("import tools")
    nb.file("tools.py", CHANGED)
    assert nb.cell("tools") == ["tools.py"]
    nb.file("tools.py", TOOLS)
    assert nb.cell("tools") == []
    # It is judged by what it holds, whatever its time says.
    os.utime("tools.py", (1000, 1000))
    assert nb.cell("tools") == []
    nb.file("tools.py", CHANGED)
    os.utime("tools.py", (1000, 1000))
    assert nb.cell("tools") == ["tools.py"]


def test_a_file_deleted_or_moved_is_gone_and_a_renamed_folder_is_not(nb):
    nb.file("week 1/tools.py", TOOLS)
    sys.path[0] = str(nb.folder / "week 1")
    nb.cell("import tools")
    # The folder the notebook runs in gets another name: it is the same file.
    os.rename("week 1", "week one")
    sys.path[0] = str(nb.folder / "week one")
    assert nb.cell("tools") == []
    os.rename("week one/tools.py", "week one/helpers.py")
    assert modules.changed() == {"tools": {"file": "tools.py", "gone": True}}
    assert nb.cell("tools") == ["tools.py"]
    os.rename("week one/helpers.py", "week one/tools.py")
    assert nb.cell("tools") == []


def test_a_failed_import_says_nothing_once_the_file_is_fixed(nb):
    nb.file("tools.py", "def area(n)\n    return n\n")
    assert nb.cell("import tools") == []
    nb.file("tools.py", "area = undefined\n")
    assert nb.cell("import tools") == []
    assert isinstance(nb.error, NameError)
    nb.file("tools.py", TOOLS)
    assert nb.cell("import tools") == []
    assert nb.ns["tools"].area(2) == 6
    # But what the failed module had itself imported is kept, and can be old.
    nb.file("base.py", "A = 1\n")
    nb.file("top.py", "from base import B\n")
    assert nb.cell("import top") == []
    nb.file("base.py", "A = 1\nB = 2\n")
    assert nb.cell("import top") == ["base.py"]


def test_reading_a_module_again_in_code_ends_it(nb):
    nb.file("tools.py", TOOLS)
    nb.cell("import tools")
    nb.file("tools.py", CHANGED)
    assert nb.cell("import importlib\nimportlib.reload(tools)") == []
    assert nb.ns["tools"].area(2) == 8
    # A reload that fails leaves the old version at work.
    nb.file("tools.py", "def area(n)\n")
    assert nb.cell("importlib.reload(tools)") == ["tools.py"]
    assert nb.ns["tools"].area(2) == 8


def test_files_never_imported_and_other_libraries_are_left_alone(nb):
    nb.file("tools.py", TOOLS)
    nb.file("other.py", "X = 1\n")
    nb.cell("import tools, colorsys")
    nb.file("other.py", "X = 2\n")
    assert modules.changed() == {}
    assert set(modules._read) == {"tools"}
    assert not (nb.folder / "__pycache__").exists()


def test_a_run_reads_no_file_that_is_as_it_was(nb, monkeypatch):
    nb.file("tools.py", TOOLS)
    os.utime("tools.py", (1000, 1000))   # not one written this moment
    nb.cell("import tools")
    monkeypatch.setattr(modules, "_find", lambda name: pytest.fail("looked again for a file that is as it was"))
    assert nb.cell("tools") == []


# ---------------------------------------------------------------- on the page

def notices(page):
    return page.locator(".module-notice").filter(has=page.locator("p"))


def notice_of(cell):
    return cell.locator(".module-notice")


def run_again(page, cell):
    """Run a cell after a restart, when its number may be the one it had."""
    cell.locator(".run-button").click()
    page.wait_for_function("el => el.dataset.state === 'ran'", arg=cell.element_handle(), timeout=PYTHON_START)


def wait_until_kept(page, name, text):
    """Until My work holds this text under this name. Asked again and again
    with evaluate(), since wait_for_function() doesn't wait for a promise."""
    kept = """async (name) => {
      const work = await import('/app/work.js'); const store = await import('/app/store.js');
      const it = [...work.all().values()].find((i) => i.name === name && !i.deleted);
      return it ? new TextDecoder().decode(await store.getContent(it.id)) : null;
    }"""
    for _ in range(100):
        if page.evaluate(kept, name) == text:
            return
        page.wait_for_timeout(100)
    pytest.fail(f"{name} never held {text!r}")


def show_as(page, view):
    page.get_by_role("group", name="Show the notebook as").get_by_role("button", name=view).click()


@needs_python
def test_the_notice_is_where_a_module_was_used_last_and_its_button_puts_it_right(page, tmp_path):
    named_notebook(page, "Lab")
    tools = tmp_path / "tools.py"
    tools.write_text("def area(n):\n    return n\n")
    add_files(page, [str(tools)])
    expect(item(page, "tools.py")).to_be_visible()
    first = add_cell(page, "python", "from tools import area\nside = 5")
    second = add_cell(page, "python", "area(side)")
    third = add_cell(page, "python", "print('nothing to do with it')")
    for cell in (first, second, third):
        run(page, cell)
    # Added again, and replaced. It is said when a cell uses it, not before.
    tools.write_text("def area(n):\n    return n * n\n")
    add_files(page, [str(tools)])
    page.get_by_role("dialog").get_by_role("button", name="Replace it").click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    expect(notices(page)).to_have_count(0)
    run(page, first)
    expect(notices(page)).to_have_count(1)
    expect(notice_of(first)).to_contain_text("tools.py")
    # One notice for one change: it goes on to the next cell that uses it.
    run(page, second)
    assert output(second).strip() == "5"
    expect(notices(page)).to_have_count(1)
    expect(notice_of(second)).to_contain_text("tools.py")
    run(page, third)
    expect(notices(page)).to_have_count(1)
    # Its button starts Python again and runs the cells down to this one, and no further.
    notice_of(second).get_by_role("button").click()
    expect(second.locator(".output")).to_have_text("25", timeout=PYTHON_START)
    expect(notices(page)).to_have_count(0)
    expect(second.locator(".run-button")).to_be_focused()
    assert third.get_attribute("data-state") == "changed"
    assert page.errors == []


@needs_python
def test_the_notice_goes_with_a_restart_or_when_the_file_is_as_it_was(page):
    new_notebook(page)
    writes = "open('tools.py', 'w').write('X = {}\\n');"
    first = run(page, add_cell(page, "python", writes.format(1) + "\nimport tools"))
    expect(notices(page)).to_have_count(0)
    # Changed by the very cell that uses it.
    cell = run(page, add_cell(page, "python", writes.format(2) + "\nimport tools\nprint(tools.X)"))
    assert output(cell).strip() == "1"
    expect(notice_of(cell)).to_contain_text("tools.py")
    # Written back, by a cell that doesn't use it.
    run(page, add_cell(page, "python", writes.format(1)))
    expect(notices(page)).to_have_count(0)
    run(page, cell)
    expect(notices(page)).to_have_count(1)
    restart_python(page)
    expect(notices(page)).to_have_count(0)
    run_again(page, first)
    run_again(page, cell)
    expect(notices(page)).to_have_count(1)
    # Clearing the cell takes its notice too. An error leaves it there, since
    # it may be the reason.
    cell.get_by_role("button", name="Clear", exact=True).click()
    expect(notices(page)).to_have_count(0)
    failed = run(page, add_cell(page, "python", "tools.missing"))
    expect(failed.locator(".error")).to_contain_text("AttributeError")
    expect(notice_of(failed)).to_contain_text("tools.py")
    assert page.errors == []


@needs_python
def test_a_module_deleted_or_moved_after_import_says_where_it_is_and_offers_no_restart(page):
    named_notebook(page, "Start")
    new_folder(page, "Week 3")
    notebook_here(page, "Week 3", "Lab")
    run(page, add_cell(page, "python", "open('tools.py', 'w').write('X = 1\\n')\nimport tools"))
    cell = add_cell(page, "python", "tools.X")
    open_row(page, "Week 3")
    row_menu(page, "tools.py", "Delete")
    run(page, cell)
    expect(notice_of(cell)).to_contain_text("Recently deleted")
    expect(notice_of(cell).get_by_role("button")).to_have_count(0)
    page.locator(".toast").get_by_role("button", name="Undo").click()
    expect(notices(page)).to_have_count(0)
    move_to(page, "tools.py", "My work", anyway=True)
    run(page, cell)
    expect(notice_of(cell)).to_contain_text("tools.py is in /work/.")
    move_to(page, "tools.py", "Week 3")
    expect(notices(page)).to_have_count(0)
    # The folder that holds both gets a new name: nothing has changed.
    row_menu(page, "Week 3", "Rename")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("Week three")
    page.keyboard.press("Enter")
    expect(page.locator(".nb-where")).to_have_text("/work/Week three/")
    run(page, cell)
    expect(notices(page)).to_have_count(0)
    beside = run(page, add_cell(page, "python", "print(open('tools.py').read())"))
    assert output(beside).strip() == "X = 1"
    assert page.errors == []


@needs_python
def test_a_module_changed_in_the_folder_on_the_computer_is_caught(page):
    page.add_init_script(STAND_IN)
    start(page)
    write(page, "tools.py", "X = 1\n")
    look(page)
    expect(item(page, "tools.py")).to_be_visible()
    cell = run(page, add_cell(page, "python", "import tools\ntools.X"))
    expect(notices(page)).to_have_count(0)
    write(page, "tools.py", "X = 2\n")
    look(page)
    wait_until_kept(page, "tools.py", "X = 2\n")
    run(page, cell)
    expect(notice_of(cell)).to_contain_text("tools.py")
    notice_of(cell).get_by_role("button").click()
    expect(cell.locator(".output")).to_have_text("2", timeout=PYTHON_START)
    assert page.errors == []


@needs_python
def test_controls_are_told_and_run_the_file_reads_the_module_as_it_is(page):
    new_notebook(page)
    run(page, add_cell(page, "python", "import os\nif not os.path.exists('tools.py'): open('tools.py', 'w').write('def f(n): return n\\n')\nimport tools"))
    controls = run(page, add_cell(page, "python", "from ipywidgets import interact\n@interact(n=(1, 9))\ndef show(n):\n    print(tools.f(n))"))
    run(page, add_cell(page, "python", "open('tools.py', 'w').write('def f(n): return n * 100\\n');"))
    expect(notices(page)).to_have_count(0)
    controls.locator("input[type=range]").press("ArrowRight")
    expect(notice_of(controls)).to_contain_text("tools.py")
    # Run the file starts Python again, so it reads the file as it is now.
    show_as(page, "File")
    page.locator(".file-cell .run-button").click()
    expect(page.locator(".file-cell .widget-output")).to_have_text("500", timeout=PYTHON_START)
    expect(notices(page)).to_have_count(0)
    show_as(page, "Cells")
    expect(notices(page)).to_have_count(0)
    assert page.errors == []
