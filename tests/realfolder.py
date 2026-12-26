"""Steps the browser tests share: My work kept in a folder on the computer, with a
folder of the browser's own standing in for one of the computer's."""

import json
import time

from helpers import until
from mywork import named_notebook
from playwright.sync_api import expect

STAND_IN = """
window.pickable = 'dewcode';
window.showDirectoryPicker = async () => {
  if (window.pickable === null) throw new DOMException('closed', 'AbortError');
  return (await navigator.storage.getDirectory()).getDirectoryHandle(window.pickable, { create: true });
};
const ask = FileSystemHandle.prototype.queryPermission;
FileSystemHandle.prototype.queryPermission = async function (how) { return localStorage.getItem('test-lapsed') ? 'prompt' : ask.call(this, how); };
FileSystemHandle.prototype.requestPermission = async function () { localStorage.removeItem('test-lapsed'); return 'granted'; };
const { move } = FileSystemFileHandle.prototype;
// dewcode may move or write a file while a test is looking at it: look again.
const still = async (look) => { for (;;) try { return await look(); } catch (e) { if (!['NotFoundError', 'NotReadableError'].includes(e.name)) throw e; } };
window.disk = {
  async dir(path, root = 'dewcode') {
    let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(root, { create: true });
    for (const p of path.split('/').slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    return d;
  },
  async write(path, text, root) {
    const f = await (await this.dir(path, root)).getFileHandle(path.split('/').pop(), { create: true });
    const w = await f.createWritable(); await w.write(text); await w.close();
  },
  async read(path, root) { return (await (await (await this.dir(path, root)).getFileHandle(path.split('/').pop())).getFile()).text(); },
  async remove(path, root) { await (await this.dir(path, root)).removeEntry(path.split('/').pop(), { recursive: true }); },
  // In one step, as File Explorer and Finder do: never two files, or none.
  async rename(from, to) { await move.call(await (await this.dir(from)).getFileHandle(from.split('/').pop()), await this.dir(to), to.split('/').pop()); },
  async list(root = 'dewcode') {
    let out;
    const walk = async (d, at) => { for await (const [n, h] of d.entries()) { if (h.kind === 'directory') { out.push(at + n + '/'); await walk(h, at + n + '/'); } else out.push(at + n); } };
    return still(async () => { out = []; await walk(await this.dir('x', root), ''); return out.sort(); });
  },
  // Each file and its text. While a file is saved, Chromium keeps the new text
  // beside it in a .crswap file, which may be gone before it can be read.
  async whole() { return still(async () => Promise.all((await this.list()).filter((p) => !/(\\/|\\.crswap)$/.test(p)).map(async (p) => [p, await this.read(p)]))); },
  async texts() { return (await this.whole()).map(([, text]) => text); },
};
// What My work holds, asked of the code in this one place, and changes made
// to it at a moment a click can't be timed for.
window.mine = {
  async all() { return (await import('/app/work.js')).tree.inside(null); },
  async named(name) { return (await this.all()).find((item) => item.name === name); },
  async text(name) {
    const item = await this.named(name);
    return item && new TextDecoder().decode(await (await import('/app/store.js')).getContent(item.id));
  },
  // change is planRename, planMove or planDelete of app/tree.js.
  async change(change, name, ...how) {
    const work = await import('/app/work.js');
    const { id } = await this.named(name);
    await work.run(() => work.tree[change](id, ...how));
  },
};
"""


def ipynb(*sources, name=None):
    return json.dumps({"nbformat": 4, "nbformat_minor": 5, "metadata": {"dewcode": {"name": name}} if name else {}, "cells": [
        {"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [], "source": [s]} for s in sources]})


def write(page, path, text, root="dewcode"):
    page.evaluate("([p, t, r]) => disk.write(p, t, r)", [path, text, root])


def files(page, root="dewcode"):
    return page.evaluate("r => disk.list(r)", root)


def wait_files(page, *expected, root="dewcode"):
    end = time.monotonic() + 10
    while (now := files(page, root)) != sorted(expected) and time.monotonic() < end:
        page.wait_for_timeout(50)
    assert now == sorted(expected)


def wait_text(page, path, text):
    until(page, "async ([p, t]) => { try { return (await disk.read(p)).includes(t); } catch { return false; } }", [path, text])


def look(page):
    """What coming back to the page does, for a browser that can't watch a folder."""
    page.evaluate("window.dispatchEvent(new Event('focus'))")


def window(page):
    return page.locator("dialog.keep")


def keep_in_folder(page):
    page.locator(".column-foot").get_by_role("button", name="Keep in a folder…").click()
    window(page).get_by_role("button", name="Choose a folder").click()


def saved(page):
    expect(page.locator(".saved-note:visible")).to_have_text("Saved in your dewcode folder", timeout=10_000)


def start(page, name="Lab"):
    """One notebook, kept in an empty folder."""
    named_notebook(page, name)
    keep_in_folder(page)
    expect(window(page)).to_contain_text("Your work is in your dewcode folder")
    window(page).get_by_role("button", name="Done").click()
    saved(page)
