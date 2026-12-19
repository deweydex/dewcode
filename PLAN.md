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
