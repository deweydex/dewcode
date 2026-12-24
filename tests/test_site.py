"""Around the notebook: About, links, addresses, settings. No Python needed."""

import re

import pytest
from conftest import ROOT
from playwright.sync_api import expect


def test_the_pages_about_dewcode_lead_to_each_other_and_open_at_a_section(page):
    page.goto("#/about")
    links = page.get_by_role("navigation", name="Pages about dewcode")
    pages = [a.get_attribute("href") for a in links.get_by_role("link").all() if a.get_attribute("href") != "#/"]
    assert len(pages) > 1
    for address in pages:
        links.locator(f"a[href='{address}']").click()
        expect(links.locator("[aria-current=page]")).to_have_attribute("href", address)
        name = links.locator("[aria-current=page]").inner_text()
        expect(page.locator("main").get_by_role("heading", level=1)).to_have_text(name)
        # Each section in its list, and each link from one page into another,
        # lands on a heading that is there.
        for to in page.locator("main a[href^='#/']").evaluate_all("as => as.map(a => a.getAttribute('href'))"):
            _, head, *section = to.split("/")
            if f"#/{head}" == address and section:
                page.evaluate("h => { location.hash = h; }", to)
                expect(page.locator(f"main h2[id='{section[0]}']")).to_be_focused()
    # A link to a section opens the page there.
    page.goto("#/about/privacy")
    expect(page.locator("main h2#privacy")).to_be_in_viewport()
    assert page.errors == []


def test_every_address_outside_dewcode_is_named_in_config_only():
    """Moving to dewcode.ie, or dewlab moving, is a change to app/config.js alone."""
    for path in [*(ROOT / "app").glob("*.js"), ROOT / "index.html"]:
        if path.name == "config.js":
            continue
        text = path.read_text()
        for host in ("github.com/deweydex", "deweydex.github.io", "cdn.jsdelivr.net"):
            assert host not in text, f"{path.name} names {host}; put it in app/config.js"


def test_teach_with_dewcode_says_what_the_code_does():
    """The amounts and addresses a school relies on are the ones in the code."""
    html = (ROOT / "index.html").read_text()
    teach = html.split('<template id="teach-template">')[1].split("</template>")[0]

    def number(path, pattern):
        return int(re.search(pattern, (ROOT / path).read_text()).group(1))
    assert f"{number('app/formats.js', r'PACK_LIMIT = (\d+) \* 1024 \* 1024')} MB at most" in teach
    assert f"over {number('app/downloadwindow.js', r'SHARE_WARN_LENGTH = (\d+)'):,} characters" in teach
    assert f"for {number('app/work.js', r'KEEP_DAYS = (\d+)')} days" in teach
    assert f"over {number('app/disk.js', r'BIGGEST = (\d+) \* 1024 \* 1024')} MB" in teach
    # dewcode itself asks one other site for things, where Python is, which the
    # page takes from config.js. A new one would have to be on the list too.
    code = [*(ROOT / "app").glob("*.js"), *(ROOT / "engine").glob("*.js"), *(ROOT / "python").glob("*.py"), ROOT / "sw.js"]
    text = "\n".join(line for path in code if path.name != "config.js" for line in path.read_text().splitlines() if not re.match(r"\s*(//|\*|#)", line))
    assert set(re.findall(r"https://([\w.-]+)", text)) <= {"www.w3.org"}
    assert "data-python" in teach


@pytest.mark.parametrize("address, says", [
    ("#/n/not-a-notebook", "kept in the browser they were made in"), ("#/f/not-a-file", "kept in the browser they were added in"),
    ("#/share/cut-short", "damaged or cut short"), ("#/start/not-an-example.ipynb", "isn't one of dewcode's"),
    ("#/nowhere", "no page at this address"), ("#/n/", "no notebook"), ("#/share/", "damaged or cut short"),
])
def test_no_address_leads_to_a_dead_end(page, address, says):
    page.goto(address)
    expect(page.get_by_role("heading", name="Not here")).to_be_visible()
    expect(page.locator("main")).to_contain_text(says)
    page.get_by_role("link", name="Back to your newest notebook").click()
    expect(page.locator("#cells .cell").first).to_be_visible()
    assert page.errors == []


def test_theme_and_accent_apply_before_the_page_draws(page):
    page.goto("/")
    page.evaluate("localStorage.setItem('dewcode:settings', JSON.stringify({theme: 'dark', accent: 'moss', panelWidth: 420}))")
    page.reload()
    root = page.locator("html")
    assert root.get_attribute("data-theme") == "dark"
    assert root.get_attribute("data-accent") == "moss"
    paper = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()")
    accent = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()")
    assert paper == "#131a29"
    assert accent == "#8fd18f"  # moss, in its dark-theme value
    assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--panel-width').trim()") == "420px"


def test_the_look_chosen_is_there_before_the_page_draws(page):
    page.goto("/")
    page.evaluate("localStorage.setItem('dewcode:settings', JSON.stringify({theme: 'dark', textSize: 20}))")
    page.reload()
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    # The look as <body> arrives, which is before any of the page's modules run.
    page.add_init_script("""
      new MutationObserver((_, watch) => {
        if (!document.body) return;
        watch.disconnect();
        const root = document.documentElement;
        window.firstLook = [root.dataset.theme, root.style.getPropertyValue("--text-size")];
      }).observe(document, { childList: true, subtree: true });
    """)
    page.reload()
    assert page.evaluate("window.firstLook") == ["dark", "20px"]


def test_light_theme_is_light_even_on_a_dark_computer(browser, site_url):
    context = browser.new_context(base_url=site_url, color_scheme="dark")
    page = context.new_page()
    page.goto("/")
    assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()") == "#131a29"
    page.evaluate("localStorage.setItem('dewcode:settings', JSON.stringify({theme: 'light'}))")
    page.reload()
    assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()") == "#fbfcfe"
    context.close()
