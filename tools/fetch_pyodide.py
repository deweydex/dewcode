#!/usr/bin/env python3
"""Download a trimmed Pyodide for the browser tests.

The site loads Pyodide from the CDN that app/config.js names. The tests serve
it from a local folder instead, so they don't depend on the network (see
tests/conftest.py). This fetches Pyodide's release archive, keeps the core
files, the packages app/config.js names and the ones its examples import, with
everything they depend on, and drops the rest: about 35 MB rather than 400.

    python3 tools/fetch_pyodide.py            # into ./pyodide-local/
    DEWCODE_PYODIDE_DIR=pyodide-local python3 -m pytest

The version and the package list are read from app/config.js, so there is one
place to change them.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import tarfile
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = (ROOT / "app" / "config.js").read_text()
VERSION = re.search(r'PYODIDE_VERSION = "([^"]+)"', CONFIG).group(1)
NAMED = re.findall(r'"([^"]+)"', " ".join(re.findall(r"(?:PRELOADED|KEPT) = \[([^\]]*)\]", CONFIG)))
EXAMPLES = ["sympy"]  # libraries an example loads by importing them, so its test can run
RELEASE = "https://github.com/pyodide/pyodide/releases/download/{v}/pyodide-{v}.tar.bz2"
CORE = ["pyodide.js", "pyodide.mjs", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]


def resolve(lock: dict, roots: list[str]) -> set[str]:
    """Every package needed to load roots, following Pyodide's own lists of dependencies."""
    packages = lock["packages"]
    found: set[str] = set()
    pending = list(roots)
    while pending:
        name = pending.pop()
        if name in found or name not in packages:
            continue
        found.add(name)
        pending.extend(packages[name].get("depends", []))
    return found


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=ROOT / "pyodide-local")
    args = parser.parse_args()
    url = RELEASE.format(v=VERSION)
    with tempfile.TemporaryDirectory() as tmp:
        archive = Path(tmp) / "pyodide.tar.bz2"
        print(f"downloading {url}")
        urllib.request.urlretrieve(url, archive)
        with tarfile.open(archive) as tar:
            tar.extractall(tmp, filter="data")
        dist = Path(tmp) / "pyodide"
        lock = json.loads((dist / "pyodide-lock.json").read_text())
        wanted = resolve(lock, NAMED + EXAMPLES)
        if args.out.exists():
            shutil.rmtree(args.out)
        args.out.mkdir(parents=True)
        for name in CORE:
            shutil.copy2(dist / name, args.out / name)
        for name in sorted(wanted):
            wheel = dist / lock["packages"][name]["file_name"]
            if wheel.exists():
                shutil.copy2(wheel, args.out / wheel.name)
    size = sum(f.stat().st_size for f in args.out.iterdir())
    print(f"{args.out}: Pyodide {VERSION}, {len(wanted)} packages, {size / 1e6:.0f} MB")


if __name__ == "__main__":
    main()
