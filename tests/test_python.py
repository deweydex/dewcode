"""Python in the page, when something is in its way: a school's network, a
browser without what Stop and input() need, a file named like one of Python's.

What Python shows and says is in tests/test_runtime.py, with no browser."""

import pytest
from conftest import PagesHandler, needs_python, serving
from helpers import PYTHON_START, add_cell, new_notebook, output, run
from mywork import add_files
from playwright.sync_api import expect

pytestmark = needs_python


@pytest.fixture
def plain_page(browser):
    """A page with neither the server's isolation headers nor dewcode's
    service worker, which some schools' browsers don't allow."""
    with serving(PagesHandler) as server:
        context = browser.new_context(base_url=server.url, service_workers="block")
        yield context.new_page()
        context.close()


def test_code_runs_where_the_service_worker_is_blocked_and_what_can_t_work_says_so(plain_page):
    page = plain_page
    new_notebook(page)
    assert output(run(page, add_cell(page, "python", "n = 5\nn * 2"))) == "10"
    ask = run(page, add_cell(page, "python", "input('Name? ')"))
    assert "this browser cannot pause Python to wait for typing" in output(ask)
    loop = add_cell(page, "python", "print('begun')\nwhile True: pass")
    loop.locator(".run-button").click()
    expect(loop.locator(".output")).to_contain_text("begun")
    page.locator(".stop").click()
    expect(loop.locator(".output")).to_contain_text("names your code had made are gone")
    assert "NameError" in output(run(page, add_cell(page, "python", "n")))


def test_what_a_cell_shows_comes_in_order_under_that_cell(page):
    new_notebook(page)
    first = add_cell(page, "python", """import sys, time
import pandas as pd
print("one")
display(pd.DataFrame({"two": [2]}))
print("three", file=sys.stderr)
time.sleep(0.3)
print("four", end="")
display("five")
print("six")
7""")
    second = add_cell(page, "python", "print('eight')")
    page.get_by_role("button", name="Run all").click()
    expect(second.locator(".output")).to_have_text("eight", timeout=PYTHON_START)
    words = output(first).split()
    assert [w for w in words if w.strip("'") in ("one", "two", "three", "four", "five", "six", "7")] == ["one", "two", "three", "four", "'five'", "six", "7"]


def test_a_library_loads_when_code_first_asks_for_it(page):
    new_notebook(page)
    there = "import importlib.util as u\n[n for n in ('numpy', 'pandas', 'matplotlib') if u.find_spec(n)]"
    assert output(run(page, add_cell(page, "python", there))) == "[]"
    # Typing under its import is enough for its names to be offered.
    cell = add_cell(page, "python", "")
    cell.locator(".cm-content").click()
    page.keyboard.insert_text("import numpy as np\n")
    page.keyboard.type("np.linsp")
    expect(page.locator(".cm-tooltip-autocomplete")).to_contain_text("linspace", timeout=PYTHON_START)
    page.keyboard.press("Escape")
    assert output(run(page, add_cell(page, "python", there))) == "['numpy']"
    # A file of one's own can be what imports it, and a table's chart needs matplotlib.
    add_files(page, [{"name": "helpers.py", "mimeType": "text/x-python", "buffer": b"import pandas as pd\ntable = pd.DataFrame({'n': [1, 2]})"}])
    chart = run(page, add_cell(page, "python", "import helpers\nhelpers.table.sum()"))
    expect(chart.locator(".error")).to_have_count(0)
    chart = run(page, add_cell(page, "python", "helpers.table.plot();"))
    expect(chart.locator(".output img")).to_have_count(1)
    shown = run(page, add_cell(page, "python", "import matplotlib.pyplot as plt\nplt.plot([1, 2])\nplt.show()\nprint('after')"))
    expect(shown.locator(".output img")).to_have_count(1)
    expect(shown.locator(".output > :not(.picture)")).to_have_text(["after\n"], use_inner_text=False)   # and no warning


def test_a_library_that_can_t_be_fetched_says_it_is_the_internet(page):
    page.context.route("**/sympy-*", lambda route: route.abort())
    new_notebook(page)
    cell = run(page, add_cell(page, "python", "import sympy"))
    expect(cell.locator(".hint")).to_contain_text("dewcode has sympy, but couldn't fetch it")
    page.context.unroute("**/sympy-*")
    run(page, cell)
    expect(cell.locator(".error")).to_have_count(0)


def test_files_named_like_python_s_own_don_t_stop_python_starting(page, tmp_path):
    for name in ("numbers.py", "calendar.py", "html.py"):
        (tmp_path / name).write_text("mine = True")
    new_notebook(page)
    add_files(page, [str(tmp_path / name) for name in ("numbers.py", "calendar.py", "html.py")])
    page.reload()
    cell = run(page, add_cell(page, "python", "import pandas\nimport numbers\nhasattr(numbers, 'mine')"))
    assert output(cell) == "False"   # Python's was read first, as on a computer once it is imported


def test_stop_ends_a_long_sql_statement_and_the_tables_stay(page):
    new_notebook(page)
    run(page, add_cell(page, "sql", "create table kept (n int); insert into kept values (7);"))
    loop = add_cell(page, "sql", "with recursive n(i) as (select 1 union all select i + 1 from n) select count(*) from n")
    loop.locator(".run-button").click()
    page.locator(".stop").click()
    expect(loop.locator(".output")).to_contain_text("Stopped.", timeout=15000)
    assert "7" in output(run(page, add_cell(page, "sql", "select * from kept")))
