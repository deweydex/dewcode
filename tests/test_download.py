"""Download or share: every form a hand-in can take, in one window that
chooses the likeliest first, lists the files the code uses, and names the
file for a teacher's pile."""

import json
import zipfile

from helpers import add_cell, download_as
from playwright.sync_api import expect
from test_folders import add_files, item, named_notebook, open_row, row_menu
from test_paths import lab_beside_week_2


def window(page):
    dialog = page.get_by_role("dialog", name="Download or share")
    if not dialog.is_visible():
        page.get_by_role("button", name="Download or share").click()
    return dialog


def test_a_notebook_that_uses_files_is_offered_as_a_zip_named_for_the_pile(page, tmp_path):
    lab_beside_week_2(page, tmp_path)
    add_cell(page, "python", 'import pandas as pd\nmarks = pd.read_csv("../Week 2/marks.csv")')
    add_cell(page, "python", 'notes = open("notes.txt").read()\nmarks.to_csv("cleaned.csv")')
    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    dialog = window(page)
    expect(dialog.get_by_role("radio", name="Lab and the files it uses (.zip)")).to_be_checked()
    files = dialog.locator(".download-files li")
    expect(files.nth(0)).to_contain_text("../Week 2/marks.csv")
    expect(files.nth(0)).to_contain_text("read in cell 1")
    # A name in a string that is not there is said, not quietly dropped.
    expect(files.nth(1)).to_contain_text("notes.txt")
    expect(files.nth(1)).to_contain_text("not in Week 3")
    name = dialog.get_by_label("File name")
    expect(name).to_have_value("Week 3 - Lab.zip")
    dialog.get_by_label("Your name, for files you hand in").fill("Sam Okafor")
    expect(name).to_have_value("Sam Okafor - Week 3 - Lab.zip")
    expect(dialog.locator(".download-last")).to_have_text("Last downloaded: never")

    download = download_as(page, "and the files it uses (.zip)")
    assert download.suggested_filename == "Sam Okafor - Week 3 - Lab.zip"
    path = tmp_path / "hand-in.zip"
    download.save_as(path)
    # Unzipped, it is one folder in which the code's paths still work.
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        assert sorted(z.namelist()) == ["My work/Week 2/marks.csv", "My work/Week 3/Lab.ipynb"]
        assert z.read("My work/Week 2/marks.csv").decode() == "name,mark\nAoife,71\n"
        cells = json.loads(z.read("My work/Week 3/Lab.ipynb"))["cells"]
        assert "../Week 2/marks.csv" in "".join(cells[0]["source"])

    # The name is kept for next time, and so is the form.
    dialog = window(page)
    expect(dialog.get_by_label("Your name, for files you hand in")).to_have_value("Sam Okafor")
    expect(dialog.locator(".download-last")).to_have_text("Last downloaded: today")
    assert page.errors == []


def test_a_packed_notebook_puts_its_files_back_when_it_is_opened_here(page, tmp_path):
    lab_beside_week_2(page, tmp_path)
    add_cell(page, "python", 'import pandas as pd\npd.read_csv("../Week 2/marks.csv")')
    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    download = download_as(page, "packed inside (.ipynb)")
    assert download.suggested_filename == "Week 3 - Lab.ipynb"
    path = tmp_path / download.suggested_filename
    download.save_as(path)
    first = json.loads(path.read_text())["cells"][0]
    assert first["cell_type"] == "markdown" and "../Week 2/marks.csv" in first["attachments"]
    assert "packed inside this notebook" in "".join(first["source"])

    # On a fresh start: Week 2 gone, the notebook opened again in a new
    # folder at the top. Its file comes back at the path its code uses.
    row_menu(page, "Week 2", "Delete")
    expect(item(page, "Week 2")).to_have_count(0)
    before = page.evaluate("location.hash")
    add_files(page, [str(path)])
    # Week 3 - Lab.ipynb is Lab, and Week 3, where the notebook on show is, has a Lab.
    page.get_by_role("dialog", name="Week 3 already has a notebook called Lab").get_by_role("button", name="Keep both").click()
    page.wait_for_function("h => location.hash !== h", arg=before)
    expect(page.locator(".nb-name")).to_have_value("Lab 2")
    expect(page.locator(".cell")).to_have_count(1)   # the packing cell is not a cell here
    open_row(page, "Week 2")
    expect(item(page, "marks.csv")).to_be_visible()
    assert page.errors == []


