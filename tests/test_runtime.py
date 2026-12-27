"""What Python shows and says, in ordinary Python: no browser and no Pyodide.

pyodide-py is the part of Pyodide that is written in Python, so a cell runs
here as it does in dewcode. tests/test_notebook.py checks that it all reaches
the page.
"""

import _thread
import json
import re
import signal
import sys
import threading
import time
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "python"))
import dewcode_runtime as runtime  # noqa: E402

pythons_sleep = time.sleep
PNG = b"\x89PNG\r\n\x1a\n rest"


class Python:
    """The page's side: runs cells, and keeps what the last one sent."""

    def __init__(self):
        self.sent = []
        self.typed = []   # what input() is answered with, in turn

    def answer(self, prompt):
        self.sent.append(("input", {"prompt": prompt}))
        return self.typed.pop(0)

    def run(self, code, how=runtime.run_cell):
        self.sent.clear()
        # Stepped through by hand, since none of this waits for anything: a
        # process has one event loop, and the browser tests' may be running.
        cell = how(code, "Lab.py" if how is runtime.run_file else "<cell 1>")
        try:
            cell.send(None)
        except StopIteration as end:
            return end.value
        raise AssertionError("the cell is waiting for something")

    def sql(self, code):
        self.sent.clear()
        return runtime.run_sql(code, "<cell 1>")

    def told(self, kind):
        return [what for k, what in self.sent if k == kind]

    @property
    def shown(self):
        return [what["data"] for what in self.told("display")]

    @property
    def error(self):
        [error] = self.told("error")
        return error


@pytest.fixture
def py(tmp_path, monkeypatch):
    monkeypatch.setattr(sys, "path", sys.path[:])
    monkeypatch.chdir(tmp_path)
    for name in ("input", "display"):   # setup() puts dewcode's own there
        monkeypatch.setattr("builtins." + name, None, raising=False)
    it = Python()
    runtime.setup(lambda kind, text: it.sent.append((kind, json.loads(text))), it.answer, lambda on: None)
    runtime.place(str(tmp_path))
    runtime.loaded("[]", "")
    before = dict(runtime.user_ns)
    yield it
    runtime.user_ns.clear()
    runtime.user_ns.update(before)
    for (table,) in runtime.db.execute("select name from sqlite_master where type = 'table'").fetchall():
        runtime.db.execute(f"drop table {table}")


@pytest.fixture
def waits(py, monkeypatch):
    """How long the page was asked to wait, in ms, by a page that can. Stop is
    pressed in the wait whose place is waits.stop."""
    monkeypatch.setattr(time, "sleep", pythons_sleep)   # put back at the end, after setup()

    class Waits(list):
        stop = None

        def __call__(self, ms):
            self.append(ms)
            return len(self) - 1 == self.stop
    it = Waits()
    runtime.setup(lambda kind, text: py.sent.append((kind, json.loads(text))), py.answer, lambda on: None, it)
    return it


# ---------------------------------------------------------------- waiting

def test_stop_ends_a_sleep_and_the_code_after_it_does_not_run(py, waits):
    waits.stop = 2
    assert not py.run("from time import sleep\nfor n in range(9):\n    print(n, end=' ')\n    sleep(0.5)")
    assert waits == [500, 500, 500] and runtime.user_ns["n"] == 2
    assert py.error["ename"] == "KeyboardInterrupt" and py.error["text"].startswith("Stopped.")


def test_what_is_printed_and_drawn_is_shown_before_the_wait(py, waits):
    seen = []
    runtime._wait = lambda ms: seen.append([kind for kind, _ in py.sent])
    py.run("import time\nfrom turtle import *\nspeed(0)\nfor n in range(300):\n    forward(1)\ntime.sleep(1)")
    assert seen[-1].count("draw") == len(py.told("draw")) > 100, "some of it was still waiting"
    seen.clear()
    py.run("tracer(0)\nforward(1)\ntime.sleep(1)")   # kept for update(), as anywhere else
    assert "draw" not in seen[-1]


def test_sleep_refuses_what_pythons_own_refuses(py, waits):
    for wrong in ("'2'", "None", "-1", "-0.5", "[1]", "float('nan')"):
        with pytest.raises((TypeError, ValueError)) as theirs:
            pythons_sleep(eval(wrong))
        assert not py.run(f"import time\ntime.sleep({wrong})")
        assert py.error["ename"] == theirs.type.__name__, wrong
        if "nan" not in wrong:
            assert py.error["evalue"] == str(theirs.value), wrong
        assert "dewcode_runtime" not in py.error["text"]
    py.run("time.sleep(0); time.sleep(True); time.sleep(2)")
    assert waits == [0, 1000, 2000]


