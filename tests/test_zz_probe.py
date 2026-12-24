"""A probe, not to be merged: does an endless script freeze the page around it?"""
import time

import pytest
from helpers import add_cell, new_notebook, run


@pytest.mark.parametrize("n", range(10))
@pytest.mark.parametrize("kind", ["javascript", "web"])
def test_probe(page, browser, kind, n):
    new_notebook(page)
    page.set_default_timeout(8000)
    cdp = browser.new_browser_cdp_session()

    def renderers():
        return sorted((x["id"], round(x["cpuTime"], 1)) for x in cdp.send("SystemInfo.getProcessInfo")["processInfo"] if x["type"] == "renderer")

    if kind == "javascript":
        run(page, add_cell(page, "javascript", "var n = 20"), timeout=10000)
        if n % 2:
            cell = add_cell(page, "javascript", "new Promise(() => {})")
            cell.locator(".run-button").click()
            page.get_by_role("button", name="Stop").click()
            run(page, add_cell(page, "javascript", "var n = 20"), timeout=10000)
        cell = add_cell(page, "javascript", "while (true) {}")
    else:
        cell = add_cell(page, "web", "<h1>Hi</h1>", js="while (true) {}")
    before = renderers()
    start = time.time()
    said = "ok"
    try:
        cell.locator(".run-button").click(timeout=6000)
    except Exception as e:
        said = str(e).split("\n")[0]
    took = round(time.time() - start, 2)
    time.sleep(1)
    after = renderers()
    kinds = [(t["type"], t["url"][:24]) for t in cdp.send("Target.getTargets")["targetInfos"] if t["type"] in ("page", "iframe")]
    print(f"\nPROBE {kind} {n} {browser.version} click {said} in {took}s before {before} after {after} {kinds}", flush=True)
