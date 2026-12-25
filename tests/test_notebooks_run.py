"""The documentation runs. Every cell of the Tour and of
each example runs without an error it didn't mean to show."""

import json

import pytest
from conftest import ROOT, needs_python
from helpers import PYTHON_START, shown

EXAMPLES = [s["file"] for s in json.loads((ROOT / "examples" / "index.json").read_text())]


# What the notebook is doing, read from the page: an input() waiting, a cell
# that failed, or every cell run. None while it is still working.
STATE = """() => {
  const cells = [...document.querySelectorAll('.cell:not([data-kind=text])')];
  if (document.querySelector('.input-row input')) return 'input';
  if (cells.some((c) => c.querySelector('.error'))) return 'failed';
  if (cells.every((c) => c.querySelector('.cell-count').textContent)) return 'done';
  return null;
}"""


def run_everything(page):
    """Run all, answering input() when it asks, until every cell has run or one fails."""
    page.get_by_role("button", name="Run all").click()
    while page.wait_for_function(STATE).json_value() == "input":
        field = page.locator(".input-row input")
        field.fill("1990")
        field.press("Enter")
    failures = []
    for cell in shown(page).locator(".cell:not([data-kind=text])").all():
        if cell.locator(".error").count() or not cell.locator(".cell-count").inner_text():
            code = cell.locator(".cm-content").first.inner_text()[:60]
            failures.append(f"{code!r} -> {cell.locator('.output').inner_text()[:300]}")
    return failures


@needs_python
def test_every_tour_cell_runs(page):
    """The cell tagged raises-exception (Jupyter's own tag) shows an error on
    purpose, and is the last code cell, so Run all reaches the rest first."""
    tour = json.loads((ROOT / "notebooks" / "tour.ipynb").read_text())
    meant = ["".join(c["source"])[:60] for c in tour["cells"] if "raises-exception" in c["metadata"].get("tags", [])]
    assert len(meant) == 1
    page.set_default_timeout(PYTHON_START)
    page.goto("#/tour")
    page.wait_for_selector(".read-only-note")
    failures = run_everything(page)
    assert len(failures) == 1 and failures[0].startswith(repr(meant[0])), failures
    assert page.errors == []


@needs_python
@pytest.mark.parametrize("example", EXAMPLES)
def test_every_example_cell_runs(page, example):
    page.set_default_timeout(PYTHON_START)
    page.goto(f"#/start/{example}")
    page.wait_for_url("**/#/n/*")
    page.wait_for_selector(".cell")
    # The "your turn" cells are empty on purpose: an empty cell runs and shows nothing.
    assert run_everything(page) == []
