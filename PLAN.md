# What comes next

A working checklist, ticked as each step lands. DESIGN.md says what dewcode
is and why; this file says what is being built now and in what order. A step
is ticked when it is built and tested, not when it is started.

## 1. The Reference, and two changes to cells

- [x] Notes for Python, SQL, JavaScript, and HTML & CSS, written for a first course (`reference/*.md`)
- [x] A Reference tab in the sidebar: a language chooser, a search box, folding sections
- [x] Examples coloured as a cell colours them, each with Insert and Copy
- [x] Insert goes into the current cell when it is the right kind, or into a new cell below
- [x] A colour picker: hex, rgb(), hsl() and the nearest colour name, with how readable text is on it
- [x] The Reference on a page of its own (`#/reference`), linked from the top of every page
- [x] "Web" cells were called HTML/CSS wherever a student sees them (still stored as `web`); with a JavaScript part they are Web again
- [x] Text cells open only from their Edit button, which reads Display while open; clicking the words selects them
- [x] Tests: the notes' examples run, the tab, Insert, the colour picker, the page, text cells
- [x] Look at it in light and dark, at laptop and desktop widths
- [x] DESIGN.md and README brought up to date
- [x] Pull request opened

## 1b. Done alongside

- [x] About, shorter and in the author's own voice
- [x] A new mark: a rust drop with curly braces cut out, on navy
- [ ] Review the tests: keep what checks behaviour, drop what pins wording

## 2. Files you can look at

- [ ] Choosing a file in the column shows it in the sidebar: text as text, a CSV as a table, a picture as a picture
- [ ] Open in a new tab, for a closer look (an .html file opens as its text, so it cannot reach your notebooks)
- [ ] Use in a cell: puts the line that opens it into the current cell (`pd.read_csv("scores.csv")`, `open("notes.txt")`)
- [ ] A file a cell has just written shows as new

## 3. The left-hand column: open notebooks as tabs (this branch)

- [x] Open notebooks listed down the left of the margin line, the current one unfolding to its headings
- [x] Click a heading to go to it; the heading you are in is marked as you scroll
- [x] Help opens as a read-only notebook in this column, beside your work
- [x] About becomes an overlay that never takes you away from a notebook
- [x] On a narrower window the column folds into a strip along the top, and a Hide button folds it away
- [x] Tooltips of dewcode's own: on hover after a short pause and on keyboard focus, with the key for each action

## 3b. One page (this branch)

- [x] No start page: the plain address opens your newest notebook, or a new one on a first visit
- [x] The mark folds what dewcode is open and shut under the bar: what it is, how notebooks work, examples, who made it, and More (install, offline, licence, feedback)
- [x] The column lists every notebook (each with its menu), then Help, then the files, with a + for each
- [x] Files are read from Python's browser storage, so they show without Python; the sidebar loses its Files tab
- [x] One bar: the notebook's buttons move up into it; it stays one line on a wide window
- [x] The column's rows, the sidebar's tabs and the bar line up
- [x] An empty, unnamed new notebook isn't kept; looking at a notebook doesn't make it the newest

## 3c. A quieter page (branch `claude/quieter-bar-…`)

Decided December 2026 from the mockups of the bar, the margin, run state and
the cell's corner. A working principle came out of it: **where a setting is a
matter of taste or of eyesight, offer a spectrum, not one or two choices.**
Touch screens are not a focus for this step.

### The bar and the column

- [x] A steady corner: the column button, the word "dewcode" and the drop stay the same size and in the same place whether the column is open or folded; only the column's contents fold. "dewcode" no longer shrinks on narrower windows
- [x] The notebook's name becomes its title, at the top of the page above the cells, editable there (read-only in the Tour and shared notebooks); "Saved in this browser" sits under it. The name leaves the bar, so it is not shown twice
- [x] Run all turns into Stop while anything runs, and back; no Stop button the rest of the time
- [x] The bar: Run all (or Stop), Restart, ⋯, the Python status; at the right Install (while offered), Variables, Reference, Settings
- [x] Keep a copy leaves the bar: a download icon on the notebook's row in the column opens its choices (also in ⋯ in the bar)
- [x] Files keep their download link in the column (already there)
- [x] Reference gets the open-book icon
- [x] Once the rest is in: another look at making the bar more beautiful: one way of speaking (no boxes, Run all alone tinted), Python's status beside Run all and Restart, the group starting where the title starts, one line at every width but a phone's. With it, the corner clear until code reaches it, side by side in two columns on a laptop, and the Web cell's view as an icon in its corner

