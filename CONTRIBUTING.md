# Changing dewcode

The most useful thing most people can send is a report: what you did, what you
expected, and what happened instead.
[Open an issue](https://github.com/deweydex/dewcode/issues/new) for that. This
page is for a change to the code.

```bash
python3 -m http.server 8000
```

Open http://localhost:8000, change a file, and reload. There is nothing to build.

## How It Is Built

Plain JavaScript modules in `app/`, one stylesheet and one page, `index.html`.
The part after `#` in the address says what the page shows, and `main.js` reads
it. Python is [Pyodide](https://pyodide.org). It runs beside the page, in a worker,
so the page never waits for it.

The code is in four layers, and each uses only the ones before it.

| Layer | What it knows | Such as |
|---|---|---|
| **Rules** | What things are and what should happen to them, with no page and no storage | `tree` `cells` `formats` |
| **Keeping** | The student's work, in the browser's storage and in a folder on the computer | `store` `work` `folder` |
| **Running** | Code: Python's worker, JavaScript's, and what their code prints | `engine` `javascript`, with `engine/` and `python/` |
| **Pages** | What is on the screen, and what a press does | `notebook` `filepage` `sitepage` `main` and their parts |

`tools/lint/eslint.config.mjs` lists the first two layers' files, and holds them to it.

Every file begins with what it is for, and a reason is written beside the code it
explains. To find the code behind something on the screen, search `app/` for its
label. Every button and menu item is a line in `actions.js`.

Four things happen all the time, and between them go through most of the code:

- **A line is typed.** `cellview.js` (with `writing.js`, for text) changes the cell
  and tells `saver.js`. Half a second later `work.js` puts the notebook in the
  browser's storage.
- **Run is pressed.** `runner.js` sends the code to the worker (`engine.js`). What
  it prints, shows or fails at comes back as messages, which `outputs.js` draws
  under the cell, or `canvaspane.js` on the canvas. Files the code wrote go to
  `work.js`. What each line did comes back too (`python/dewcode_steps.py`), and
  waits for the student to press Step through (`stepping.js`).
- **A web page's code is typed in.** `sitepage.js` holds a website's page and the files
  it uses, and `webparts.js` a Web cell's three parts. `shownpage.js` shows what they
  make, on the canvas or under the cell. `livepage.js` compares the page as it was and
  as it is now: words, sizes and colours are changed in the page as it runs
  (`inpage.js`), and anything a script may have used already starts it again. When
  something on the page is pressed, `behind.js` finds its lines.
- **A file is moved, or has a new name.** `tree.js` makes a plan, and `work.js` carries
  it out. `filesused.js` finds the code it touches: a website's files are written again
  with the new path, and for a notebook the student is asked first.

The page, Python and the folder on the computer each hold a copy of My work.
`work.js` is where they meet.

| Word | What it is |
|---|---|
| My work | the student's folders, notebooks and files: one tree, which Python calls `/work` |
| the bar, the column, the panel | along the top; on the left, with My work; on the right, with the Canvas, Python, the Reference and Settings |
| the canvas, the easel | where a drawing or a cell's output shows in the panel; the part of it a drawing stands on |
| the intro | the welcome page, which the mark opens |
| a website | a page with the stylesheets and scripts it uses, or that lie beside it unused, which open together |
| a cell's corner and foot | its kind and ⋯, at the top right; Run and how it went, underneath |

## Why It Is This Way

- **Nothing to build, and no framework,** so that anyone who can read JavaScript
  can change dewcode with a text editor.
- **No accounts and no server.** Nothing to pay for, and nobody's work to leak.
  The price is that work is on one computer, unless it is in a folder that travels.
- **What is learned here is right elsewhere.** Where Python or Jupyter has a way of
  doing something, dewcode does it that way. The turtle is Python's own
  `turtle.py`, unchanged, and only the window it draws in is dewcode's.
- **Work is never lost.** When two copies have both changed, both are kept. A
  delete can be undone, and a save that fails says so.
- **Nothing from someone else runs until Run is pressed,** and what a cell makes is
  shown in a frame that can't reach dewcode. Every notebook shares one storage.
- **A web page needs no Update.** It shows each change as it is made, so that what a
  line does can be seen. Only one that came from outside waits for Run, the first time;
  a Web cell keeps its Run as every cell has one, and it starts the page again.
- **The canvas is where the work is looked at,** so My work folds away as it opens, and
  comes back as it closes. Whoever opens My work again keeps both.
- **No limits on a student's code.** Stop ends a loop that never ends.
- **One Python for each notebook,** as in Jupyter. The last two keep theirs.
- **Tested in Chromium only,** as the college's computers have Chrome and Edge.

## Test a Change

A test checks a promise to a student or a teacher, and its name says the promise.
Put it in the first of these that can hold it:

| Kind | Where | What it needs |
|---|---|---|
| A rule | `tests/rules/` | Node. All of them take a second |
| Python's own | `tests/test_runtime.py`, `test_steps.py`, `test_turtle.py`, `test_widgets.py`, `test_jupyter.py` | Python |
| A page | the other `tests/test_*.py` | a browser. A file takes about a minute |

```bash
node --test "tests/rules/*.test.js"

pip install -r requirements-dev.txt
python3 -m playwright install chromium
python3 tools/fetch_pyodide.py       # Python for the tests, about 35 MB
python3 -m pytest tests/test_folders.py

python3 -m ruff check .
npm ci --prefix tools/lint && npm run lint --prefix tools/lint
```

- Mark a test that runs Python in the page `@needs_python`. The others never start it.
- Look in `helpers.py`, `mywork.py` and `realfolder.py` before writing a selector.
- Wait for what a student would see (`expect`), not for a time.
- See a new test fail before you trust it.
- Every browser test also checks that nothing went wrong on the page and nothing
  was sent anywhere. One that means something to go wrong says `went_wrong_as_meant`.

GitHub runs everything on a pull request, in about five minutes. A merge to `main`
puts the site live; in a copy of your own, first set Pages to publish from **GitHub
Actions**. `vendor/` is built from `vendor-src/`: change that, run
`npm ci && npm run build` there, and commit both.

## Write for a First Week

- **Messages.** Say what happened and what to do next, without apology. One word for
  each thing: Run, Restart Python, Duplicate, Delete, Download or share, Add files.
  An ellipsis (Rename…) promises a window.
- **The keyboard.** Everything can be done without a mouse, and no key is the only
  way to do anything.
- **The Tour and the examples** are friendly and broken up: a sentence or two, then
  steps or a small table, and something to try. A word that has a note in the
  Reference is written `<dfn>loop</dfn>` where a reader first needs it.
- **What a browser can't do** is left out, and said.
