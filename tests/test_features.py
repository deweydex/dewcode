"""What dewcode can do: the page of features, each with a clip to watch and
somewhere to try it. No Python needed. The clips are made by
tools/record_clips.py."""

import json

from conftest import ROOT
from playwright.sync_api import expect

BUDGET = 5 * 1024 * 1024   # bytes, all the clips together
MOST = 500 * 1024          # and any one file


def features(page):
    return page.evaluate("async () => (await import('/app/features.js')).FEATURES.flatMap((g) => g.features)")


def playing(page):
    return page.evaluate("[...document.querySelectorAll('.clip video')].filter((v) => !v.paused).length")


def test_every_feature_has_its_clip_and_they_are_light(page):
    page.goto("#/about")
    names = {f"{f['id']}.{end}" for f in features(page) for end in ("webm", "mp4", "webp")}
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


def test_each_feature_leads_to_somewhere_to_try_it(page):
    page.goto("#/features")
    tour = json.loads((ROOT / "notebooks" / "tour.ipynb").read_text())
    headings = [line.lstrip("# ") for c in tour["cells"] if c["cell_type"] == "markdown" for line in "".join(c["source"]).splitlines() if line.startswith("#")]
    actions = page.evaluate("async () => (await import('/app/actions.js')).ACTIONS.map((a) => a.id)")
    for f in features(page):
        assert f.get("tour") or f.get("show") or f.get("start"), f["id"]
        assert f.get("tour") in [None, *headings], f["id"]
        assert f.get("show") in [None, *actions], f["id"]
        assert not f.get("start") or (ROOT / "examples" / f["start"]).exists(), f["id"]
    sort = page.get_by_role("region", name="Put your work in folders")
    sort.get_by_role("link", name="Practise in the Tour").click()
    expect(page.locator(".cell.current h2").first).to_have_text("Files and folders")
    page.goto("#/features")
    sort.get_by_role("button", name="Show me where to press").click()
    expect(page.get_by_role("menuitem", name="New folder")).to_be_focused()
    assert page.errors == []
