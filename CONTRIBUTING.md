# Changing dewcode

The most useful thing most people can send is a report: what you did, what you
expected, and what happened instead.
[Open an issue](https://github.com/deweydex/dewcode/issues/new) for that.

This page is for a change to the code. It takes about ten minutes to read.

## See It Run

```bash
python3 -m http.server 8000
```

Open http://localhost:8000. Each file comes fresh from the disk, so reloading
the page shows your change. There is nothing to build. To see dewcode as it is
published, and without the internet, run `python3 tools/gather_site.py _site`,
serve that folder, and open http://127.0.0.1:8000.

## How It Is Built

dewcode is plain JavaScript modules in `app/`, one stylesheet, and one page,
`index.html`. The part after `#` in the address says what the page shows, and
`main.js` reads it. Python runs beside the page, in a worker, so the page never
waits for it.

The code is in four layers. Each uses only the ones before it.

| Layer | What it knows | Files in `app/` |
|---|---|---|
| **Rules** | What things are and what should happen to them. No page and no storage, so all of it is tested in Node in a second | `cells` `tree` `files` `formats` `adding` `agree` `filesused` `addresses` `webpage` `pythonlines` `topics` `colours` `drawing` `steps` `zip` `words` `config` |
| **Keeping** | The student's work, in the browser's storage and in a folder on the computer | `store` `work` `saver` `folder` `disk` `pagefiles` `downloads` `offline` `telling` |
| **Running** | Code: Python's worker, JavaScript's, and what their code prints | `engine` `javascript` `printer`, with `engine/worker.js` and `python/` |
| **Pages** | What is on the screen, and what a press does | everything else. `notebook`, `filepage` and `main` are the pages, and the rest are their parts |

Every file begins with a few lines on what it is for. Read those first.

**Three journeys** go through most of it:

- **A line is typed.** The cell's editor (`cellview.js`, with `writing.js` for a text
  cell, which keeps its Markdown out of sight) changes the cell and
  tells the notebook's saver. Half a second after the last change, `work.js`
  checks that nothing else wrote the notebook meanwhile. If something did, both
  versions are kept. The notebook then goes into the browser's storage, other
  tabs hear about it, and the line under the title says "Saved".
- **Run is pressed.** `runner.js`, which a notebook and a `.py` file (`program.js`)
  share, sends the code to the page's own worker. The worker
  loads any package it imports, then runs it among the names all the cells
  share. What it prints, shows or fails at comes back as messages, and
  `outputs.js` draws each as it arrives, under the cell or, where the student has
  chosen so, on the canvas (`canvaspane.js`). What a turtle draws, and a chart
  that changes, go to the canvas a frame at a time (`easel.js`), and the finished
  picture goes with the rest of the output.
  When the code ends, what each of its lines did comes too
  (`python/dewcode_steps.py`), and waits in case the student presses Step through:
  `steps.js` works out what there is to see at each step, and `stepping.js` shows it.
  Stop, the answer to `input()`, and the keys and clicks a turtle listens for go
  the other way through memory the page and the worker share, since a message
  would wait until the code had ended.
  If the code wrote or deleted files, the worker says which, and `work.js` puts
  them in My work.
- **A file is moved.** The column asks `tree.js` for a plan: what would change,
  and which paths in the student's code would no longer find their file. If any
  would not, the student is asked. `work.js` then carries the plan out in the
  storage, in Python's copy and in the folder on the computer.

So the page, Python and the folder each hold a copy of My work. `work.js` is
where they meet, and nothing is thrown away when they differ.

## Find Your Way

The code uses the words on the screen. To find the code behind something, search
`app/` for its label.

