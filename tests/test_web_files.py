"""A Web cell's page uses the files in My work by the paths its code names,
as Python does: shown under the cell, in a tab, and in every download."""

import json
import struct
import zipfile
import zlib

import pytest
from conftest import needs_python
from helpers import add_cell, download_as, new_notebook, output, run, set_code
from playwright.sync_api import expect
from test_folders import add_files, item, named_notebook, new_folder, notebook_here


def png(width: int, height: int = 4) -> bytes:
    """A plain picture this wide, so a test can tell which one is showing."""
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    rows = (b"\0" + b"\x27\x47\xb5" * width) * height
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


CAT, DOG, PAPER = 40, 60, 80  # each picture's width

LOOK_CSS = '/* url(nothing.png) in a comment is not a file */\n@import "type.css";\n.card { background: url("../images/paper.png"); }\n'
TOOLS_JS = 'function double(n) { return n * 2; }\n\nfunction slip() { return noSuchName; }\n'


@pytest.fixture
def lab(page, tmp_path):
    """My work holds images (cat.png, paper.png) and Week 3 (dog.png, marks.csv,
    look.css, type.css, tools.js), with the notebook Lab in Week 3 on show."""
    files = {"images": {"cat.png": png(CAT), "paper.png": png(PAPER)},
             "Week 3": {"dog.png": png(DOG), "marks.csv": "name,mark\nAoife,71\nZoë,64\n".encode(),
                        "look.css": LOOK_CSS.encode(), "type.css": b"h1 { color: rgb(1, 2, 3); }\n", "tools.js": TOOLS_JS.encode()}}
    named_notebook(page, "Start")
    for folder, held in files.items():
        new_folder(page, folder)
        (tmp_path / folder).mkdir()
        for name, data in held.items():
            (tmp_path / folder / name).write_bytes(data)
        add_files(page, [str(tmp_path / folder / name) for name in held], folder=folder)
        for name in held:
            expect(item(page, name)).to_be_attached()
    notebook_here(page, "Week 3", "Lab")
    return page


def page_of(cell):
    return cell.locator("iframe.web-frame").content_frame


def width(picture):
    """The picture's own width once it has loaded: 0 is a broken picture."""
    return picture.evaluate("async (el) => { if (!el.complete) await new Promise((done) => { el.onload = el.onerror = done; }); return el.naturalWidth; }")


def paper_behind(place):
    """The width of the picture behind an element, from its style as drawn."""
    return place.evaluate("""async (el) => {
      const picture = new Image();
      picture.src = /url\\("(.*)"\\)/.exec(getComputedStyle(el).backgroundImage)[1];
      await picture.decode();
      return picture.naturalWidth; }""")


def from_menu(page, cell, choice):
    cell.get_by_role("button", name="More for this cell").click()
    page.get_by_role("menuitem", name=choice).click()


def download_page(page, cell, form, tmp_path):
    from_menu(page, cell, "Download the page…")
    with page.expect_download() as info:
        page.get_by_role("dialog", name="Download the page").get_by_role("button", name=form).click()
    path = tmp_path / info.value.suggested_filename
    info.value.save_as(path)
    return path


HTML = """<link rel="stylesheet" href="look.css">
<script src="tools.js"></script>
<h1 class="card">Pets</h1>
<img id="cat" src="../images/cat.png" alt="A cat">
<img id="dog" src=dog.png alt="A dog">
<p id="doubled"></p>
<p id="marks"></p>
<img id="later" alt="Chosen by the script">
"""
JS = """document.getElementById("doubled").textContent = double(21);
fetch("marks.csv").then((r) => r.text()).then((text) => { document.getElementById("marks").textContent = text; });
document.getElementById("later").src = "../images/cat.png";
"""


def expect_whole(shown):
    """The page of HTML and JS above, with everything it names there."""
    expect(shown.locator("#marks")).to_contain_text("Zoë,64")
    expect(shown.locator("#doubled")).to_have_text("42")
    assert [width(shown.locator(f"#{name}")) for name in ("cat", "dog", "later")] == [CAT, DOG, CAT]
    assert shown.locator("h1").evaluate("el => getComputedStyle(el).color") == "rgb(1, 2, 3)"