### Colour

- [x] Rust is burnt orange `#c96d2c` (the drop and every rust mark), with a dark-theme match
- [x] Errors keep a red of their own (`--error`, `--error-wash`), separate from rust
- [x] The red margin line goes (see Cells)

### Cells

- [x] The wide margin left of the line goes; a little room to breathe remains. No vertical line
- [x] The kind label and ⋯ sit inside each cell, at its top right corner, on every cell: a light tint of the kind's colour on cells you are not in (a little darker than the mockup, so it can still be read), full strength in the cell you are in. Clicking the label still changes the kind
- [x] The corner fades when a line of code reaches it
- [x] A colour for each kind: Python `#2f55c8`, Text `#6a7184`, SQL `#17786a`, JavaScript `#9a6a06`, Web `#8b3f96`; the current cell's left edge in its kind's colour
- [x] Run in the cell you are in: the filled "▶ Run", with a ▾ beside it for Run this and all above / below
- [x] Run on other cells: a larger hollow triangle in a lighter blue, without the word (a setting shows the word)
- [x] Beside Run: the run number and how long it took; or "Changed since it ran" (rust dot), "Failed" (red dot), "Not run yet". This replaces the run thread: no state on the edge
- [x] "Clear" at the far end of the Run row when there is output; it leaves ⋯
- [x] ⋯ holds: Hide code, Hide output; for Web cells Open in a new tab, Make a project and the two downloads; Copy the code; Add a cell below; Duplicate; Move up, Move down; Delete
- [x] Borders off the frames: code boxes are tinted blocks; the kind label, ⋯ and other cells' Run lose their outlines

### Settings: Cells (each a spectrum)

- [x] Borders round code: None, Faint (the default), Clear, Strong, High contrast
- [x] Kind colours: Standard, Colour-blind safe (Okabe and Ito, darkened to read as text: Python `#0072b2`, SQL `#00785a`, JavaScript `#a65400`, Web `#a8467a`), One colour, Off
- [x] Beside Run, show: the run number, how long it took, when it ran (each on or off)
- [x] Show the word Run on every cell; show the kind label on cells you are not in (each on or off)
- [x] Run state never rests on colour alone: always words beside Run as well

### Web cells

- [x] Three tabs, HTML, CSS and JavaScript, each with its line count; a view choice of Tabs or Side by side
- [x] Open in a new tab: the page full size, in a sandboxed frame in a new window (never a same-origin blob: page, which could reach your notebooks)
- [x] Make a project: a new notebook named after the page's title, holding a copy of this cell
- [x] The two page downloads stay in ⋯

### Afterwards

- [x] The Tour: the title, Keep a copy's new place, Run all and Stop, the Run row, the corner, Web tabs
- [x] DESIGN.md: the principle about spectrums, and every decision above
- [x] Tests follow the changes; the offline list rebuilt; the full run green (115 passed)
- [x] Look at it in light and dark, at laptop and desktop widths; pull request opened

## 4. Later, from DESIGN.md's list

- [ ] Reference search: a heading that matches comes first (search "list", get Lists); look at better ways than folding sections
- [ ] File view (the whole notebook as one .py or .ipynb text)
- [ ] Keep a copy as a single .html page
- [ ] A real folder on the computer (Chrome, Edge) and the browser's private file store
- [x] Install as an app: one service worker for isolation and keeping dewcode, Python kept once a notebook opens
- [ ] A zip that runs offline, for a room with no internet
- [ ] Maths in text cells (KaTeX)
- [ ] Lexend and OpenDyslexic as font choices
- [ ] Examples 5 to 8
- [ ] Notices for the libraries dewcode ships
- [ ] An accessibility check with axe
- [ ] dewcode.ie
