"""A website: its page, stylesheet and script open together, with the page they
make on the Canvas beside them, changing as they do."""

import zipfile

import pytest
from helpers import press_in_page, set_code, went_wrong_as_meant
from mywork import SHOWN, add_menu, expect_inside, held, item, lab, made, open_file, run_site, title, words
from playwright.sync_api import expect


@pytest.fixture
def site(page):
    """A new website, with its page on show."""
    page.goto("#/about")
    add_menu(page, "New website")
    expect(made(page).get_by_role("heading")).to_have_text("Hello!")
    return page


def tab(page, name):
    return page.locator(".site-tabs").get_by_role("tab", name=name)


def tabs(page):
    """What the tabs say, without the numbers of lines."""
    return page.locator(".site-tabs [role=tab]")


def wave(page):
    press_in_page(made(page).get_by_role("button", name="Wave"))


def point_at(page, thing):
    page.get_by_role("button", name="Point and change").click()
    press_in_page(made(page).locator(thing))


def test_a_new_website_is_a_folder_of_three_files_that_work_together(site):
    expect(title(site)).to_have_value("index.html")
    expect_inside(site, "My website", ["index.html", "script.js", "style.css"])
    expect(tabs(site)).to_have_text(["index.html", "style.css", "script.js"])
    expect(made(site).get_by_role("heading")).to_have_css("color", "rgb(0, 128, 128)")
    wave(site)
    expect(made(site).locator("#answer")).to_have_text("Waves so far: 1")


def test_a_change_to_the_look_or_the_words_shows_and_the_page_goes_on(site):
    wave(site)
    answer = made(site).locator("#answer")
    expect(answer).to_have_text("Waves so far: 1")
    tab(site, "style.css").click()
    set_code(site, words(site, "style.css"), "h1 { color: rgb(1, 2, 3); }")
    expect(made(site).get_by_role("heading")).to_have_css("color", "rgb(1, 2, 3)")
    tab(site, "index.html").click()
    html = held(site, "index.html").decode()
    set_code(site, words(site, "index.html"), html.replace("Hello!", "Good morning"))
    expect(made(site).get_by_role("heading")).to_have_text("Good morning")
    # The page was not started again, or this would be the first wave.
    expect(answer).to_have_text("Waves so far: 1")
    wave(site)
    expect(answer).to_have_text("Waves so far: 2")


def test_a_change_to_the_script_starts_the_page_again_and_a_slip_says_where_it_is(site):
    wave(site)
    script = held(site, "script.js").decode()
    tab(site, "script.js").click()
    set_code(site, words(site, "script.js"), script.replace("let waves = 0;", "let waves = 10;"))
    expect(made(site).locator("#answer")).to_have_text("")
    wave(site)
    expect(made(site).locator("#answer")).to_have_text("Waves so far: 11")
    set_code(site, words(site, "script.js"), script.replace("waves = waves + 1;", "waves = wavs + 1;"))
    expect(made(site).locator("#answer")).to_have_text("")
    wave(site)
    error = site.locator(".site-says .error")
    expect(error).to_contain_text("wavs is not defined")
    expect(error).to_contain_text("script.js, line 9")
    tab(site, "index.html").click()
    error.get_by_role("button", name="Go to line 9").click()
    expect(words(site, "script.js")).to_be_focused()
    went_wrong_as_meant(site, "wavs")


def test_the_page_stays_where_the_reader_was_as_it_starts_again(site):
    html = held(site, "index.html").decode()
    set_code(site, words(site, "index.html"), html.replace("</h1>", '</h1><div style="height: 3000px">Tall</div>'))
    expect(made(site).get_by_text("Tall")).to_be_attached()
    made(site).locator("html").evaluate("(it) => it.ownerDocument.defaultView.scrollTo(0, 900)")
    tab(site, "script.js").click()
    set_code(site, words(site, "script.js"), 'document.title = "Again"; document.body.append("New words");')
    expect(made(site).locator("body")).to_contain_text("New words")
    assert made(site).locator("html").evaluate("() => scrollY") == 900


def test_a_slider_changes_a_size_and_a_colour_in_the_code_and_on_the_page(site):
    tab(site, "style.css").click()
    code, heading = words(site, "style.css"), made(site).get_by_role("heading")
    code.locator(".knob", has_text="60px").click()
    slider = site.get_by_role("slider", name="font-size")
    slider.focus()
    for _ in range(12):
        site.keyboard.press("ArrowRight")
    expect(code).to_contain_text("font-size: 72px")
    expect(heading).to_have_css("font-size", "72px")
    # One undo takes it all back.
    site.keyboard.press("Escape")
    site.keyboard.press("ControlOrMeta+z")
    expect(heading).to_have_css("font-size", "60px")
    # With the keyboard: Alt+Enter at the colour, then the arrows.
    code.locator(".cm-line", has_text="color: teal").click()
    site.keyboard.press("Alt+Enter")
    expect(site.get_by_role("slider", name="Red")).to_be_focused()
    for _ in range(16):
        site.keyboard.press("ArrowRight")
    expect(code).to_contain_text("color: #108080")
    expect(heading).to_have_css("color", "rgb(16, 128, 128)")
    site.keyboard.press("Escape")
    expect(code).to_be_focused()