def test_a_page_uses_the_files_its_code_names(lab):
    cell = add_cell(lab, "web", HTML, css="#marks { background: url(../images/paper.png); }", js=JS)
    run(lab, cell)
    shown = page_of(cell)
    expect_whole(shown)
    # A stylesheet's own addresses count from the stylesheet.
    assert paper_behind(shown.locator("h1")) == PAPER
    assert paper_behind(shown.locator("#marks")) == PAPER
    expect(cell.locator(".output .error")).to_have_count(0)
    # The page is closed off as it always was.
    assert cell.locator("iframe.web-frame").get_attribute("sandbox") == "allow-scripts allow-modals"
    assert lab.errors == []


def test_javascript_reads_and_shows_files_however_it_names_them(lab):
    js = """const show = (id, text) => { document.getElementById(id).textContent = text; };
const ask = new XMLHttpRequest();
ask.open("GET", "./marks.csv");
ask.onload = () => show("asked", ask.responseText.split("\\n")[1]);
ask.send();
document.getElementById("a").setAttribute("src", "dog.png");
document.getElementById("b").innerHTML = '<img src="dog.png">';
document.getElementById("c").style.backgroundImage = "url(dog.png)";
const pet = document.getElementById("pet");
pet.onclick = () => { pet.src = pet.getAttribute("src") === "dog.png" ? "../images/cat.png" : "dog.png"; };
show("said", new URL(pet.src).pathname.split("/").pop());"""
    cell = add_cell(lab, "web", '<p id="asked"></p><img id="a"><div id="b"></div><div id="c">c</div><img id="pet" src="dog.png"><p id="said"></p>', js=js)
    run(lab, cell)
    shown = page_of(cell)
    expect(shown.locator("#asked")).to_have_text("Aoife,71")
    expect(shown.locator("#b img")).to_have_count(1)
    assert width(shown.locator("#a")) == width(shown.locator("#b img")) == paper_behind(shown.locator("#c")) == DOG
    # Asked what a picture shows, the page answers as it would on a website.
    expect(shown.locator("#said")).to_have_text("dog.png")
    # A click reaches a frame only once the browser has drawn it.
    shown.locator("body").evaluate("() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)))")
    for seen in (CAT, DOG):
        shown.locator("#pet").click()
        assert width(shown.locator("#pet")) == seen
    expect(cell.locator(".output .error")).to_have_count(0)
    assert lab.errors == []


def test_errors_count_lines_in_the_file_they_are_in(lab):
    cell = add_cell(lab, "web", HTML, js='fetch("marks.csv");\nsetTimeout(slip);\nalsoMissing();')
    run(lab, cell)
    errors = cell.locator(".output .error")
    expect(errors.filter(has_text="alsoMissing")).to_contain_text("JavaScript, line 3")
    expect(errors.filter(has_text="noSuchName")).to_contain_text("tools.js, line 3")


def test_a_file_that_is_not_there_is_named_under_the_page(lab):
    asked = []
    lab.on("request", lambda r: asked.append(r.url))
    cell = add_cell(lab, "web", '<p>Pets</p>\n<img src="cat.png">\n<img src="https://example.com/x.png"><a href="mailto:a@example.com">a</a>',
                    css="p { background: url(images/PAPER.png); }",
                    js='fetch("survey.csv").then((r) => console.log(r.status));')
    run(lab, cell)
    said = cell.locator(".output .error .missing")
    expect(cell.locator(".output .stream")).to_have_text("404")   # as a website answers
    expect(said).to_have_count(3)                                 # nothing said of the web addresses
    cat = said.filter(has_text="cat.png")
    expect(cat).to_contain_text("in /work/Week 3/, but it is in /work/images/")
    expect(cat).to_contain_text('From Lab, its path is "../images/cat.png"')
    expect(cat).to_contain_text("HTML, line 2")
    expect(said.filter(has_text="PAPER.png")).to_contain_text("capitals differ")
    expect(said.filter(has_text="survey.csv")).to_contain_text("nothing called survey.csv in My work")
    # What is missing is not asked of the site dewcode is on.
    assert not [url for url in asked if url.split("/")[-1] in ("cat.png", "PAPER.png", "survey.csv")]
    # Moved to where the page looks, it shows when the cell runs again.
    cat.get_by_role("button", name="Move it here").click()
    expect(said.filter(has_text="Moved cat.png")).to_be_visible()
    run(lab, cell)
    expect(said).to_have_count(2)
    assert width(page_of(cell).locator("img").first) == CAT
    assert lab.errors == []


