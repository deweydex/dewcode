"""Text cells: maths written as $...$, and pictures pasted in."""

import json

from conftest import needs_python
from helpers import add_cell, download_as, new_notebook, output, run

# A red square, 4 pixels across.
PNG = "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGP4z8AARwzEcQCukw/x0F8jngAAAABJRU5ErkJggg=="

PASTE = """([editor, b64, name]) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const data = new DataTransfer();
  data.items.add(new File([bytes], name, { type: "image/png" }));
  editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
}"""


def test_maths_is_drawn_and_money_and_code_stay_as_written(page):
    new_notebook(page)
    source = (
        "The area is $\\pi r^2$, and a ticket costs $5 or $10.\n\n"
        "$$\n\\frac{a}{b}\n$$\n\n"
        "In code, `$x$` stays as typed. A slip shows where it is: $\\frac{1}{$."
    )
    cell = add_cell(page, "text", source)
    page.keyboard.press("Escape")
    prose = cell.locator(".cell-prose")
    prose.locator(".katex").first.wait_for()
    assert prose.locator(".katex").count() == 2  # the area and the fraction
    assert prose.locator(".katex-display").count() == 1
    assert prose.locator(".katex-error").count() == 1  # the slip, in red, as typed
    text = prose.inner_text()
    assert "$5 or $10" in text
    assert prose.locator("code").inner_text() == "$x$"
    # What a screen reader reads: the maths as MathML.
    assert prose.locator(".math").first.get_attribute("data-tex") == "\\pi r^2"
    assert prose.locator("math").count() >= 2


def test_maths_goes_into_a_page_to_read_as_mathml(page, tmp_path):
    new_notebook(page)
    add_cell(page, "text", "Euler: $e^{i\\pi} + 1 = 0$")
    page.keyboard.press("Escape")
    path = tmp_path / "page.html"
    download_as(page, "(.html)").save_as(path)
    html = path.read_text(encoding="utf-8")
    assert "<math" in html and "katex.css" not in html


def test_a_pasted_picture_is_kept_on_the_cell_and_in_the_ipynb(page, tmp_path):
    new_notebook(page)
    cell = add_cell(page, "text", "Before.\n")
    editor = cell.locator(".cm-content")
    editor.click()
    page.keyboard.press("ControlOrMeta+End")
    page.evaluate(PASTE, [editor.element_handle(), PNG, "image.png"])
    page.wait_for_function("el => el.textContent.includes('attachment:')", arg=editor.element_handle())
    # The words for a screen reader start selected, to be written over.
    page.keyboard.insert_text("A red square")
    assert "![A red square](attachment:picture.png)" in editor.inner_text()
    # A second picture gets a name of its own.
    page.keyboard.press("ControlOrMeta+End")
    page.evaluate(PASTE, [editor.element_handle(), PNG, "image.png"])
    page.wait_for_function("el => el.textContent.includes('picture-2.png')", arg=editor.element_handle())
    page.keyboard.press("Escape")
    pictures = cell.locator(".cell-prose img")
    assert pictures.count() == 2
    assert pictures.first.get_attribute("alt") == "A red square"
    assert pictures.first.get_attribute("src").startswith("data:image/png;base64,")
    assert page.evaluate("el => el.naturalWidth", pictures.first.element_handle()) == 4

    path = tmp_path / "notes.ipynb"
    download_as(page, "alone (.ipynb)").save_as(path)
    notes = json.loads(path.read_text(encoding="utf-8"))
    text = next(c for c in notes["cells"] if c["cell_type"] == "markdown")
    assert set(text["attachments"]) == {"picture.png", "picture-2.png"}
    assert text["attachments"]["picture.png"]["image/png"] == PNG

    # Back in, the pictures come with it.
    back = page.evaluate(
        "async (j) => (await import('./app/formats.js')).fromIpynb(j).notebook.cells[0].attachments", notes)
    assert set(back) == {"picture.png", "picture-2.png"}


def test_a_picture_whose_words_are_gone_is_left_out_of_the_ipynb(page):
    new_notebook(page)
    used = page.evaluate("""async () => {
      const { toIpynb } = await import('./app/formats.js');
      const cell = { kind: 'text', source: 'Only ![one](attachment:a.png)', attachments: { 'a.png': { 'image/png': 'AA' }, 'b.png': { 'image/png': 'BB' } } };
      return Object.keys(toIpynb({ name: 'x', cells: [cell] }).cells[0].attachments);
    }""")
    assert used == ["a.png"]


@needs_python
def test_python_can_show_a_formula(page):
    new_notebook(page)
    cell = add_cell(page, "python", 'from IPython.display import Math\nMath(r"\\frac{1}{2}")')
    run(page, cell)
    cell.locator(".output .katex").wait_for()
    assert "frac" not in output(cell)