| Word | What it is |
|---|---|
| My work | the student's folders, notebooks and files: one tree, which Python calls `/work` |
| the bar | the row along the top, with the mark at its left |
| the column | My work, on the left |
| the panel | the Canvas, Python (its state, the names and the shell), Reference and Settings, on the right |
| the canvas | where a turtle draws and a chart that changes plays, in the panel. The finished picture goes under the cell too, and is what the notebook keeps. A cell can have all its output there |
| the easel | the part of the canvas a drawing stands on, with the buttons to zoom and to draw it again. The intro has one too, without the buttons. Only the code has this word |
| a step | a line of a cell that has run, and what it changed. Step through goes from one to the next |
| the squares | the lines and numbers behind a drawing on the canvas, which count the turtle's steps |
| the intro | the welcome page, which the mark opens over everything else: ways to start, and some Python to try and what it draws (`firstexamples.js` has the programs, and `style/first/` a picture from each) |
| a cell's corner and foot | its kind and ⋯, at the top right; Run and how it went, underneath |
| the Tour, the examples | notebooks that come with dewcode, in `notebooks/` and `examples/` |

Every button and menu item is one line in `actions.js`: its word, the other
words a student might type for it, and where it lives. The menus and Find are
drawn from that list.

## Test a Change

A test checks a promise to a student or a teacher, and its name says the
promise. There are three kinds, and a promise belongs in the first that can
hold it.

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
```

A test that runs Python in the page is marked `@needs_python`. Python never
starts in the others, which saves minutes, and without `pyodide-local/` the
marked ones are skipped.

The turtle is Python's own `turtle.py`, unchanged, on a window that dewcode has in
`tkinter`'s place. `tools/ask_tkinter.py` runs small programs in tkinter's real
window and keeps what was on it, and `test_turtle.py` checks that dewcode's holds
the same. If a program draws something else here, add it there.

See a new test fail before you trust it: break the thing it checks, and run it.
Steps that tests share, such as adding a cell or a folder, are in `helpers.py`,
`mywork.py` and `realfolder.py`: look there before writing a selector, so that a
change to the page is a change in one place. Wait for what a student would see
(`expect`), not for a time.

Two things are checked in every browser test without asking: that nothing went
wrong on the page, and that nothing was sent anywhere. A test that makes
something go wrong says so with `went_wrong_as_meant`.

GitHub runs everything on each pull request. The rules, `ruff` and ESLint take a
minute; the browser tests are shared among three machines, and take about five:

```bash
python3 -m ruff check .
npm ci --prefix tools/lint && npm run lint --prefix tools/lint
```

## What to Hold To

- **The first minute matters most.** A student opens dewcode in their first week,
  has never seen a notebook, and should have run something before reading much.
- **What is learned here is right elsewhere.** Where Python or Jupyter has a way
  of doing something, dewcode does it that way.
- **Work is never lost.** Two versions are both kept, a delete can be undone, and
  a save that fails says so.
- **Nothing half-works.** What a browser can't do is left out, and said.
- **Nothing leaves the browser** unless the student sends it. What arrives from
  someone else runs nothing until Run is pressed, and that goes
  for the page an .html file makes too.

**Words.** Students read every message in their first weeks. Say what happened
and what to do next. Errors don't apologise and aren't vague. One word for each
thing: Run, Restart Python, Duplicate, Delete, Download or share, Add files. An
ellipsis (Rename…) promises a window. Delete is last in every menu.

**The keyboard.** Everything can be done without a mouse, and no key is the only
way to do anything.

**Tutorials.** The Tour and the examples teach, so they are friendly and broken
up: a sentence or two, then steps, a list or a small table, and something to try.
A word with a note in the Reference is written `<dfn>loop</dfn>`, once, where a
reader first needs it. dewcode draws it as if with a marker pen, and Jupyter in
italics. Pages that explain dewcode stay in plain prose.

**Comments.** Say why, and only where a reader would otherwise "fix" it. A reason
lives beside the code it explains.

## Things the Checks Hold

- Every address outside dewcode is in `app/config.js`.
- Every cell of the Tour and the examples runs, and every word marked in them has
  a note in the Reference.
- `vendor/` is built from `vendor-src/`: change that, run `npm ci && npm run build`
  there, and commit both.
- Colours can be read: light and dark pass WCAG AA, with every accent, and high
  contrast passes AAA.
- A rule uses no page and no storage, and no part uses a page.