# ---------------------------------------------------------------- what a cell shows

def test_cells_share_names_and_the_last_line_shows_its_value(py):
    assert py.run("n = 5\nn * 2")
    assert [d["text/plain"] for d in py.shown] == ["10"]
    py.run("n + 1;")
    assert py.shown == []          # a semicolon keeps it quiet, as in Jupyter
    py.run("n = n + _")
    assert py.shown == []
    py.run("n")
    assert py.shown[0]["text/plain"] == "15"


def test_a_file_shows_only_what_it_prints_and_knows_its_own_path(py, tmp_path):
    assert py.run("import os\nhere = os.path.basename(__file__)\nhere", runtime.run_file)
    assert py.shown == []
    py.run("here")   # a line of the shell, on the file's names
    assert py.shown[0]["text/plain"] == "'Lab.py'"


def test_each_run_of_a_file_starts_from_nothing(py, tmp_path, monkeypatch):
    monkeypatch.setattr(runtime.modules, "_work", str(tmp_path))
    tools = tmp_path / "parts" / "tools.py"   # in a folder, which Python remembers too
    tools.parent.mkdir()
    tools.write_text("RATE = 1")
    code = """import os, sys
from parts import tools
found = (sys.path[:], os.getcwd(), 'left' in globals())"""
    assert py.run(code, runtime.run_file)
    found = runtime.user_ns["found"]
    assert py.run("left = 1; sys.path.append('/x'); os.chdir('parts')")
    tools.write_text("RATE = 22")
    assert py.run(code, runtime.run_file)
    assert runtime.user_ns["found"] == found
    assert runtime.user_ns["tools"].RATE == 22


def test_the_band_s_cell_shares_no_names_with_the_notebook(py):
    py.run("name = 'Sam'")
    py.run("name = 'Aoife'\nname", runtime.run_aside)
    assert py.shown[0]["text/plain"] == "'Aoife'"
    py.run("name")
    assert py.shown[0]["text/plain"] == "'Sam'"


@pytest.mark.parametrize("given, src, more", [
    ("'cat.png'", "data:image/png;base64,", ""),
    ("filename='cat.png', width=100", "data:image/png;base64,", ' width="100"'),
    ("open('cat.png', 'rb').read()", "data:image/png;base64,", ""),
    ("'https://example.com/cat.jpg'", "https://example.com/cat.jpg", ""),
    ("url='https://example.com/a?b=1&c=2'", "https://example.com/a?b=1&amp;c=2", ""),
])
def test_image_takes_a_picture_every_way_jupyter_does(py, tmp_path, given, src, more):
    (tmp_path / "cat.png").write_bytes(PNG)
    assert py.run(f"from IPython.display import Image\nImage({given})")
    [data] = py.shown
    assert data["text/html"].startswith(f'<img src="{src}')
    assert more in data["text/html"]


def test_image_says_what_is_wrong_with_what_it_was_given(py, tmp_path):
    (tmp_path / "cat.png").write_text("<html>Please sign in</html>")
    assert not py.run("from IPython.display import Image\nImage('cat.png')")
    assert "isn't a picture" in py.error["text"]
    assert not py.run("Image('dog.png')")
    assert py.error["ename"] == "FileNotFoundError"


@pytest.mark.parametrize("value, kind, given", [
    ("HTML('<b>1</b>')", "text/html", "<b>1</b>"),
    ("Markdown('**1**')", "text/markdown", "**1**"),
    ("Math(r'$\\frac{1}{2}$')", "text/latex", r"$\displaystyle \frac{1}{2}$"),
])
def test_what_is_displayed_keeps_its_form(py, value, kind, given):
    py.run(f"from IPython.display import *\ndisplay({value})")
    [data] = py.shown
    assert data[kind] == given


def test_a_value_that_can_t_be_shown_doesn_t_break_its_cell(py):
    assert py.run("class Odd:\n    def __repr__(self): return 1 / 0\nOdd()")
    assert "repr failed" in py.shown[0]["text/plain"]


