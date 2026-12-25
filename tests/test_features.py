"""What dewcode can do: the page of features, each with a clip to watch and
somewhere to try it. No Python needed. The clips are made by
tools/record_clips.py."""

import json
import re

from conftest import ROOT
from helpers import shown
from playwright.sync_api import expect

BUDGET = 5 * 1024 * 1024   # bytes, all the clips together
MOST = 500 * 1024          # and any one file


def features():
    """Each feature on the page, read from the code: [{ id, tour, show, start }]."""
    lines = re.findall(r'^    \{ id: "\w+", title: .*\},$', (ROOT / "app" / "features.js").read_text(), re.M)
    assert len(lines) > 10
    return [dict(re.findall(r'\b(id|tour|show|start): "([^"]+)"', line)) for line in lines]


def playing(page):
    return page.evaluate("[...document.querySelectorAll('.clip video')].filter((v) => !v.paused).length")


def test_every_feature_has_its_clip_and_they_are_light():
    names = {f"{f['id']}.{end}" for f in features() for end in ("webm", "mp4", "webp")}
    there = {f.name: f.stat().st_size for f in (ROOT / "clips").iterdir()}
    assert names == set(there), "run: python tools/record_clips.py"
    assert all(0 < size < MOST for size in there.values()), there
    assert sum(there.values()) < BUDGET


def test_a_clip_plays_when_it_is_reached_and_can_be_paused(page):
    page.goto("#/features")
    clip = page.locator(".clip").first
    assert playing(page) == 0
    clip.evaluate("c => c.scrollIntoView({ block: 'center' })")
    pause = clip.get_by_role("button", name="Pause the clip")
    expect(pause).to_be_visible()
    assert playing(page) == 1  # and no other
    pause.click()
    expect(clip.get_by_role("button", name="Play the clip")).to_be_visible()
    assert playing(page) == 0
    assert page.errors == []


def test_nothing_moves_for_someone_who_asked_for_less_motion_until_they_press_play(page):
    page.emulate_media(reduced_motion="reduce")
    page.goto("#/features")
    clips = page.locator(".clip")
    for i in range(3):
        clips.nth(i).evaluate("c => c.scrollIntoView({ block: 'center' })")
        page.wait_for_timeout(300)
        assert page.locator(".clip video").count() == 0
    clips.nth(2).get_by_role("button", name="Play the clip").click()
    expect(clips.nth(2).get_by_role("button", name="Pause the clip")).to_be_visible()
    assert playing(page) == 1


def test_each_feature_names_somewhere_to_try_it_that_is_there():
    tour = json.loads((ROOT / "notebooks" / "tour.ipynb").read_text())
    headings = [line.lstrip("# ") for c in tour["cells"] if c["cell_type"] == "markdown" for line in "".join(c["source"]).splitlines() if line.startswith("#")]
    actions = re.findall(r'^  \{ id: "([\w-]+)"', (ROOT / "app" / "actions.js").read_text(), re.M)
    for f in features():
        assert f.keys() & {"tour", "show", "start"}, f["id"]
        assert f.get("tour") in [None, *headings], f["id"]
        assert f.get("show") in [None, *actions], f["id"]
        assert "start" not in f or (ROOT / "examples" / f["start"]).exists(), f["id"]


def test_a_feature_leads_to_its_place_in_the_tour_and_to_where_to_press(page):
    page.goto("#/features")
    sort = page.get_by_role("region", name="Put your work in folders")
    sort.get_by_role("link", name="Practise in the Tour").click()
    expect(shown(page).locator(".cell.current h2").first).to_have_text("Files and folders")
    page.goto("#/features")
    sort.get_by_role("button", name="Show me where to press").click()
    expect(page.get_by_role("menuitem", name="New folder")).to_be_focused()
    assert page.errors == []