def test_a_notebook_alone_is_first_when_it_uses_no_files_and_the_last_choice_is_kept(page, tmp_path):
    named_notebook(page, "Essay")
    add_cell(page, "python", "print('no files here')")
    dialog = window(page)
    expect(dialog.get_by_role("radio", name="Essay alone (.ipynb)")).to_be_checked()
    # Only the forms that apply are offered, with a line for someone asked for a .zip.
    expect(dialog.get_by_role("radio", name="Essay and the files it uses (.zip)")).to_have_count(0)
    expect(dialog.locator("input:disabled")).to_have_count(0)
    expect(dialog.locator(".download-files-box")).to_have_count(0)
    expect(dialog.locator(".download-no-files")).to_contain_text("Essay")
    expect(dialog.get_by_label("File name")).to_have_value("Essay.ipynb")
    # A name the student writes is the one used.
    download = download_as(page, "(.html)", file_name="Essay for marking")
    assert download.suggested_filename == "Essay for marking.html"
    dialog = window(page)
    expect(dialog.get_by_role("radio", name="A page to read (.html)")).to_be_checked()
    expect(dialog.get_by_label("File name")).to_have_value("Essay.html")
    assert page.errors == []


def test_a_notebook_sent_alone_for_want_of_files_does_not_leave_out_the_next_ones(page, tmp_path):
    lab_beside_week_2(page, tmp_path)
    add_cell(page, "python", "print('no files here')")
    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    download_as(page, "alone (.ipynb)")
    add_cell(page, "python", 'marks = open("../Week 2/marks.csv").read()')
    dialog = window(page)
    expect(dialog.get_by_role("radio", name="Lab and the files it uses (.zip)")).to_be_checked()
    # Chosen with the files in sight, alone is a choice, and is kept.
    download_as(page, "alone (.ipynb)")
    expect(window(page).get_by_role("radio", name="Lab alone (.ipynb)")).to_be_checked()
    assert page.errors == []


def test_on_a_laptop_the_download_button_is_in_sight_and_stays_put(page, tmp_path):
    page.set_viewport_size({"width": 1366, "height": 650})
    lab_beside_week_2(page, tmp_path)
    add_cell(page, "python", 'marks = open("../Week 2/marks.csv").read()\nopen("notes.txt")')
    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    dialog = window(page)
    button = dialog.get_by_role("button", name="Download", exact=True)
    expect(button).to_be_in_viewport(ratio=1)
    at = button.bounding_box()
    for form in dialog.get_by_role("radio").all():
        form.check()
        assert button.bounding_box() == at
    # What Copy a link says is in sight too.
    dialog.get_by_role("button", name="Copy a link").click()
    expect(dialog.get_by_role("status")).to_be_in_viewport(ratio=1)
    assert page.errors == []


def test_the_whole_folder_goes_as_one_zip(page, tmp_path):
    lab_beside_week_2(page, tmp_path)
    picture = tmp_path / "chart.png"
    picture.write_bytes(bytes(range(256)) * 40)
    add_files(page, [str(picture)], folder="Week 3")
    expect(item(page, "chart.png")).to_be_visible()
    download = download_as(page, "The whole of Week 3 (.zip)")
    assert download.suggested_filename == "Week 3.zip"
    path = tmp_path / "week.zip"
    download.save_as(path)
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        assert sorted(z.namelist()) == ["Week 3/Lab.ipynb", "Week 3/chart.png"]
        assert z.read("Week 3/chart.png") == bytes(range(256)) * 40
    assert page.errors == []