def test_variables_lists_the_student_s_names_and_nothing_else(py):
    py.run("""
import math
b = [1, 2]
A = "x" * 200
def f(): pass
_mine = 1
one = {"a": 1}
""")
    assert json.loads(runtime.variables()) == [
        {"name": "A", "type": "str", "value": "'" + "x" * 76 + "…", "opens": True},
        {"name": "b", "type": "list", "value": "2 items: [1, 2]", "opens": True},
        {"name": "f", "type": "function", "value": "function", "opens": False},
        {"name": "one", "type": "dict", "value": "1 item: {'a': 1}", "opens": True},
    ]


def test_what_is_in_a_value_that_is_folded_away(py):
    py.run("""
import pandas as pd
class Dog:
    def __init__(self): self.name, self.friends = "Rex", [1]
marks = {"Aoife": 71, "Ben": [1, 2]}
many = list(range(250))
bag = {7}
rex = Dog()
table = pd.DataFrame({"name": ["Aoife", "Ben"], "mark": [71, 58]})
poem = "a" * 6000
grid = table[["mark"]].to_numpy()
""")
    def inside(name):
        return json.loads(runtime.whole_of(name))
    assert inside("marks") == {"rows": [["'Aoife'", "71"], ["'Ben'", "[1, 2]"]], "more": 0}
    assert (len(inside("many")["rows"]), inside("many")["rows"][99], inside("many")["more"]) == (100, ["99", "99"], 150)
    assert inside("bag")["rows"] == [["", "7"]]
    assert inside("rex")["rows"] == [["name", "'Rex'"], ["friends", "[1]"]]
    assert inside("table") == {"head": ["", "name", "mark"], "rows": [["0", "Aoife", "71"], ["1", "Ben", "58"]], "more": 0, "moreColumns": 0}
    assert (len(inside("poem")["text"]), inside("poem")["more"]) == (5000, 1000)
    assert inside("grid")["rows"] == [["0", "71"], ["1", "58"]]
    assert inside("gone") is None
    assert "pd" not in [name for name, _ in json.loads(runtime.libraries_in_use())["libraries"]]


def test_a_name_of_the_student_s_own_is_listed_even_if_it_is_db(py):
    assert json.loads(runtime.variables()) == []
    py.run("db = 5")
    assert json.loads(runtime.variables()) == [{"name": "db", "type": "int", "value": "5", "opens": False}]


def test_a_large_value_is_counted_and_not_spelt_out_after_every_run(py):
    py.run("""
class Slow:
    asked = 0
    def __repr__(self):
        Slow.asked += 1
        return "slow"
many = [Slow()] * 1_000_000
words = {n: n for n in range(1_000_000)}
text = "x" * 1_000_000
""")
    said = {v["name"]: v["value"] for v in json.loads(runtime.variables())}
    assert said["many"].startswith("1000000 items: [slow, slow, ")
    assert said["words"].startswith("1000000 items: {0: 0, 1: 1, ")
    assert said["text"] == "'" + "x" * 76 + "…"
    py.run("Slow.asked")
    assert int(py.shown[-1]["text/plain"]) <= 100


def test_input_gives_the_code_what_was_typed(py):
    py.typed = ["Ada"]
    py.run("name = input('Name? ')\nname")
    assert py.told("input") == [{"prompt": "Name? "}]
    assert py.shown[0]["text/plain"] == "'Ada'"


def test_input_says_when_the_browser_can_t_wait_and_stop_ends_it(py):
    py.typed = [None, "\x03"]
    py.run("input()")
    assert "Reload the page once" in py.error["text"]
    py.run("input()")
    assert py.error["text"] == "Stopped."


# ---------------------------------------------------------------- errors

@pytest.mark.parametrize("code, says", [
    ("print(totl)", "doesn't know the name 'totl' yet. If a cell above makes it"),
    ("x = 1\n%timeit x", "a command for Jupyter"),
    ("!ls", "a command for Jupyter"),
    ("db.execute('select * from marks')", "That table doesn't exist yet"),
])
def test_an_error_comes_with_a_plain_sentence(py, code, says):   # each sentence: test_hints.py
    assert not py.run(code)
    assert says in py.error["hint"]


