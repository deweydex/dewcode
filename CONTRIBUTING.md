# Contributing to dewcode

Thank you for helping. The most useful thing most people can send is a report:
what you did, what you expected, and what happened instead.
[Open an issue](https://github.com/deweydex/dewcode/issues/new) for that.

For a change to the code, read [DESIGN.md](DESIGN.md) first. It says what
dewcode is for, the principles it keeps, and what is planned next.

## Setting Up

```bash
pip install -r requirements-dev.txt
python3 -m playwright install chromium
python3 tools/fetch_pyodide.py          # a trimmed Pyodide for the tests, ~35 MB
```

## Running the Checks

```bash
ruff check .
npm ci --prefix tools/lint              # once: the JavaScript check's own tools
npm run lint --prefix tools/lint
DEWCODE_PYODIDE_DIR=pyodide-local python3 -m pytest -n 4
```

Without `DEWCODE_PYODIDE_DIR`, the tests that run Python are skipped and the
rest still run. CI runs everything on every pull request.

## Where Things Are

`DESIGN.md` has a map of the files under "How It Is Built". In short: the page
is `index.html` and `app/`, Python runs in `engine/worker.js`,
`python/dewcode_runtime.py`, `python/dewcode_widgets.py` (for `interact()`) and
`python/dewcode_modules.py` (for modules that have changed),
the look is `style/dewcode.css`, and the Help
notebook and examples are `.ipynb` files in `notebooks/` and `starters/`.

## Rules the Checks Hold You To

- **Every address outside dewcode lives in `app/config.js`.** A test fails if
  another file names GitHub, dewlab or the Pyodide CDN.
- **The Help notebook and every example run without errors.** If you change
  how something works, change the Help notebook's cell that shows it.
- **`vendor/` is built from `vendor-src/`.** After changing `vendor-src/`, run
  `npm ci && npm run build` there and commit the result. CI rebuilds it and
  fails if the two differ.
- **`offline-files.json` lists what the site serves.** After adding, removing
  or changing a file under `app/`, `engine/`, `python/`, `style/`, `vendor/`,
  `notebooks/`, `starters/` or `reference/`, run `python tools/offline_files.py`
  and commit the result. The service worker keeps those files for offline use,
  and a test fails while the list is out of date.
- **New colours pass contrast.** Each accent is checked at WCAG AA, as text on
  the page and under text, in both themes.

## Writing for Students

Help, the examples, and every message the page shows are read by students,
often in their first week of programming. Say what happened and what to do
next, in plain words. Errors don't apologise and aren't vague. Define a term
the first time it appears.
