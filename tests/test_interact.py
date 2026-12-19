"""interact() on the page: the controls, what they run, and what is kept."""

import json

from conftest import needs_python
from helpers import add_cell, new_notebook, output, run
from playwright.sync_api import expect


@needs_python
def test_each_control_runs_the_function_again_and_replaces_what_it_showed(page):
    new_notebook(page)
    cell = add_cell(page, "python", (
        "from ipywidgets import interact\n"
        "\n"
        "@interact(n=(1, 5), colour=['red', 'blue'], word='hi', shout=False)\n"
        "def show(n, colour, word, shout):\n"
        "    text = f'{word} ' * n + colour\n"
        "    print(text.upper() if shout else text)"
    ))
    run(page, cell)
    shown = cell.locator(".widget-output")
    expect(shown).to_have_text("hi hi hi red")
    assert "<function" not in output(cell)          # the last line's value is not shown

    cell.get_by_label("n", exact=True).press("ArrowRight")
    expect(shown).to_have_text("hi hi hi hi red")
    cell.get_by_label("colour", exact=True).select_option("blue")
    expect(shown).to_have_text("hi hi hi hi blue")
    cell.get_by_label("word", exact=True).fill("yo")
    expect(shown).to_have_text("yo yo yo yo blue")
    cell.get_by_label("shout", exact=True).check()
    expect(shown).to_have_text("YO YO YO YO BLUE")
    expect(cell.locator("output")).to_have_text("4")

    # Dragging sends many changes; the last one wins and one output remains.
    for _ in range(4):
        cell.get_by_label("n", exact=True).press("ArrowLeft")
    expect(shown).to_have_text("YO BLUE")
    expect(shown.locator("pre")).to_have_count(1)


@needs_python
def test_a_plot_redraws_in_place_and_an_error_stays_under_the_controls(page):
    new_notebook(page)
    cell = add_cell(page, "python", (
        "import matplotlib.pyplot as plt\n"
        "from ipywidgets import interact\n"
        "\n"
        "def draw(power=2):\n"
        "    if power == 0:\n"
        "        raise ValueError('power must not be 0')\n"
        "    plt.plot([x ** power for x in range(10)])\n"
        "\n"
        "interact(draw, power=(0, 3))\n"
        "print('the cell carries on')"
    ))
    run(page, cell)
    shown = cell.locator(".widget-output")
    expect(shown.locator("img")).to_have_count(1)
    assert "the cell carries on" in output(cell)
    slider = cell.get_by_label("power", exact=True)
    slider.press("ArrowRight")
    expect(cell.locator("output")).to_have_text("3")
    expect(shown.locator("img")).to_have_count(1)
    slider.press("Home")
    expect(shown.locator(".error")).to_contain_text("power must not be 0")
    expect(shown.locator("img")).to_have_count(0)
    assert cell.locator(".cell-count").inner_text() == "[1]"   # the cell did not run again


@needs_python
def test_manual_controls_wait_for_their_button(page):
    new_notebook(page)
    cell = add_cell(page, "python", (
        "from ipywidgets import interact_manual, IntSlider\n"
        "\n"
        "@interact_manual(size=IntSlider(min=0, max=10, value=3, description='Size'))\n"
        "def build(size):\n"
        "    return '#' * size"
    ))
    run(page, cell)
    shown = cell.locator(".widget-output")
    button = cell.get_by_role("button", name="Run build")
    expect(button).to_have_text("Run")
    expect(shown).to_have_count(1)
    expect(shown).to_be_empty()
    cell.get_by_label("Size", exact=True).press("ArrowRight")
    expect(shown).to_be_empty()
    button.click()
    expect(shown).to_have_text("'####'")


@needs_python
def test_a_saved_notebook_keeps_the_last_result_and_says_how_to_use_the_controls(page, tmp_path):
    new_notebook(page)
    cell = add_cell(page, "python", "from ipywidgets import interact\ninteract(lambda n: n * 10, n=(1, 9))")
    run(page, cell)
    cell.get_by_label("n", exact=True).press("End")
    expect(cell.locator(".widget-output")).to_have_text("90")

    page.get_by_role("button", name="Restart").click()
    expect(cell.locator(".widget-note")).to_be_visible()
    expect(cell.get_by_label("n", exact=True)).to_be_disabled()

    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    page.reload()
    cell = page.locator(".cell").first
    expect(cell.locator(".widget-output")).to_have_text("90")
    expect(cell.get_by_label("n", exact=True)).to_be_disabled()
    expect(cell.locator("output")).to_have_text("9")
    cell.locator(".run-button").click()    # the count reads [1] before and after, so run() can't tell
    expect(cell.get_by_label("n", exact=True)).to_be_enabled(timeout=180_000)

    # Jupyter cannot draw the controls, so a copy keeps what they showed.
    page.get_by_role("button", name="Keep a copy").click()
    with page.expect_download() as info:
        page.locator("dialog button", has_text=".ipynb").click()
    path = tmp_path / "copy.ipynb"
    info.value.save_as(path)
    outputs = json.loads(path.read_text())["cells"][0]["outputs"]
    assert outputs[0]["data"]["text/plain"] == "interactive(<lambda>: n=5)"
    assert outputs[1]["data"]["text/plain"] == "50"
    # ...and the controls travel beside them, so the copy opens here with them.
    page.locator("#open-file").set_input_files(str(path))
    cell = page.locator(".cell").first
    expect(cell.locator(".widget-output")).to_have_text("50")
    expect(cell.get_by_label("n", exact=True)).to_be_disabled()
    expect(cell.locator(".widget-note")).to_be_visible()