@pytest.mark.parametrize("line, wanted", [
    ("!pip install emoji", ["emoji"]),
    ("%pip install -q --upgrade 'pandas<3' emoji  # both", ["pandas<3", "emoji"]),
    ("!python3 -m pip install emoji==2", ["emoji==2"]),
    ("%matplotlib inline", None),
])
def test_what_most_jupyter_notebooks_begin_with_is_understood(py, monkeypatch, line, wanted):
    asked = []

    class Micropip:
        async def install(names):
            asked.extend(names)

    monkeypatch.setitem(sys.modules, "micropip", Micropip)
    assert py.run(f"if True:\n    {line}\n7")
    assert asked == (wanted or [])
    assert py.shown == [{"text/plain": "7"}]


def test_python_that_only_looks_like_a_jupyter_command_is_left_alone(py):
    assert py.run("matplotlib = 4\nx = (7\n%matplotlib)\nx")
    assert py.shown == [{"text/plain": "3"}]


def test_an_error_shows_the_student_s_lines_and_none_of_dewcode_s(py):
    py.run("def half(n):\n    return n / 0\n\nhalf(3)")
    text = py.error["text"]
    assert re.findall(r'File "(.*?)", line (\d+)', text) == [("<cell 1>", "4"), ("<cell 1>", "2")]
    assert "return n / 0" in text


def test_a_library_that_couldn_t_be_fetched_is_not_called_unknown(py):
    runtime.loaded("[]", "scipy")
    py.run("import scipy_that_did_not_come")
    assert "dewcode has scipy, but couldn't fetch it" in py.error["hint"]
    assert "press Run again" in py.error["hint"]


# ---------------------------------------------------------------- SQL

def rows(table):
    return [re.findall(r"<td>(.*?)</td>", row) for row in table["text/html"].split("<tr>")[2:]]


def test_sql_shows_what_the_last_statement_gives_and_python_shares_the_database(py):
    assert py.sql("create table marks (name text, mark int);\ninsert into marks values ('Zoë', 64), ('<b>', null);")
    assert py.told("note") == [{"text": "2 rows changed."}]
    py.sql("select 1; select name, mark from marks order by mark;")
    [table] = py.shown
    assert rows(table) == [["&lt;b&gt;", "NULL"], ["Zoë", "64"]]
    py.run("db.execute('select count(*) from marks').fetchone()")
    assert py.shown[0]["text/plain"] == "(2,)"


@pytest.mark.parametrize("code, statements", [
    ("select 1; select 2", 2),
    ("select ';'; -- one; two\nselect 2;", 2),
    ("/* a; b */ select 1;\n\n;;\n-- the end; really", 1),
    ("create trigger t after insert on a begin update a set b = 1; delete from c; end; select 1;", 2),
    ("-- nothing yet\n", 0),
    ("", 0),
])
def test_statements_end_where_sql_says_they_do(code, statements):
    assert len(runtime._split_sql(code)) == statements


def test_sql_that_is_wrong_says_so_and_what_came_before_it_ran(py):
    assert not py.sql("create table a (n int);\nselct 1;")
    assert "syntax error" in py.error["text"]
    assert "Check commas" in py.error["hint"]


def test_stop_reaches_a_long_sql_statement(py):
    signal.signal(signal.SIGINT, signal.default_int_handler)   # tests started in the background ignore it
    forever = "with recursive n(i) as (select 1 union all select i + 1 from n) select count(*) from n"
    for run in (lambda: py.sql(forever), lambda: py.run(f"db.execute('''{forever}''')")):
        threading.Timer(0.2, _thread.interrupt_main).start()   # what Stop does
        began = time.monotonic()
        assert not run()
        assert time.monotonic() - began < 5
        assert py.error["text"] == "Stopped."


# ---------------------------------------------------------------- the folder code runs in

def test_code_runs_and_imports_in_its_notebook_s_folder_wherever_that_moves(py, tmp_path, monkeypatch):
    for week in ("Week 1", "Week 2"):
        (tmp_path / week).mkdir()
        (tmp_path / week / f"tools_{week[-1]}.py").write_text(f"week = {week[-1]}")
        runtime.place(str(tmp_path / week))
        py.run(f"import tools_{week[-1]} as tools, os\ntools.week, os.path.basename(os.getcwd())")
        assert py.shown[0]["text/plain"] == f"({week[-1]}, '{week}')"
    assert str(tmp_path / "Week 1") not in sys.path


def test_the_runtime_is_tested_with_the_pyodide_dewcode_loads():
    [used] = re.findall(r'PYODIDE_VERSION = "([\d.]+)"', (ROOT / "app" / "config.js").read_text())
    assert f"pyodide-py=={used} " in (ROOT / "requirements-dev.txt").read_text()