def test_pressing_a_thing_gathers_the_lines_it_comes_from_out_of_every_file(site):
    point_at(site, "#wave")
    expect(tab(site, "button#wave")).to_have_attribute("aria-selected", "true")
    expect(words(site, "index.html").locator(".gathered")).to_have_text(['  <button id="wave">Wave</button>'])
    expect(words(site, "style.css").locator(".gathered").first).to_have_text("button {")
    expect(words(site, "script.js").locator(".gathered").first).to_contain_text('querySelector("#wave")')
    # The rest is folded away, and a press on a fold brings it back.
    expect(words(site, "style.css")).not_to_contain_text("max-width")
    words(site, "style.css").get_by_role("button", name="other lines").first.click()
    expect(words(site, "style.css")).to_contain_text("max-width")
    # The button was pointed at, and not used.
    expect(made(site).locator("#answer")).to_have_text("")
    site.get_by_role("button", name="Done").click()
    expect(tabs(site)).to_have_text(["index.html", "style.css", "script.js"])


def test_words_typed_on_the_page_go_into_the_html_and_can_be_undone(site):
    point_at(site, "h1")
    site.get_by_role("button", name="Write on the page").click()
    expect(made(site).locator("h1")).to_be_focused()
    site.keyboard.type("Fish & chips")
    site.keyboard.press("Enter")
    expect(words(site, "index.html")).to_contain_text("<h1>Fish &amp; chips</h1>")
    expect(made(site).locator("h1")).to_have_text("Fish & chips")
    site.keyboard.press("ControlOrMeta+z")
    expect(made(site).locator("h1")).to_have_text("Hello!")
    expect(words(site, "index.html")).to_contain_text("<h1>Hello!</h1>")


def test_a_name_that_nothing_has_and_a_file_that_is_not_there_are_said_with_a_way_on(site):
    html = held(site, "index.html").decode()
    set_code(site, words(site, "index.html"), html.replace('id="wave"', 'id="waev"').replace("</head>", '  <link rel="stylesheet" href="extra.css">\n</head>'))
    says = site.locator(".site-says")
    expect(says).to_contain_text("script.js, line 2, looks for #wave")
    says.get_by_role("button", name="Make extra.css").click()
    expect(words(site, "extra.css")).to_be_focused()
    expect(title(site)).to_have_value("extra.css")
    expect(item(site, "extra.css")).to_be_visible()
    says.get_by_role("button", name="Change to #waev").click()
    expect(says).not_to_contain_text("looks for")
    tab(site, "script.js").click()
    expect(words(site, "script.js")).to_contain_text('querySelector("#waev")')
    went_wrong_as_meant(site, "Cannot read properties of null")


def test_the_page_can_be_seen_at_the_width_of_other_screens(site):
    tab(site, "style.css").click()
    set_code(site, words(site, "style.css"), "h1 { color: rgb(1, 1, 1); }\n@media (max-width: 500px) {\n  h1 { color: rgb(2, 2, 2); }\n}\n")
    screens, heading = site.get_by_role("combobox", name="Screen"), made(site).get_by_role("heading")
    for screen, colour in (("Laptop, 1280", "rgb(1, 1, 1)"), ("Phone, 390", "rgb(2, 2, 2)"), ("Where the CSS changes, 500", "rgb(2, 2, 2)")):
        screens.select_option(label=screen)
        expect(heading).to_have_css("color", colour)
        assert made(site).locator("html").evaluate("() => innerWidth") == int(screen.split(", ")[1])
    expect(site.get_by_text("Lines 2 to 4 of style.css")).to_be_visible()


def test_the_website_downloads_as_one_file_or_as_its_files(site, tmp_path):
    def download(choice):
        site.get_by_role("toolbar", name="This file").get_by_role("button", name="Download").click()
        with site.expect_download() as info:
            site.get_by_role("menuitem", name=choice).click()
        path = tmp_path / info.value.suggested_filename
        info.value.save_as(path)
        return path

    # Changed a moment ago, and in the download all the same.
    tab(site, "style.css").click()
    set_code(site, words(site, "style.css"), "h1 { color: rgb(1, 2, 3); }")
    one = download("The website as one file (.html)")
    with zipfile.ZipFile(download("The website\u2019s files (.zip)")) as pack:
        assert sorted(pack.namelist()) == ["index.html", "script.js", "style.css"]
        pack.extractall(tmp_path / "files")
    for page in (one, tmp_path / "files" / "index.html"):
        other = site.context.new_page()
        other.goto(page.as_uri())
        expect(other.get_by_role("heading")).to_have_css("color", "rgb(1, 2, 3)")
        other.get_by_role("button", name="Wave").click()
        expect(other.locator("#answer")).to_have_text("Waves so far: 1")
        other.close()
    # In the one file, each part is where a reader would look for it.
    assert "<style>\n    h1 { color: rgb(1, 2, 3); }\n  </style>" in one.read_text()


def test_any_of_its_files_opens_the_website_and_one_deleted_leaves_the_rest(page):
    lab(page, ("index.html", b'<link rel="stylesheet" href="look.css"><h1>Home</h1>'), ("look.css", b"h1 { color: rgb(1, 2, 3); }"))
    open_file(page, "look.css")
    expect(tab(page, "look.css")).to_have_attribute("aria-selected", "true")
    run_site(page)
    expect(made(page).get_by_role("heading")).to_have_css("color", "rgb(1, 2, 3)")
    # From one file to another the page goes on: it isn't loaded again.
    page.locator(SHOWN).evaluate("(it) => { it.onload = () => { document.title = 'loaded again'; }; }")
    open_file(page, "index.html")
    open_file(page, "look.css")
    expect(page).to_have_title("look.css \u00b7 dewcode")
    page.get_by_role("button", name="More for this file").click()
    page.get_by_role("menuitem", name="Delete").click()
    expect(title(page)).to_have_value("index.html")
    expect(tabs(page)).to_have_text(["index.html"])
    expect(page.locator(".site-says")).to_contain_text("Make look.css")
