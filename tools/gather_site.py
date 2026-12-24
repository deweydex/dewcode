"""Gather what dewcode's site is made of into a folder, to be published.

    python tools/gather_site.py _site

.github/workflows/pages.yml runs this on every push to main. The tests, the
tools and the editor's sources stay behind. offline-files.json, which only the
gathered site has, lists the files that the service worker keeps for working
without the internet (sw.js), each with a fingerprint of its contents.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEPT = ["index.html", "manifest.webmanifest", "app", "engine", "python", "style", "vendor", "notebooks", "examples", "reference"]
PUBLISHED = [*KEPT, "sw.js", "clips", "LICENSE", "LICENSES"]


def fingerprint(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()[:16]


def files_kept() -> dict[str, str]:
    """What a page may ask for: not the fonts' licences, nor vendor/NOTICES.md."""
    files = [ROOT / name for name in KEPT if (ROOT / name).is_file()]
    for name in KEPT:
        files += [p for p in sorted((ROOT / name).rglob("*")) if p.is_file() and p.suffix not in {".txt", ".map", ".pyc"}
                  and not p.name.startswith(".") and (p.suffix != ".md" or name == "reference")]
    return {p.relative_to(ROOT).as_posix(): fingerprint(p.read_bytes()) for p in files}


def gather(site: Path):
    site.mkdir()
    for name in PUBLISHED:
        if (ROOT / name).is_dir():
            shutil.copytree(ROOT / name, site / name, ignore=shutil.ignore_patterns("__pycache__"))
        else:
            shutil.copy(ROOT / name, site / name)
    kept = files_kept()
    (site / "offline-files.json").write_text(json.dumps(kept, indent=1), encoding="utf-8")
    print(f"{site}: {sum(p.is_file() for p in site.rglob('*'))} files, {len(kept)} of them kept for offline")


if __name__ == "__main__":
    gather(Path(sys.argv[1]))
