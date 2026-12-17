"""Principle 4: the documentation runs. Every cell of the Help notebook and of
each example runs without an error it didn't mean to show."""

import json

import pytest
from conftest import ROOT, needs_python
from helpers import PYTHON_START

STARTERS = [s["file"] for s in json.loads((ROOT / "starters" / "index.json").read_text())]


def run_everything(page):
    page.get_by_role("button", name="Run all").click()
    runnable = page.locator(".cell:not([data-kind=text])")
    total = runnable.count()
    for i in range(total):
        cell = runnable.nth(i)
        while True:
            if cell.locator(".cell-count").inner_text():
                break
            if cell.locator(".input-row input").count():
                cell.locator(".input-row input").fill("1990")
                cell.locator(".input-row input").press("Enter")
            page.wait_for_timeout(150)
            if cell.locator(".error").count():
                break
    failures = []
    for i in range(total):
        cell = runnable.nth(i)
        if cell.locator(".error").count() or not cell.locator(".cell-count").inner_text():
            failures.append(f"cell {i + 1}: {cell.locator('.cm-content').first.inner_text()[:60]!r} -> {cell.locator('.output').inner_text()[:300]}")
    return failures


@needs_python
def test_every_help_cell_runs(page):
    page.set_default_timeout(PYTHON_START)
    page.goto("#/help")
    page.wait_for_selector(".read-only-note")
    assert run_everything(page) == []
    assert page.errors == []


@needs_python
@pytest.mark.parametrize("starter", STARTERS)
def test_every_example_cell_runs(page, starter):
    page.set_default_timeout(PYTHON_START)
    page.goto(f"#/start/{starter}")
    page.wait_for_url("**/#/n/*")
    page.wait_for_selector(".cell")
    # The "your turn" cells are empty on purpose: an empty cell runs and shows nothing.
    assert run_everything(page) == []