def test_a_name_put_together_as_the_page_runs_is_explained(lab):
    cell = add_cell(lab, "web", '<img id="pet">', js='document.getElementById("pet").src = "dog" + ".png";')
    run(lab, cell)
    expect(cell.locator(".output .error .missing")).to_contain_text("dog.png, a name its JavaScript put together")
    set_code(lab, cell.locator(".cm-content").nth(2), 'const pets = ["dog.png"];\ndocument.getElementById("pet").src = "dog" + ".png";')
    run(lab, cell)
    assert width(page_of(cell).locator("#pet")) == DOG
    expect(cell.locator(".output .error")).to_have_count(0)


def test_a_link_never_leaves_the_page_blank(page):
    new_notebook(page)
    cell = add_cell(page, "web", '<h1>Home</h1><a href="about.html">About</a> <a href="https://example.com/">Elsewhere</a> <a href="#end">End</a><p id="end">The end</p>')
    run(page, cell)
    shown = page_of(cell)
    said = cell.locator(".output .link-note")
    shown.get_by_role("link", name="About").click()
    expect(said).to_contain_text("about.html")
    shown.get_by_role("link", name="Elsewhere").click()
    expect(said.get_by_role("link")).to_have_attribute("href", "https://example.com/")
    shown.get_by_role("link", name="End").click()
    expect(shown.get_by_role("heading", name="Home")).to_be_visible()
    expect(said).to_have_count(1)


def test_a_page_in_a_tab_of_its_own_has_its_files(lab):
    cell = add_cell(lab, "web", f'{HTML}<img src="cat.png">', js=JS)
    with lab.context.expect_page() as opened:
        from_menu(lab, cell, "Open the page in a new tab")
    tab = opened.value
    expect_whole(tab.frame_locator("iframe"))
    expect(tab.get_by_role("status")).to_contain_text("cat.png")   # the one that isn't there


def test_a_page_downloaded_as_one_file_carries_its_files(lab, tmp_path):
    cell = add_cell(lab, "web", HTML, js=JS)
    path = download_page(lab, cell, "One file", tmp_path)
    lab.goto(path.as_uri())
    expect_whole(lab)
    assert paper_behind(lab.locator("h1")) == PAPER
    assert lab.errors == []


def test_a_page_downloaded_as_separate_files_opens_with_no_dewcode(lab, tmp_path):
    cell = add_cell(lab, "web", HTML, js=JS)
    path = download_page(lab, cell, "Separate files", tmp_path)
    folder = tmp_path / "site"
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        names = set(z.namelist())
        z.extractall(folder)
    # Its code climbs out of Week 3, so the .zip starts from the folder above
    # and every path still leads where it did.
    assert {"Week 3/index.html", "Week 3/dog.png", "Week 3/marks.csv", "Week 3/type.css", "images/cat.png", "images/paper.png"} <= names
    assert (folder / "images" / "cat.png").read_bytes() == png(CAT)
    assert 'src="../images/cat.png"' in (folder / "Week 3" / "index.html").read_text()
    # Opened as a plain file, where a browser lets no script read another
    # file: the page has its marks all the same.
    lab.goto((folder / "Week 3" / "index.html").as_uri())
    expect_whole(lab)
    assert paper_behind(lab.locator("h1")) == PAPER
    assert lab.errors == []


def test_separate_files_keep_the_students_own_stylesheet(page, tmp_path):
    new_notebook(page)
    (tmp_path / "style.css").write_text("h1 { color: rgb(1, 2, 3); }")
    add_files(page, [str(tmp_path / "style.css")])
    expect(item(page, "style.css")).to_be_attached()
    cell = add_cell(page, "web", '<link rel="stylesheet" href="style.css"><h1>Hello</h1><p>Hi</p>', css="p { color: rgb(4, 5, 6); }")
    path = download_page(page, cell, "Separate files", tmp_path)
    with zipfile.ZipFile(path) as z:
        assert "index.html" in z.namelist()   # no path climbs, so the page is at the top
        assert z.read("style.css").decode() == "h1 { color: rgb(1, 2, 3); }"
        z.extractall(tmp_path / "site")
    page.goto((tmp_path / "site" / "index.html").as_uri())
    assert page.locator("h1").evaluate("el => getComputedStyle(el).color") == "rgb(1, 2, 3)"
    assert page.locator("p").evaluate("el => getComputedStyle(el).color") == "rgb(4, 5, 6)"


