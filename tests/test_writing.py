"""Text cells, written where they are read: the words look finished as they are
typed, and what is kept is the Markdown."""

import json

from helpers import add_cell, download_as, new_notebook, shown
from playwright.sync_api import expect


def test_words_are_written_where_they_are_read(page, tmp_path):
    new_notebook(page)
    cell = add_cell(page, "text", "")
    keys = page.keyboard
    keys.type("## Shopping")
    keys.press("Enter")
    keys.type("Some **things** to buy.")
    keys.press("Enter")
    keys.type("- milk")
    keys.press("Enter")
    keys.type("rye bread")
    keys.press("Enter")
    keys.press("Enter")
    keys.type("Then home.")
    lines = cell.locator(".cm-content")
    expect(lines).not_to_contain_text("*")
    expect(lines).not_to_contain_text("#")
    keys.press("Escape")
    prose = cell.locator(".cell-prose")
    expect(prose).to_be_focused()
    expect(prose.locator("li")).to_have_text(["milk", "rye bread"])
    expect(prose.locator("p").last).to_have_text("Then home.")

    # Dragging over words opens the cell with them selected, and the bar over them.
    box = prose.locator("p").last.bounding_box()
    page.mouse.move(box["x"] + 1, box["y"] + box["height"] / 2)
    page.mouse.down()
    page.mouse.move(box["x"] + 200, box["y"] + box["height"] / 2, steps=5)
    page.mouse.up()
    page.get_by_role("toolbar", name="Formatting").get_by_role("button", name="Bold").click()
    # The cursor in bold words brings their stars back.
    expect(lines).to_contain_text("**Then home.**")

    path = tmp_path / "notes.ipynb"
    download_as(page, "alone (.ipynb)").save_as(path)
    kept = next(c for c in json.loads(path.read_text(encoding="utf-8"))["cells"] if c["cell_type"] == "markdown")
    assert "".join(kept["source"]) == "## Shopping\n\nSome **things** to buy.\n\n- milk\n- rye bread\n\n**Then home.**"


def test_opening_a_cell_moves_nothing(page):
    """The editor's lines are given the sizes the finished words have, in the
    stylesheet and in writing.js. This is what holds the two together, to about
    a quarter of a line: less than that nobody sees."""
    page.set_viewport_size({"width": 1920, "height": 1500})   # lines off the screen are only guessed at
    page.goto("#/tour")
    cells = shown(page).locator(".cell[data-kind=text]")
    cells.last.locator(".cell-prose p").first.wait_for()
    page.locator(".katex").last.wait_for(state="attached")
    page.evaluate("document.fonts.ready")
    moved = cells.evaluate_all("""async (cells) => {
      const moved = [];
      for (const cell of cells) {
        cell.scrollIntoView();
        const prose = cell.querySelector(".cell-prose");
        const height = prose.getBoundingClientRect().height;
        prose.focus();
        prose.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
        cell.querySelector(".cm-content").blur();   // no cursor, so nothing shows its Markdown
        await new Promise((done) => setTimeout(done, 50));
        const by = cell.querySelector(".cell-editor").getBoundingClientRect().height - height;
        if (Math.abs(by) > 6) moved.push([prose.textContent.slice(0, 40), by]);
      }
      return moved;
    }""")
    assert moved == []
