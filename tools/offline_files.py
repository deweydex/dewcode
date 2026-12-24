"""Write offline-files.json: every file dewcode needs to open without the
internet, each with a fingerprint of its contents.

The service worker (sw.js) keeps these files, and fetches one again only when
its fingerprint changes. Run this after changing any file the site serves;
the tests fail while the list is out of date.

    python tools/offline_files.py
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOP = ["index.html", "manifest.webmanifest"]
FOLDERS = ["app", "engine", "python", "style", "vendor", "notebooks", "starters", "reference"]
SKIP_SUFFIXES = {".md", ".txt", ".map"}
KEEP_MD = {"reference"}  # the Reference's notes are Markdown the page reads


def fingerprint(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()[:16]


def listing() -> dict[str, str]:
    files = [ROOT / name for name in TOP]
    for folder in FOLDERS:
        for path in sorted((ROOT / folder).rglob("*")):
            if not path.is_file() or path.name.startswith("."):
                continue
            if path.suffix in SKIP_SUFFIXES and not (path.suffix == ".md" and folder in KEEP_MD):
                continue
            if "__pycache__" in path.parts:
                continue
            files.append(path)
    return {p.relative_to(ROOT).as_posix(): fingerprint(p.read_bytes()) for p in files}


def text() -> str:
    return json.dumps(listing(), indent=1, sort_keys=True) + "\n"


if __name__ == "__main__":
    (ROOT / "offline-files.json").write_text(text(), encoding="utf-8")
    print(f"offline-files.json: {len(listing())} files")