def test_a_hand_in_and_a_page_to_read_hold_the_pages_files(lab, tmp_path):
    add_cell(lab, "web", HTML)
    lab.wait_for_selector(".saved-note:text('Saved in this browser')")
    path = tmp_path / "hand-in.zip"
    download_as(lab, "and the files it uses (.zip)").save_as(path)
    with zipfile.ZipFile(path) as z:
        held = set(z.namelist())
        assert json.loads(z.read("My work/Week 3/Lab.ipynb"))
    # type.css and paper.png are named only by look.css.
    assert held == {"My work/Week 3/Lab.ipynb", "My work/images/cat.png", "My work/images/paper.png"} | {
        f"My work/Week 3/{name}" for name in ("dog.png", "look.css", "type.css", "tools.js")}
    path = tmp_path / "read.html"
    download_as(lab, "(.html)").save_as(path)
    lab.goto(path.as_uri())
    shown = lab.locator(".cell[data-kind=web] iframe").content_frame
    assert width(shown.locator("#cat")) == CAT
    assert shown.locator("h1").evaluate("el => getComputedStyle(el).color") == "rgb(1, 2, 3)"


def test_moving_a_picture_a_page_shows_warns_first(lab):
    add_cell(lab, "web", '<img src="../images/cat.png">')
    lab.wait_for_selector(".saved-note:text('Saved in this browser')")
    item(lab, "images").locator(":scope > .tree-row .library-more").click()
    lab.get_by_role("menuitem", name="Move to…").click()
    lab.get_by_role("dialog").get_by_label("Week 3").check()
    lab.get_by_role("dialog").get_by_role("button", name="Move").click()
    expect(lab.get_by_role("dialog", name="This will break a path in your code")).to_contain_text("../images/cat.png")


def test_addresses_are_found_and_the_rest_of_the_code_is_left_as_written(page):
    page.goto("/")
    seen = page.evaluate("""async () => {
      const { inHtml, inCss, inJs, pathIn } = await import("/app/addresses.js");
      const found = [];
      const visit = (address, as, line) => { if (as === "file") { found.push(`${address}:${line}`); return "NEW"; } };
      const html = `<!-- <img src="no.png"> -->
<img alt="a > b" src='one.png' srcset="two.png, three.png 2x">
<video poster=four.png></video><div style="background: url('five.png')"></div>
<style>p { background: url(six.png) } /* url(no.png) */</style>
<script>const s = '<img src="no.png">';</script><textarea><img src="no.png"></textarea>
<a href="page.html">p</a><img src="a&amp;b.png">`;
      const out = inHtml(html, visit);
      return { found, out, same: inHtml(html, () => null) === html,
        paths: ["./a/../b.png?v=2#x", "../my%20cat.png", "https://x.org/a.png", "//x.org/a", "data:,a", "#top", "mailto:a@b.c", "img\\\\cat.png"].map(pathIn) };
    }""")
    assert seen["found"] == ["one.png:2", "two.png:2", "three.png:2", "four.png:3", "five.png:3", "six.png:4", "a&b.png:6"]
    assert seen["same"]
    assert seen["out"].count("NEW") == 7 and seen["out"].count("no.png") == 4 and 'alt="a > b"' in seen["out"]
    assert seen["paths"] == ["b.png", "../my cat.png", None, None, None, None, None, "img/cat.png"]


@needs_python
def test_a_picture_python_has_just_written_shows_in_the_page_below(lab):
    python = add_cell(lab, "python", 'data = open("dog.png", "rb").read()\nopen("plot.png", "wb").write(data)\nprint("written")')
    web = add_cell(lab, "web", '<img src="plot.png">')
    run(lab, web)
    expect(web.locator(".output .missing")).to_contain_text("plot.png")
    lab.get_by_role("button", name="Run all").click()
    expect(python.locator(".output")).to_contain_text("written", timeout=180_000)
    expect(web.locator(".output .missing")).to_have_count(0, timeout=60_000)
    assert width(page_of(web).locator("img")) == DOG
    # Drawn again by Python, the new picture shows when the Web cell runs again.
    set_code(lab, python.locator(".cm-content"), 'open("plot.png", "wb").write(open("../images/cat.png", "rb").read())')
    run(lab, python)
    run(lab, web)
    assert width(page_of(web).locator("img")) == CAT
    assert "Error" not in output(python)
