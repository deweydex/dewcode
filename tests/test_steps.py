"""What is kept of a run, to step through it afterwards, in ordinary Python.
tests/rules/steps.test.js has what is made of it, and tests/test_stepping.py
the page."""

import ast
import json
import subprocess
import sys
import textwrap
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "python"))
import dewcode_steps as steps  # noqa: E402


def recorded(code, names=None, title="cell 1"):
    """What was kept of this run, and the names it left."""
    names = {} if names is None else names
    code = textwrap.dedent(code).strip()
    tree = ast.parse(code)
    compiled = compile(tree, f"<{title}>", "exec")
    steps.begin(compiled, steps.text_of(code, tree, title), names)
    error = None
    try:
        exec(compiled, names)
    except Exception as e:
        error = e
    return json.loads(steps.end(error).as_json()), names


def lines(kept):
    return [step["line"] for step in kept["steps"]]


def values(kept, name):
    """What a name was, each time it changed, in any table."""
    return [value for step in kept["steps"] for _, called, value in step.get("names", []) if called == name]


def test_each_line_is_a_step_with_what_it_changed():
    kept, _ = recorded("""
        total = 0
        for price in [4, 12]:
            total = total + price
        done = True
    """)
    assert lines(kept) == [1, 2, 3, 2, 3, 2, 4]
    assert values(kept, "total") == ["0", "4", "16"]
    assert values(kept, "price") == ["4", "12"]


def test_the_test_on_an_if_or_a_while_says_how_it_came_out():
    kept, _ = recorded("""
        n = 0
        while n < 2:
            if n == 1:
                last = True
            elif n == 0:
                last = False
            n = n + 1
        if n: n = 5
        if n > 9:
            n = 9
    """)
    assert [(step["line"], step["test"]) for step in kept["steps"] if "test" in step] == [
        (2, True), (3, False), (5, True), (2, True), (3, True), (2, False)]


def test_a_function_is_gone_into_and_gives_back():
    kept, _ = recorded("""
        def double(n):
            twice = n * 2
            return twice

        answer = double(4)
    """)
    assert lines(kept) == [1, 1, 2, 3, 5]
    into = kept["steps"][1]
    assert (into["into"], into["from"], into["names"]) == ("double", 5, [[1, "n", "4"]])
    assert kept["steps"][3]["back"] == "8"
    assert values(kept, "answer") == ["8"]


def test_a_function_from_another_cell_is_gone_into_and_a_librarys_is_not():
    _, names = recorded("def half(n):\n    return n / 2", title="cell 1")
    kept, _ = recorded("import json\nwords = json.dumps([half(3)])", names, title="cell 2")
    assert [code["title"] for code in kept["codes"]] == ["cell 2", "cell 1"]
    assert [step["into"] for step in kept["steps"] if "into" in step] == ["half"]
    assert values(kept, "words") == ["'[1.5]'"]


def test_a_list_that_changes_inside_a_function_changes_for_all_who_have_it():
    kept, _ = recorded("""
        def add(things):
            things.append(3)

        shopping = [1]
        add(shopping)
    """)
    changed = next(step for step in kept["steps"] if step["line"] == 2)
    assert sorted(changed["names"]) == [[0, "shopping", "[1, 3]"], [1, "things", "[1, 3]"]]


def test_an_error_is_at_the_line_that_met_it():
    kept, _ = recorded("""
        def share(total, people):
            return total / people

        share(10, 0)
    """)
    assert kept["steps"][-1]["bad"] == "ZeroDivisionError: division by zero"
    assert lines(kept)[-1] == 2


def test_code_that_never_began_has_no_steps():
    """With a mistake in how it is written, as the first cell of a day may be."""
    script = "import dewcode_steps as steps; assert steps.end(SyntaxError()) is None"
    subprocess.run([sys.executable, "-c", script], cwd=ROOT / "python", check=True)


def test_a_long_run_goes_on_at_full_speed_and_ends_as_it_would_have():
    began = time.perf_counter()
    kept, names = recorded("""
        total = 0
        for n in range(300_000):
            total += n
    """)
    assert names["total"] == sum(range(300_000))
    assert len(kept["steps"]) <= steps.MOST + 1
    assert time.perf_counter() - began < 5
    last = kept["steps"][-1]   # and it says how things were at the end
    assert last["after"] == "long"
    assert [0, "total", str(names["total"])] in last["names"]


def test_code_that_reads_the_clock_is_not_slowed():
    kept, names = recorded("""
        import time
        start = time.perf_counter()
        for n in range(20_000):
            pass
        took = time.perf_counter() - start
    """)
    assert kept["steps"][-1]["after"] == "clock"
    assert len(kept["steps"]) < 5
    assert names["took"] < 0.5
