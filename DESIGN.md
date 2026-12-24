# The dewcode Notebook: Design

dewcode is a notebook for Python that runs in a web browser, with nothing to
install and no account. A student opens dewcode.ie, writes code in cells, runs
it and keeps their work. This document describes what the first version does,
how it is built and how each part is checked. It records the decisions made in
December 2026 and the reasons for them, so that a later change can be made
knowing what it changes.

A first working version is built from it, and [Where It Stands](#where-it-stands)
says which parts of this document it does and which it doesn't yet.

dewcode stands on its own. It began as the Notebook inside dewlab, a site of
tutorials, but it does not depend on dewlab, read dewlab's content or share
dewlab's storage. Its About page links to dewlab, and that is the only
connection.

## Contents

- [Principles](#principles)
- [Decisions](#decisions)
- [The Site's Pages](#the-sites-pages)
- [The Notebook Page](#the-notebook-page)
- [Cells](#cells)
- [Criteria](#criteria)
- [Python in dewcode](#python-in-dewcode)
- [Files](#files)
- [Saving, Keeping and Sharing](#saving-keeping-and-sharing)
- [Working Offline](#working-offline)
- [Appearance and Look](#appearance-and-look)
- [The Tour and Starters](#the-tour-and-starters)
- [The Reference](#the-reference)
- [Accessibility](#accessibility)
- [Privacy](#privacy)
- [How It Is Built](#how-it-is-built)
- [Order of Work](#order-of-work)
- [Where It Stands](#where-it-stands)
- [Risks and Open Questions](#risks-and-open-questions)
- [Not in the First Version](#not-in-the-first-version)

## Principles

1. **A student's first minute matters most.** The page they land on says what
   to do: write, run, and the work saves itself. Every other feature is one
   step further away.
2. **What a student learns here carries over.** Where Jupyter, Colab or
   ordinary Python already has a way of doing something, dewcode uses it, so a
   notebook moves between them unchanged and a habit learned here is right
   elsewhere.
3. **Nothing half-works.** A feature that cannot work in the browser is left
   out and the Tour says so, rather than appearing and failing.
4. **The documentation runs.** The Tour is a notebook whose examples are cells. If
   a feature changes, a cell fails, and the help cannot quietly go out of date.
5. **Nothing leaves the student's browser** unless they send it, by
   downloading a file or copying a link.
6. **A range, not a switch.** Where a setting is a matter of taste or of
   eyesight, it offers a spectrum of choices rather than one or two, so a
   reader who needs more contrast, or less colour, finds a step that fits.

## Decisions

| Question | Decision | Why |
|---|---|---|
| Relation to dewlab | Standalone; an About-page link only | dewcode is offered to anyone, and doubled work is accepted for now |
| Starting point | A new page and a new, smaller engine, with dewlab's tested parts as the reference | dewlab's engine (about 1,600 lines) carries seams for its tutorials that dewcode doesn't need; dewcode's worker does the same jobs in under 200 |
| Cell kinds | Python, Text, SQL, JavaScript, Web | All five are kept. The Web cell was shown as HTML/CSS while it had those two parts; with JavaScript as its third, Web names it again |
| Helpers in a cell | Plain Python, with Jupyter's `display()`, `HTML()` and `Markdown()` | Notebooks from Jupyter and Colab run unchanged |
| Widgets | Slider, dropdown, text box and tick box through Jupyter's `interact()`, and a Run button through `interact_manual` | A control's change goes to Python as a small job of its own, so Stop still works; widgets laid out by hand need Jupyter's widget machinery, which a page has not got |
| turtle | Not in the first version | Python in the browser has no window system; a browser turtle is a later project |
| Help | A runnable notebook, the Tour, opened from Help at the column's foot, a small menu with the Tour, Keys, Find and dewcode's own pages | Principle 4; Help is where a student looks first for help, and the Tour is what it opens |
| Where controls live | One home per owner, one word per action, one list of actions that the menus and Find are drawn from; Show me opens where an action lives | A student learns the page once. The list keeps a word from drifting between a menu, a tooltip and Find (A Place for Every Control) |
| Python's state and restarts | One chip in the bar, ● Python ▾: its state in words while busy, Restart Python and Restart and run all in its menu | Restart sat beside Run all looking as inviting, and the status line was a third thing about Python; now Python's state and what acts on Python are one control |
| Settings | At the bar's right end, after Variables and Reference, over the panel it opens, so a change shows as it is made | First placed at the column's foot (Settings is about dewcode, not this notebook); moved back to the bar once the bar's right end became as wide as the panel, with room for three words, so it sits with the other two doors into the same panel |
| Keeping and sharing | `.ipynb` and `.py`, a share link, print or PDF, an `.html` snapshot | Each has its reader: Jupyter, Python, another student, paper, a course page |
| Several notebooks | One tree of folders, notebooks and files in a column on the left, My work, the one on show unfolded to its headings | What exists and where you are, on every page, one click from any other; a course's weeks and their data sit together, as they will on a computer later |
| A start page | None: the notebook is the page, and the ways in fold open under the mark | One page to learn; everywhere there is to go is a click away without leaving the work |
| Files | In the same tree as the notebooks, which Python sees as `/work`; code runs in its notebook's folder | One place for everything, and paths that mean what they will mean in Jupyter or on a computer |
| A folder on the computer | In Chrome and Edge on a laptop or desktop, My work can be a folder the student chooses, in OneDrive or another place that saves files; the browser keeps its own copy to work from | The files outlive a wiped browser, open on another computer and in other programs, and a student sees that a notebook is a file. Working from the browser's copy means dewcode opens at once, and a folder out of reach never stops the work |
| Paths | Taught by the interface: wherever the page shows a place it shows the path code would use, relative to the notebook first | A tree a student only clicks through teaches nothing about paths, and then `FileNotFoundError` arrives without warning. Relative paths work in Python, a web page, Jupyter and on a website alike |
| Finding | One field in the bar, Ctrl K (⌘K on a Mac) from anywhere, over the student's work and dewcode's own words; a slash makes it a path | A course's notebooks soon outgrow a tree read by eye, and a student asks "how do I save?" in words no button uses. Paths typed into it are answered by the tree, so the field is somewhere to practise them |
| Offline | An installable app, and a downloadable zip | The app for most people; the zip for a room with no internet at all |
| Layout | One bar; My work on the left; a sidebar on the right with Variables, Reference, Settings | The things you choose between on the left, the things you consult on the right |
| Reference | Short notes per language in the sidebar, with examples to insert; a colour picker | A first course looks up the same few things again and again; beside the cell, the answer is one click from where it is used |
| Editing a text cell | Only from its Edit button, which reads Display while open | Clicking the words selects them, so a teacher can point at a line and a student can copy it, without the words turning into Markdown |
| Appearance | Every setting dewlab's Notebook offers | Readers choose what suits them |
| Starters | A gallery of eight notebooks | Something to begin from besides an empty page |
| Look | A school copybook without the margin: cool white page, blue-black ink, a rust drop for the mark, each cell naming its kind at its top right in a colour of its own | The margin was a copybook's place for the question number; on a screen it was a column of empty paper beside every cell, and the kind and run number sit better on the cell itself |
| Type | Literata for the page, Atkinson Hyperlegible Mono for code, both kept in the site | A serif drawn for long reading on screens; code keeps the Braille Institute's mono, where confusing l, I and 1 or O and 0 costs most. Atkinson Hyperlegible Next stays one choice away in Settings |
| Themes | Light, dark, or follow the computer | Both are designed, not one derived from the other |
| Accent colour | Six to choose from, each tuned for light and dark | A reader can make the page theirs; every choice still passes contrast checks |
| Sidebar width | Dragged by its edge, or set from the keyboard, and remembered | Readers who enlarge the text or widen the lines need room to rebalance |
| Moving a cell | A grip to the left of the cell, dragged, or moved with the arrow keys once focused; Move up and Move down stay in the cell's menu | One step per two clicks was slow for a long move; Alt+arrows already move a line inside the editor, so the keys belong to the grip |
| Phones | A note that dewcode works best on a bigger screen, until a phone layout is designed | A notebook needs room; a cramped page with no word of why is worse than a plain note |
| First version | Everything above, released together | One launch to colleagues |

## The Site's Pages

dewcode is one web page whose address, after `#`, says what to show. There is
no start page: the page is always a notebook (or a file, or the Reference), under one bar
and beside the column of notebooks and files.

| Address | Page | What it is for |
|---|---|---|
| `#/` | Your newest notebook | The one you last changed, or the Tour when there are none |
| `#/new` | (none) | Makes an empty notebook and opens it |
| `#/n/<id>` | A notebook | Your own notebook, saved as you work |
| `#/f/<id>` | A file | Any other file in My work, to read or change ([Opening a File](#opening-a-file)) |
| `#/start/<file>` | (none) | Makes your own copy of an example, with its files in a folder of its own if it has any, and opens it |
| `#/tour` | Tour | The Tour of how dewcode works: run and change anything, nothing is kept. `#/help`, its old address, goes there |
| `#/share/<code>` | A shared notebook | Someone's notebook from a link; nothing is kept until you make your own copy |
| `#/reference` | Reference | The Reference on its own page, with Copy but no Insert, for reading beside another window |
| `#/features` | What dewcode can do | Each feature in a few sentences, with a clip of it and somewhere to try it |
| `#/teach` | Teach with dewcode | What is stored and where, what a school's network must allow, giving a notebook to a class, handing in, shared computers, what it can't do. `#/teach/network` can be sent to whoever looks after the network |
| `#/about` | About dewcode | What it is and who made it, where work is kept, installing and offline, privacy, licences, reporting a problem. `#/about/privacy` opens it at that section |
| anything else | Not here | Says so, and links to your newest notebook |

### The Bar

One row across the top, on every page. At its left, the **corner**: the
column's button (fold it away, or open it over the page on a narrow window) and
the mark, the word dewcode with its drop, which folds what dewcode is open and
shut. The corner keeps its size and place whether the column is open or
folded; on a wide window it is as wide as the column, so the column hangs from
it. Then Run all, which becomes **Stop** while anything runs and Run all again
after; **Python's chip**; and the notebook's ⋯ menu.
In File view, Run all is **Run the file**. On a wide window
this group starts where the notebook's title starts, so Run all stands over
the notebook it runs; on a window too narrow to keep the page still, it
follows the page as the column opens and shuts. Where the page starts further left than the corner's edge (the
column folded on a laptop), the group keeps clear of the corner instead. At the
right end: **Find**, a field with Ctrl K (⌘K on a Mac) at its right end, then,
above where it opens, what opens the panel on the right: **Variables** and
**Reference**, each an icon and its word, then **Settings**, a gear and its
word. Each opens the panel on its part; the
one whose part is open stays pressed, and pressing it again shuts the panel.
The three keep their words, since a student should not have to hover to tell
them apart. On a wide window the three sit in a block as wide as the panel,
its left edge over the panel's, as the corner is over the column: they don't
move as the panel opens, and while it is open a hairline carries the panel's
edge up through the bar. On a narrower window Settings gives up its word
first; then all three do, their words becoming their tips.

On a file's page the bar has what a file needs and no more. Where Run all
stands is the way back, **‹ Lab**, to the notebook the file was opened from;
then that notebook's Stop, while its code runs, and its Python's chip, since
its Python is still there; then the file's own ⋯, the same menu as its row in
the column. Variables goes, since they are the notebook's; Reference and
Settings stay where they were. A file opened by its address, with no notebook
behind it, has only its ⋯: no Python is started to look at a file.

**Python's chip** is one button for Python: a coloured dot, then "Python" when
it is ready, or its state in words while it is busy ("Loading numpy…",
"Running cell 3"), then ▾. Its menu begins with that state as a line of words,
then **Restart Python** and **Restart and run all**. The state is announced from
a line outside the button, so a screen reader hears each change without the
button being renamed under its focus. Restart, which forgets every name, is one
step further away than Run all, as it should be.

The bar's **⋯** is the notebook's row menu from the column (Copy path, Copy
full path, Rename, Duplicate, Move to…, Download or share…, Delete), with
what acts on the whole notebook above it: Clear all outputs, and Show all
hidden code and output when some is hidden. Rename there selects the title.
While the column is folded, it also carries the column's foot: the Tour, Keys
and Give feedback.

The notebook's name is not in the bar. It is the page's title, at the top above
the cells, renamed by clicking it (read-only in the Tour), with "Saved in this
browser" under it. The bar keeps to what acts on the notebook, and the name is
shown once on the page and once in the column, not twice across the top.

The bar speaks one way. No button in it has a box: each is a word or an icon
on the page, with a faint wash under the pointer, and all are the same height.
Run all alone is tinted, in the accent's wash and colour, as the one thing the
bar is for; Stop, in its place while code runs, takes the error's wash and
colour. An earlier bar boxed Run all and Restart and left the rest plain, so it
spoke two ways at once.

The bar stays one line, so a change in Python's state never pushes the page
down: the chip's words end in … where there is no room, and the whole state is
its tooltip. Below about 830 pixels, Variables and Reference are their icons, and their words become their tooltips (and stay
their names for a screen reader). Below about 1200, Find is its magnifier, and
the field opens over the bar when it is pressed or Ctrl K is. On a phone the
notebook's buttons take a second line of their own, under the corner and the
panel's buttons.

### Where to Go, Under the Mark

Pressing the mark opens a band between the bar and the notebook, and pressing
it again (or its Fold button) folds it away. It never leaves the page. On a
first visit it opens by itself at the plain address and over the Tour, where a
reader has come to see what dewcode is. A link to one notebook (an example, a
share link) shows that notebook, with the band folded above it: whoever sent
the link has said what it is for. Once a reader has opened or folded it, the
browser remembers which. Going to any other page folds it, from the band or
anywhere else, so what was chosen is what shows.

It holds two things, and which of them shows depends on one question: is there
anything in My work?

- **A first visit** (nothing yet) has a cell to try: two lines that say hello
  to Sam, a sentence asking the reader to put their own name there, and Run.
  Someone who has never seen code changes one word, presses one button and
  sees it answer, before reading how anything works. **Carry on in my
  own notebook** takes what they typed along. Below it an arrow points down to
  the Tour, which is the page under the band: only its name shows above the
  fold on a laptop, so without the arrow nobody would know there was more. The
  arrow moves three times and then rests, stays still for anyone who has asked
  for less motion, and goes to the Tour when pressed. Under it are the facts people
  ask first: free, no signing up, nothing to install; and where work is kept.
- **"I want to"** is a list in the reader's words: write some code, learn how
  dewcode works, open work from my teacher, start from an example, look something
  up, see what dewcode can do, keep my work in a folder, teach with dewcode. It is beside the cell on a first visit, and is
  the whole of the band after that, in two columns. Nothing in it is marked as
  the one to choose: a tint read as already chosen. What does not apply is
  left out (a folder, where the browser can't, or once there is one).

A foot under both has Install (until installed), About, Give feedback and who
made it. Coming back is decided by My work and not by counting visits, so a
student who only looked round last time still finds the cell, and one whose
teacher sent a notebook first does not meet a beginner's page. The recent
notebooks are not in the band: they are in the column beside it.

The cell runs in the Python of the notebook under it (`app/firstcell.js`),
because a second Python would take as much memory again. It runs in names of
its own (`run_aside`), so nothing it makes is there when the Tour's cells run.
Run can be pressed while Python is still starting: the words beside it say
that it is waiting, and it runs when Python is ready. If Python can't start,
they say so, and that it needs the internet the first time; Run tries again.
The words and the output have room kept for them, so nothing moves as Python
becomes ready. On a page with no notebook there is no Python, so the band is
the list alone.

### The Pages About dewcode

Some pages are to be read and are not notebooks: What dewcode can do, the
Reference, Teach and About. They
share one frame (`app/pages.js`): a row of links to each other and
back to the notebook, a title and a sentence on what the page is for, a list
of its sections, then the page. Each section has an address
(`#/about/privacy`), so a link can be to the part someone needs. All are reached
from the band under the mark, from Help and from Find. The words of
Teach and About are templates in `index.html`; what depends on where they are read
(the site's own address, "this browser" or "this computer") is filled in.

**About** is for anyone deciding whether to trust dewcode: a colleague, a
parent, whoever looks after a school's computers. It stands on its own when
sent as a link. It says what dewcode is and who made it, where work is kept
and how it can be lost, how installing and offline stand in this browser, what
is and isn't sent anywhere, the licences and what it is built on, and how to
report a problem or help.

**Teach with dewcode** is for a teacher deciding whether to use it with a
class, and for the person they have to ask. It is information and not advice:
what is stored and where, each address a network must allow and when it is
asked for, what each way of giving out a notebook carries and leaves out, how
a file that is handed in gets its name, what happens on shared and wiped
computers with a folder and without one, and what dewcode can't do. Every
claim on it is something the code does. The amounts (10 MB, 8,000 characters,
30 days, 50 MB) are checked against the code by a test, and the same test
fails if dewcode starts to ask another site for anything; when something else
on it changes, the page changes with it.

**What dewcode can do** (`app/features.js`) walks through the features,
grouped by what a student is trying to do. Each has a heading, a few plain
sentences, a clip of it, and somewhere to try it: its section of the Tour, Show
me, which opens the menu it is in, or an example. The words say everything the
clip shows, so the page is whole for someone who can't see the clips, is
offline, or would rather read.

- **The clips are of the real app**, made by one command,
  `python tools/record_clips.py`, which drives dewcode a step at a time with
  its pointer and keys drawn in. When the app changes, run it again. There
  is one set, in the light theme, dimmed a little on a dark page: a dark set as
  well would double what the repository carries and the time to record them.
- **WebM, with MP4 for a browser that can't play it, and not GIF.** The clip of
  running a cell is 38 KB as WebM and 182 KB as a GIF with under half the
  pixels and 64 colours, and a GIF can't be paused.
- **Nothing is fetched until it is wanted**: a still as its place comes near,
  and a video when it plays. A clip plays when the reader reaches it, one at a
  time, twice, and then rests on its still. Each has Pause and Play, and a box
  at the top stops them playing by themselves; it starts unticked for someone
  whose device asks for less motion or less data.
- **The clips are not kept for offline use.** They would be most of what the
  site weighs, and the page says why they don't play.

Every address outside dewcode is named once, in `app/config.js`:

| Link | For now |
|---|---|
| Source code | https://github.com/deweydex/dewcode |
| Report a problem | https://github.com/deweydex/dewcode/issues/new |
| How to contribute | CONTRIBUTING.md in the repository |
| dewlab | https://deweydex.github.io/dewlab/ |
| The author's page | https://deweydex.github.io/ |

When dewcode.ie, dewlab.ie or the author's own page are ready, that file is the
only change, and a test checks that no other file names these addresses.

### The Column: My Work

Left of the page, on every page, one tree: **My work**, the folder Python
calls `/work`. Folders, notebooks and files, at any depth; inside a folder,
folders first, then notebooks, then files, each by name.

- **The + at its head**: what dewcode makes (New notebook, New file…, New folder, Start
  from an example…), then what comes from the computer (Add files…, which takes
  notebooks and .zip files too, and Add a folder…; see
  [Bringing Work In](#bringing-work-in)). What it makes goes in
  the folder of the notebook on show, or at the top on any other page; a
  folder or a .zip from the computer, a handout as a rule, goes at the top.
  Start from an example… lists the examples with a line on each; the one
  chosen opens as a copy beside the notebook on show.
- **Recent**, above the tree: the three notebooks opened last, each with the
  folder it is in. Hidden while there are three notebooks or fewer, when the
  tree shows them all anyway.
- **Each row's ⋯**, and the same menu on a right-click or the menu key. Every
  row's menu starts with **Copy path from** the notebook on show (relative,
  `../Week 2/marks.csv`) and **Copy full path** (`/work/Week 2/marks.csv`),
  each showing the path it copies. Then a folder: New notebook here, New file here…, New folder here, Add files here…, Rename, Move
  to…, Delete. A notebook: Rename, Duplicate, Move to…, Download or share…,
  Delete (the bar's ⋯ shows the same). A file: Open as a
  notebook (a `.py`), Download, Rename, Move to…, Delete. Rename shows F2 and Delete shows Del, the tree's keys.
- **Pressing a row opens it**: a notebook, or a file on a page of its own
  ([Opening a File](#opening-a-file)). Pressing a folder opens or shuts it. A
  file open on the page is marked as a notebook is, and a `.md` file unfolds to
  its headings. Recent stays a list of notebooks, and the plain address opens a
  notebook: a file is looked into from the notebook that uses it, and its row is
  one press away.
- **New file…** asks for a name with its ending, and says what the endings
  students use mean, because the ending is what makes it a Python file or a
  table. A name with no ending is asked for one; `.ipynb` makes a notebook; a
  picture or a sound, which can't be written here, is sent to Add files….
- **The notebook on show** is marked, has a download arrow, **Download or share**,
  and unfolds to its headings (`#` to `###` in its text cells, not inside
  code), which hang off a short rust line. Choosing a heading scrolls to it,
  and the heading being read is marked as the page scrolls, with the same
  accent bar as the current cell. The folders it is in open when it opens.
  The Tour and a shared notebook have no place in the tree; while one is on
  show it heads the column, with its headings.
- **Recently deleted**, the tree's last row while it holds anything: what was
  deleted in the last 30 days, each with Put back and Delete now. A folder
  goes there whole and comes back whole.
- **At the foot**, kept in view as the column scrolls, first **Download all**
  (see [Download All](#download-all)), which is about the work, then dewcode's
  own corner: **Help** (a question mark), a small menu with the Tour, Keys, Find and dewcode's own pages, and
  marked while the Tour is on show; **Install dewcode**; and **Give feedback**
  (a flag). Settings, about dewcode too, is in the bar over the panel it
  opens; from a page with no notebook it opens the newest first. These are
  about dewcode, not the work, and used now and then, so they are out of the
  way but labelled. Give feedback opens a small box beside
  it with three doors: I have a question (GitHub Discussions), Something gives
  an error and The page is wrong, or I could not follow it (each a short issue
  form, in `.github/ISSUE_TEMPLATE`), and a line saying GitHub asks for
  sign-in. While the column is folded, the notebook's ⋯ menu offers both.

How the tree behaves:

- **Rename** happens in the row (F2, or Rename in the menu). A name already
  in the folder, capitals aside, or one with a `/`, is said under the box and
  not taken; leaving the box lets a bad name go. A notebook's title is its name
  in the tree, under the same rule.
- **Move** by dragging a row onto a folder, or onto a row inside it, or onto My
  work for the top; or with Move to…, a list of every folder. Dragging moves,
  never copies. Files dragged in from the computer are added where they land.
- **A name already there**, when adding or moving, is a question: Replace it
  (the one there goes to Recently deleted), Keep both (this one gets a number:
  `data 2.csv`), or Cancel. Adding several, the answer can stand for the rest.
  A number already on the end of a name counts on only where the name without
  it is there too, so that it is a copy's number: a third *Lab* beside *Lab*
  and *Lab 2* is *Lab 3*, but a second *Week 3* is *Week 3 2*, not *Week 4*,
  and a second *Lab 1* is *Lab 1 2*, not *Lab 2*, which would read as the next
  week's or the next lab.
- **A path that would break**: before a rename or move, dewcode reads the code
  of every notebook for paths in quotes and the modules it imports. If one
  finds something now and would not after, a dialog names the notebook and the
  path, with Move anyway (or Rename anyway) and Cancel.
- **Delete** (the menu, or the Delete key) goes to Recently deleted, with a
  notice that says how many things went with a folder and offers Undo. Focus
  goes to the next row. Deleting the notebook on show, or its folder, goes to
  the notebook opened last; deleting the file on show goes back to the notebook
  it was opened from.
- **The keyboard**: the tree is one stop in the Tab order. Up and Down move;
  Right opens a folder or goes into it, Left closes it or goes to its folder;
  Home and End; Enter opens a notebook, a file or a folder; F2 renames; Delete
  deletes; typing the first letters of a name goes to it.
- **What stays**: which folders are open, and the column's width.

The column and the panel on the right are each 20rem wide, in text units, so
both keep their lines as the text grows, and the page between them is centred
in the window (see [The Measure](#the-measure)). Each has an edge that drags, or moves
by the arrow keys once focused; a width dragged to is kept in pixels, and a
double-click on the edge lets it go. A deep tree is a reason to widen the
column. The My work row is as tall as the sidebar's tabs, so the column, the
sidebar and the bar line up. The fold is remembered. On a window narrower than
about 1024 pixels the column is folded until its button opens it over the
page; Escape or choosing something closes it.

A new notebook left empty and with its first name isn't kept when you leave it,
so New notebook and first visits don't fill the column. Looking at a notebook
doesn't save it; only a change does. The plain address opens the notebook
opened or changed last. Switching notebooks stops the Python of the one left:
each notebook has its own Python, started when it opens. Looking into a file is
not switching: the notebook left for it keeps its Python.

### Paths, Taught by the Interface

Where the page shows a place, it shows the path code would use to reach it,
written as code writes it. The relative path, from the folder the notebook's
code runs in, comes first, since it works in Python, a web page, Jupyter and on
a website alike; the full path is there for whoever asks. The Tour and a shared
notebook run at `/work`, so their paths are from My work.

1. **Copy path**, in every row's menu, as above.
2. **The path in sight**: the line above a notebook's title is the folder its
   code runs in, `/work/Week 3/`, and follows a move. My work's heading has
   `/work` beside it. A file's name shows both of its paths under the mouse.
3. **Drag into code**: a row dragged from the column into a Python or
   JavaScript cell types its path, in quotes (bare when dropped inside a
   string); into a Web cell, bare.
4. **Errors that teach**: under a `FileNotFoundError`, Python's message
   unchanged, then where the notebook looked, and where in My work something of
   that name is, with its path from here: Copy that path, and Move it here when
   the folder looked in exists. A name found nowhere says so, and how to add it.
   A Web cell says the same under its page, for a file the page names.
5. **Completion inside quotes**: typing in a string in a Python, JavaScript or
   Web cell offers the folders and files that exist from here, folders ending in
   `/` so choosing one goes on into it, and `../` to climb. Python's own
   completion keeps to code outside strings. Ctrl+Space asks with nothing typed.
6. **Taught once, on purpose**: a Tour step, Where your files are, and a Paths
   section in the Python Reference.

### Find

One field in the bar, and Ctrl K (⌘K on a Mac) reaches it from anywhere,
inside a cell included. It is built to the combobox pattern: the field keeps
focus while Up and Down move through what it found, Enter opens the one
chosen, Shift+Enter shows it in the column without opening it, and Escape
clears what was typed and then closes. A screen reader hears each result with
where it is, and how many there are.

It finds, in this order, each group with a few at most:

1. **An answer**, to the few questions a student asks in words no control
   uses: how to save, where an account is, how to get something back, what a
   path is. Each answer leads somewhere where it can (Download or share,
   Recently deleted).
2. **Notebooks, folders and files**, each with its folder as a path (`Week 2/`),
   those beside the notebook on show first.
3. **Headings** of every notebook, with the notebook they are in.
4. **Settings**, by their names and choices; choosing one opens the panel at
   it, its control focused.
5. **The Reference**, by section and topic, in all four languages; choosing
   one opens it in the panel, unfolded, its heading focused.
6. **The Tour**, by its headings.
7. **Lines of cells**, code and text alike; choosing one opens its notebook
   with the line chosen.
8. **Recently deleted**, with where it was and when; choosing one puts it back.

After **Do** (below) come **Examples**, by their names and what each teaches;
*example* lists all of them, in the order they have under the mark. Choosing
one opens a copy.

Between headings and settings, a ninth group, **Do**: the actions that apply
now, from the list in A Place for Every Control, found by their word or by the
words students use instead (*upload*, *restart kernel*, *dark*). Each says
where it lives, and its key if it has one. Enter does it. Shift+Enter is
**Show me**: Find closes, the column unfolds if it must, the menu the action is
in opens, and focus lands on it with an outline that pulses three times (and
does not pulse if motion is reduced), so the student finds it there next time.
For a control in sight, such as Run all, focus goes to the control itself.
With nothing typed, Find lists every action that applies, grouped by whose it
is (This notebook, This cell, Python, My work, The panel, Help), with nothing
chosen, so Enter in an empty field does nothing: Jupyter's menubar, shown only
when asked for. The student's own things come before the actions, so a
notebook called Start beats Restart Python.

Choosing a file opens it; Shift+Enter shows it in the column. On a file's page,
"beside" and `../` go by the folder of the notebook behind it.

A slash makes it a path. `week 2/` lists what is in Week 2, capitals aside;
`../` lists the folder above the one the notebook's code runs in; `/work/` is
My work; letters after the last slash narrow the list. A folder chosen goes on
into it, in the field, as completion inside quotes does. A path that reaches no
folder says so. So the field is a place to try a path and have the tree answer.

The notebook on show is searched as it is on the page, not as last saved.
Settings, the Reference, the Tour and the examples' list are read once a page;
notebooks each time the field opens.

### A Place for Every Control

The student this is for opens dewcode in week one, has never seen a notebook,
and will do the same dozen things all term. So each kind of thing lives in one
place, says what it does in one word, and can be found by typing what they want
when they cannot see it. The rules:

1. **One home per owner.** A control lives with what it acts on: the
   student's notebooks and files in the column, the notebook at work and
   Python in the bar, a cell on the cell, things to consult in the panel,
   dewcode itself at the column's foot, but Settings with the panel it opens.
2. **Every thing has one ⋯**, at its top right, and right-click opens the
   same menu. What is done often is a visible button, never only in ⋯.
3. **Every ⋯ reads in the same order**: show or hide; what is special to this
   kind of thing; copy, rename, move; then a line, and Delete last.
4. **One word per action, everywhere**, in a menu, a tooltip, a notice and
   Find, from the table below.
5. **An ellipsis promises a window.** Download or share… opens one;
   Duplicate happens at once.
6. **Keys are shown where they work**, beside a menu item, in a tooltip, in
   Find; F2 and Del only in the column's menus, since they work in the tree.
   No key is the only way to do anything.
7. **Everything can be found by name** in Find.
8. **Nothing is lost in one click**: deleting gives Undo, and Recently deleted
   keeps it a month.
9. **Controls appear when they apply** (Stop while code runs, Clear when there
   is output), in a place that is kept, so nothing jumps.

| Say | Not |
|---|---|
| Run, Run all, Stop | Execute, interrupt |
| Restart Python | Restart, restart kernel |
| Duplicate | Make a copy, Copy (for a whole thing) |
| Download or share… | Keep a copy, Export, Save as |
| Rename | |
| Delete | Remove, Trash |
| Hide code, Hide output | Collapse, fold |
| Clear (a cell); Clear all outputs (the notebook) | Clear output |
| Help (which opens the Tour) | |
| Add files (notebooks and .zip files too) | Upload, Open, Import |

The words students use instead, and Jupyter's and Colab's, are kept as each
action's other words, so Find knows them without the page using them.

**One list.** `app/actions.js` holds every action: its word, those other
words, whose it is, where it lives (in sentences, for Find), its key, and its
place: a control, or a menu and the section of it. A page provides handlers for
the actions it can do now (the notebook page the bar's, Python's and the cell
being worked on's; the column its + and its foot), and the menus are drawn from
the list with those handlers, so a menu cannot use a word the list doesn't.
Find reads the same list, and Show me uses each action's place.

## The Notebook Page

Under the bar, the cells. Between any two cells, and before the first, a faint
line offers three buttons: **+ the kind of the nearest code cell above** (+
Python where there is none), **+ Text**, and **+ more ▾** with the other kinds.
The first button never moves, so it always makes more of the same; a text cell
above doesn't count, so Text is never offered twice. A teacher's "click +
Python" still holds where Python is what the notebook has been doing, and a
SQL notebook offers SQL without a trip to a menu. The empty notebook offers all
five. The line shows fully on hover, focus or tap. The ⋯
menu in the bar holds the rest of the notebook, as The Bar says. **Cells | File**,
at the right of the title, switches between the cells and File view. It was
planned for the bar, which has no room for it on a laptop; by the title, it
sits over the thing it changes.

Right-click on a cell's corner, its foot or its margin opens its ⋯, as it does
on a row in the column; so do Shift+F10 and the menu key there. In code and in
output the browser's own menu stays, for copy and paste. A cell's ⋯ keeps
**Add a cell below…**, since the line between cells shows only on hover.

An empty notebook shows a button for each kind of cell and one sentence: your
work saves itself in this browser.

On a screen narrower than about 640 pixels, a note under the bar says dewcode
works best on a bigger screen, and can be closed for the visit. A phone layout
is a separate piece of work.

**File view** shows the whole notebook as one Python file, in the `.py` format
described under [Saving, Keeping and Sharing](#saving-keeping-and-sharing), and
**Run the file** runs it top to bottom from a fresh start. It is the bridge to
how Python is written everywhere else. Switching back gives the cells again,
with any edits made in the file.

- **The file** is one Python editor holding every cell in order, a rule over
  each `# %%` line. The `.py`'s first line, which carries the notebook's name,
  is left out: the title is just above. Code hidden in Cells is shown here.
- **Edits are kept as they are made**, as they are in a cell. The file is read
  against the cells as they were when File view opened (`app/fileview.js`). A
  cell whose part is unchanged is that same cell, wherever it now stands; an
  edited one keeps its output, marked Changed since it ran; a `# %%` line makes
  a new one. So undo puts a cell back, and cut and paste moves it, output and
  all.
- **Run the file** (the bar's Run all takes this name; also Shift+Enter and
  Ctrl+Enter) starts Python again if anything has run, then runs the whole
  text as Python runs a file: line numbers count from the file's top, the
  file is named after the notebook, `__file__` is set, a syntax error stops
  all of it, and a value on a line of its own isn't shown. A file that runs
  and shows nothing says so, and why. Its output shows under it, and isn't kept
  with the notebook. An error offers **Go to line 17**, since the output can be
  a long way below.
- **What a file leaves out**: SQL, JavaScript and Web cells are comments, and a
  line under the Run button says so when there are any. A text cell's pictures
  stay on the cell, named in its words, and can't be seen in the file. A title
  after `# %%`, which some editors allow, isn't kept.
- A notebook always opens in Cells. The cursor, the headings in the column and
  Find's results all go to the same place in either view.

### Tooltips

dewcode draws its own tooltips rather than the browser's: after a short pause
under the mouse, and at once when the keyboard reaches a control, with the key
that does the same thing where there is one (Run: Shift+Enter; a grip: ↑ ↓).
Escape, a click or scrolling hides one. A tooltip is tied to its control for
screen readers while it shows, and sits above an open dialog.

### The Sidebar

One panel opens on the right, over the page on a narrow screen and beside it on
a wide one. Its edge can be dragged to make it wider or narrower; with the edge
focused, the arrow keys do the same (Shift for bigger steps), Home and End go to
the narrowest and widest, and a double-click puts it back. The width is
remembered. The cells keep their own measure (see [The Measure](#the-measure)),
so a wider sidebar takes empty space before it squeezes the cells. It has three tabs
(files are in the column on the left):

- **Variables:** every name the student's code has made, with its type and a
  short view of its value, refreshed after each run. A table shows its shape; a
  list shows its length.
- **Reference:** short notes on each language, with examples; see
  [The Reference](#the-reference).
- **Settings:** the page, the editor, and cells: the borders round code, the
  colours for each kind of cell, what shows beside Run, and whether a Web
  cell's parts are tabs or side by side.

## Cells

A cell has no margin of its own: a little room to its left holds the **grip**
(six dots, shown on hover, on the current cell and on focus) and, on the cell
being worked on, a bar in its kind's colour. The grip moves the cell: drag it,
and a line shows where the cell will land; the page scrolls near the top and
bottom of the window, and Escape cancels. Focused, the grip moves the cell with
the up and down arrows, and a screen reader hears its new place.

At the cell's top right, inside it, is its **corner**: the cell's kind and ⋯.
The kind is named in its own colour (below), a lighter tint on other cells and
full strength on the current one; a reader can keep it to the current cell
alone. The corner is clear: the code's own tint shows through it. Only when a
line of code or words reaches under it does it take the colour behind it, so
what runs under it fades out rather than showing through the kind's name; on
the cursor's line it takes that line's colour, so no band shows. The kind is a button: it
offers the other four kinds, and a cell keeps its words when it changes, losing
only its output, with Undo. The wide margin it replaces came from the paper
copybook, where the margin held the question number; on a screen it was a
column of empty paper beside every cell.

Under the code of a Python, SQL, JavaScript or Web cell, at its left edge, is
its **Run** button, always there: after typing, the hand is already at the
left, and the far right of a wide cell is a long way to travel. On other cells
it is a hollow triangle in a lighter blue, without the word (a setting shows
the word); on the current cell it is the filled **Run**, with a **▾** beside it
for Run this and all above and Run this and all below. Beside Run, the row says
what state the cell is in, always in words as well as colour: its number in the
order cells ran, like [3], and how long it took (and when, if chosen);
**Changed since it ran**, with a rust dot, when the code has changed since, so
the output may not match it; **Failed**, with a red dot; or **Not run yet**.
Shift+Enter is shown beside it on a current cell that has not run. **Clear**,
at the far end, takes the output away. Each of these can be turned off in
Settings. The ⋯ holds what is done to a cell now and then: Hide code or Show
code, Hide output or Show output, Copy the code, Add a cell below, Duplicate,
Move up, Move down and Delete, and for a Web cell its page's choices. Hidden
code or output leaves a one-line stub ("Show code (12 lines)", "Show output")
that shows it again; it is kept with the notebook, and in a `.ipynb` copy as
JupyterLab's own `source_hidden` and `outputs_hidden`.

| Kind | What it does |
|---|---|
| **Python** | Runs in the shared Python session. Every Python cell sees the names earlier cells made. Output, plots and errors appear below it. |
| **Text** | Markdown: headings, bold, italics, lists, links, code, tables, maths and pictures (below). Renders when the cursor leaves it. Its **Edit** button opens it, and reads **Display** while it is open; clicking the words only selects them, so they can be copied or pointed to. |
| **SQL** | Runs against one SQLite database called `db`, shared by every SQL cell and by Python, where it is the same `db`. A cell may hold several statements; the last one's result shows, as a table for a `SELECT` or a count of changed rows otherwise. |
| **JavaScript** | Runs in a sandboxed frame that keeps its values between runs, like Python's session. `console.log()` and errors show below the cell. It cannot be stopped once started, and the Tour says so. |
| **Web** | Three tabs, **HTML**, **CSS** and **JavaScript**, each showing how many lines it holds, so a part with code in it is never out of sight; **Side by side**, an icon in the cell's corner beside the kind (as the choice is about the whole cell), shows all three at once, each named over its own box, and is remembered as a setting. Side by side is three across in a wide cell; in a laptop's cell, HTML on the left with CSS and JavaScript one above the other on the right, rather than three boxes too narrow to write in; in a narrow cell, one above another. **Run** shows the page in a sandboxed frame below; its JavaScript runs inside that frame and cannot reach the notebook. The page can use the files in My work by name (see [Files a Page Uses](#files-a-page-uses)). What the page prints with `console.log`, and its errors (counted from the JavaScript tab's own first line, or from the first line of the script file they are in), show under the frame. The cell's ⋯ menu opens the page full size in a tab of its own (still sandboxed, and without a way back to dewcode's window), makes it a project (a folder of real files named after the page's `<title>` or first heading; see [The Page an .html File Makes](#the-page-an-html-file-makes)), or downloads it: **Download the page…** asks which, one `.html` file with everything inside it, or `index.html`, `style.css`, `script.js` and the files it uses in a `.zip`, the way a site keeps them. A JavaScript cell stays what it was, a place to try JavaScript with no page: three parts in one cell, like CodePen, were chosen over JavaScript cells that act on the page above them, which re-running that page would wipe. |

Keys: Shift+Enter runs and moves to the next cell; Ctrl/Cmd+Enter runs and
stays; Ctrl/Cmd+F finds and replaces in the cell; Tab indents; Ctrl+Space
suggests names in Python and Enter takes one; Esc closes a suggestion list or
finishes a text cell; the arrows move a cell from its grip. **Keys**, in Help,
lists them.

Python cells complete names as the student types, from the live session, so a
DataFrame's columns complete after the cell that made it has run. A name typed
in full brings no list, so Enter after it is a new line, and a list never opens
once the reader has left the cell. Pausing on a
name shows its documentation.

### Files a Page Uses

A path in a Web cell means what it means in the Python cell above it:
`<img src="cat.png">` is the picture beside the notebook, and
`../images/cat.png` the one in the folder above. What a stylesheet names is
found from the stylesheet, as browsers do.

- **Only the files its code names.** The page stays closed off in its frame,
  so it can't look through My work. When the cell runs, dewcode reads its three
  parts for the files they name (and reads any stylesheet or script among them
  for what that names), and draws the page with those inside it as `data:`
  addresses. Letting the page ask for any path as it ran was the other choice:
  simpler for `"week" + n + ".csv"`, but then the code of a shared notebook
  could try every name it liked.
- **In HTML and CSS** the file goes where its name was: `src`, `srcset`,
  `poster`, a linked stylesheet or icon, `url()` and `@import`, in a `style`
  too. **In JavaScript** a name works in `fetch()`, `XMLHttpRequest`, `.src`,
  `setAttribute()`, `new Audio()`, and in HTML or a style the script puts in
  the page. Asked what a picture shows, the page still answers `cat.png`.
- **A name put together as the code runs** can't be read beforehand. When the
  page asks for one that is there, the message says to write the whole name
  somewhere in the JavaScript, in a list for example.
- **A file that isn't there** is named under the page, with where it was looked
  for, where something of that name is, and the line that names it. `fetch()`
  gets a 404, as from a website. Nothing is asked of the site dewcode is on,
  and web addresses are left alone.
- **It is done when the cell runs**, not while its code is typed, and what a
  Python cell above has just written is there first. A page can carry 25 MB of
  files; what is past that is named under it, and still goes in the `.zip`.
- **A link** in the page would take the frame to an address it can't show, so
  pressing one says where it goes under the page: a file, or a web address to
  open in a tab. A link to a place in the page goes there.
- **In a tab of its own** the page has its files too, and what it is missing is
  said along the foot of the tab.

**Taking the page away.** One `.html` carries its files inside it. The `.zip`
keeps them at the paths the code uses, so the page opens from the unzipped
folder with no dewcode. When a path climbs, the `.zip` starts from the folder
that holds everything, with the page in its own folder there
(`Week 3/index.html`, `images/cat.png`): the student's code is not changed. A
`style.css` of the student's own stays, and the CSS tab's becomes
`style-2.css`. Files the page links to go in as well. A browser lets no page
opened from a folder read other files with `fetch()`, so the `.zip` adds
`files.js`, with copies of what the JavaScript reads, used only when the page
is opened that way; a comment at its top says so, and that a website doesn't
need it.

### Maths and Pictures in Text Cells

Maths is written as Jupyter writes it, so a notebook brought from Jupyter or
Colab reads the same: `$x^2$` inside a line, and `$$...$$` for a formula set
apart on a line of its own. KaTeX draws it, from a copy kept in the site, so
maths works offline; it is loaded the first time a page has maths on it, so a
notebook without maths starts no slower. A dollar sign is money, not maths,
when the one after it follows a space or comes before a digit, so "$5 or $10"
stays as written; `\$` is a dollar sign anywhere. Maths in code (`` `$x$` ``)
stays code. A slip in the TeX shows in red, as typed, and the rest of the cell
still draws. KaTeX also writes each formula as MathML, which screen readers
read. Python can show maths too: `from IPython.display import Math`, then
`Math(r"\frac{1}{2}")`, and anything with a `_repr_latex_`, such as a sympy
expression. The .html copy keeps the maths as MathML, which browsers draw
without KaTeX's fonts.

A picture pasted or dragged into a text cell while it is being edited is kept
inside the cell, as Jupyter keeps one: as an attachment, named in the words as
`![Describe the picture](attachment:picture.png)`, with the words in the
brackets selected, to be written over with what the picture shows. They are
what a screen reader says, and what shows if the picture can't. A second
picture gets a name of its own (`picture-2.png`). One over a megabyte is drawn
again at most 1600 pixels across, as a JPEG, and the notebook says so; one
still over five megabytes is refused, with a reason. A picture whose words are
deleted is left out when the notebook is saved as a file, and dropped from the
cell the next time the notebook opens, when no Undo can want it back. Pictures
go with a `.ipynb` and the .html copy, and Duplicate copies them; a share link
leaves them out, as it leaves out outputs.

## Criteria

What each part must do, written so it can be checked. The test beside each is
the browser test that checks it (all in `tests/`); a criterion with no test yet
says so.

### Every Cell

| Criterion | Checked by |
|---|---|
| Shift+Enter runs a cell and moves to the next, making one at the end, but never after an empty cell | `test_shift_enter_runs_and_moves_on_but_never_adds_an_empty_cell_after_an_empty_one` |
| Each cell names its kind at its top right; Run's row shows the order it ran in, and says Changed since it ran, Failed or Not run yet in words | `test_python_cells_share_names…` (order), `test_runs_row_says_whether_a_cell_ran_changed_or_failed` |
| Run all becomes Stop while anything runs, and the keyboard stays on it | `test_run_all_becomes_stop_while_a_cell_runs_and_comes_back_after` |
| The ▾ beside Run runs the cells above or below; Clear takes the output away | `test_the_arrow_beside_run_runs_the_cells_above`, `test_runs_row_says_whether_a_cell_ran_changed_or_failed` |
| A cell's ⋯ copies its code and adds a cell below | `test_a_cells_menu_adds_a_cell_below_and_copies_the_code` |
| A cell can be moved, duplicated and deleted, and a deletion can be undone | `test_cells_can_be_moved_duplicated_deleted_and_brought_back` |
| A cell moves by dragging its grip, with a line where it will land, and by the arrows on the focused grip; Escape cancels a drag | `test_a_cell_moves_by_dragging_its_grip_and_by_arrow_keys_on_it` |
| A cell's kind changes from its name at its top right, keeping its words and dropping its output, with Undo | `test_a_cells_kind_changes_from_its_margin_and_keeps_its_words` |
| Hidden code and output leave a stub, and stay hidden after a reload and in a `.ipynb` copy | `test_hidden_code_and_output_leave_a_stub_and_survive_a_reload_and_a_copy` |
| A cell's tools appear on hover and focus, and can be reached by keyboard | `test_a_cells_tools_show_on_hover_and_on_focus_and_tab_reaches_them` |
| How long a cell took shows beside Run, unless turned off in Settings | Not yet tested |
| Settings set the borders, the kind colours and what shows beside Run, kept for the next visit and applied before the page draws | `test_cells_settings_set_borders_colours_and_whats_beside_run` |
| A seam offers the kind of the nearest code cell above, then Text, then the rest under + more; a text cell doesn't count, and a change of kind carries through | `test_a_seam_offers_more_of_the_code_above_then_text_then_the_rest` |

### Python Cells

| Criterion | Checked by |
|---|---|
| Cells share names; the last line's value shows itself | `test_python_cells_share_names_and_the_last_line_shows_itself` |
| Names are suggested as they are typed; one typed in full leaves Enter alone, and no list opens after the reader has left | `test_names_are_suggested_where_they_help_and_not_in_the_way` |
| print() output arrives while the cell runs | `test_print_output_arrives_while_the_cell_is_still_running` |
| A DataFrame shows as a table; a plot shows without plt.show(); plt.show() splits plots | `test_a_dataframe_shows_as_a_table_and_a_plot_without_show` |
| display(), HTML() and Markdown() work as in Jupyter | `test_display_html_and_markdown_work_as_in_jupyter` |
| An error shows only the student's own lines, with a plain hint | `test_an_error_shows_only_the_students_lines_and_a_hint` |
| input() waits for an answer typed under the cell | `test_input_waits_for_an_answer_typed_under_the_cell` |
| Stop interrupts a running cell and keeps earlier names | `test_stop_interrupts_a_long_cell_and_keeps_python_names` |
| interact() makes a slider, dropdown, text box or tick box for each argument; changing one runs the function again and its new output replaces the old | `test_each_control_runs_the_function_again_and_replaces_what_it_showed` |
| A plot under the controls redraws in place; an error in the function shows under the controls and the cell is not run again | `test_a_plot_redraws_in_place_and_an_error_stays_under_the_controls` |
| interact_manual waits for its Run button, which a screen reader names apart from the cell's own | `test_manual_controls_wait_for_their_button` |
| After Restart or a reload the controls keep their last result, cannot be moved, and say to run the cell; a copy for Jupyter keeps the result | `test_a_saved_notebook_keeps_the_last_result_and_says_how_to_use_the_controls` |
| Each kind of argument makes the control Jupyter makes, and a wrong one says what would work | `tests/test_widgets.py`, in plain Python |
| What code writes and deletes is kept (deleted to Recently deleted), a .py beside the notebook imports, and Python starts again from what was kept | `test_what_code_writes_and_deletes_is_kept_and_imports_from_its_folder` |
| Code runs in its notebook's folder and sees the whole tree, notebooks as .ipynb; its own .ipynb reads as it now stands and can't be written | `test_code_runs_in_its_notebooks_folder_and_sees_the_tree` |
| A move in the column reaches Python at once, and moving the notebook moves where its code runs | `test_a_move_in_the_column_reaches_python_at_once` |
| Renaming the folder a notebook is in keeps its files beside its code | `test_renaming_the_folder_a_notebook_is_in_keeps_its_files_beside_its_code` |
| A cell that uses a module changed since Python read it is told, however it was imported: by name, by `from`, under another name, through the notebook's own functions and classes, or through another module | `test_a_cell_that_uses_a_changed_module_is_told_however_it_was_imported`, `test_a_module_that_another_module_imports_is_named_too`, `test_a_package_and_its_parts_are_told_apart` |
| A name missing from an old version is explained, not only refused | `test_a_function_added_since_and_not_found_is_explained` |
| A file changed and changed back, a renamed folder, a failed import since fixed and a file never imported are not called changed | `test_a_file_changed_and_changed_back_has_not_changed`, `test_a_file_deleted_or_moved_is_gone_and_a_renamed_folder_is_not`, `test_a_failed_import_says_nothing_once_the_file_is_fixed`, `test_files_never_imported_and_other_libraries_are_left_alone` |
| There is one notice for a changed module, under the cell that used it last; its button starts Python again and runs down to that cell | `test_the_notice_is_where_a_module_was_used_last_and_its_button_puts_it_right` |
| The notice goes with a restart, a `reload()`, Clear, or when the file is as it was | `test_the_notice_goes_with_a_restart_or_when_the_file_is_as_it_was`, `test_reading_a_module_again_in_code_ends_it` |
| A module deleted or moved after import says where its file is, and offers no restart | `test_a_module_deleted_or_moved_after_import_says_where_it_is_and_offers_no_restart` |
| A module changed in the folder on the computer is caught; an `interact()` control is told too, and Run the file reads the file as it is | `test_a_module_changed_in_the_folder_on_the_computer_is_caught`, `test_controls_are_told_and_run_the_file_reads_the_module_as_it_is` |
| A run reads no module file that is as it was | `test_a_run_reads_no_file_that_is_as_it_was` |

### SQL, Text, JavaScript and Web Cells

| Criterion | Checked by |
|---|---|
| SQL cells share one database with Python's `db`; a missing table gets a hint | `test_sql_cells_share_one_database_with_python` |
| Text cells show Markdown written out, and drop anything that could run | `test_text_cells_render_markdown_and_drop_anything_that_runs` |
| A notebook from someone else runs nothing until Run, whatever its notes and saved outputs hold: eleven ways that HTML can carry code | `test_a_notebook_from_someone_else_runs_nothing` |
| JavaScript cells keep `var` names between cells and can't reach the page | `test_javascript_cells_keep_var_names_and_cannot_reach_the_page` |
| Web cells show their page in a sandboxed frame with their CSS | `test_web_cells_render_their_page_in_a_sandboxed_frame` |
| A Web cell's JavaScript runs in its page, and what it prints and its errors show below | `test_a_pages_javascript_runs_in_it_and_its_prints_and_errors_show_below` |
| A Web cell's page uses the files its code names, beside the notebook or through `../`, in HTML, CSS, a linked stylesheet or script, and stays closed off | `test_a_page_uses_the_files_its_code_names` |
| JavaScript reads and shows files however it names them, and is told the names it wrote | `test_javascript_reads_and_shows_files_however_it_names_them` |
| An error in a page names the file it is in and that file's line | `test_errors_count_lines_in_the_file_they_are_in` |
| A file a page names that isn't there is said under it, with where it is; the site is asked for nothing and web addresses are left alone | `test_a_file_that_is_not_there_is_named_under_the_page` |
| A file's name put together as the page runs is explained | `test_a_name_put_together_as_the_page_runs_is_explained` |
| A link pressed in a page never leaves it blank | `test_a_link_never_leaves_the_page_blank` |
| A picture Python has just written shows in a page run after it | `test_a_picture_python_has_just_written_shows_in_the_page_below` |
| A page in a tab of its own, and as one .html, has its files | `test_a_page_in_a_tab_of_its_own_has_its_files`, `test_a_page_downloaded_as_one_file_carries_its_files` |
| A page's .zip opens from its unzipped folder with no dewcode, its files at the paths its code uses | `test_a_page_downloaded_as_separate_files_opens_with_no_dewcode` |
| A page's .zip keeps a stylesheet of the student's own | `test_separate_files_keep_the_students_own_stylesheet` |
| A notebook's .zip and its .html copy hold what its pages use | `test_a_hand_in_and_a_page_to_read_hold_the_pages_files` |
| Moving a file a page uses warns first | `test_moving_a_picture_a_page_shows_warns_first` |
| Addresses are found wherever HTML and CSS name them, and the rest of the code is left as written | `test_addresses_are_found_and_the_rest_of_the_code_is_left_as_written` |
| A Web cell's parts are tabs with line counts, or side by side | `test_a_web_cell_shows_its_parts_as_tabs_with_line_counts_or_side_by_side` |
| A Web cell's page opens full size in a tab of its own with no way back to dewcode's window | `test_a_web_cell_opens_in_a_tab_of_its_own` |
| A page downloads, from one choice in the cell's menu, as one file or as three in a .zip, and either opens and runs in a browser | `test_a_page_downloads_as_one_file_or_three_that_open_in_a_browser` |
| A text cell opens only from its Edit button (or Enter on its words); clicking the words selects them | `test_a_text_cell_opens_only_from_its_edit_button` |
| Maths in a text cell is drawn; money and code stay as written; a slip shows in red | `test_maths_is_drawn_and_money_and_code_stay_as_written` |
| The .html copy keeps maths, as MathML | `test_maths_goes_into_a_page_to_read_as_mathml` |
| A pasted picture is kept on its cell under a name of its own, and goes into the .ipynb and back | `test_a_pasted_picture_is_kept_on_the_cell_and_in_the_ipynb` |
| A picture whose words are gone is left out of the .ipynb | `test_a_picture_whose_words_are_gone_is_left_out_of_the_ipynb` |
| Python shows a formula with `IPython.display.Math` | `test_python_can_show_a_formula` |

### The Reference

| Criterion | Checked by |
|---|---|
| Every entry has one example or one tool, in a language dewcode runs | `test_every_entry_has_one_example_or_a_tool_in_a_known_language` |
| Every Python example runs in dewcode's Python | `test_the_python_examples_run` |
| Every SQL example runs on a new database | `test_the_sql_examples_run_each_on_a_new_database` |
| Every JavaScript example runs | `test_the_javascript_examples_run` |
| The tab opens on the current cell's language, keeps a chosen one, and finds | `test_the_reference_opens_on_the_current_cells_language_and_finds` |
| Insert goes into the current cell when it is the right kind, or a new cell below | `test_insert_puts_an_example_in_the_current_cell_or_a_new_one` |
| The colour picker gives hex, rgb(), hsl() and the nearest name, and refuses what isn't a colour | `test_the_colour_picker_gives_each_form_and_the_nearest_name` |
| The page of its own shows all four languages, every topic's name in view, coloured, with Copy and no Insert | `test_the_reference_page_shows_every_language_with_copy_but_no_insert` |
| Searching puts a section whose name matches first, whole, then topics named by the words, then those that say them; code alone counts only when nothing else is found; Enter opens the first | `test_searching_puts_the_section_named_first_then_the_topics_named` |

### The Notebook as a Whole

| Criterion | Checked by |
|---|---|
| Work saves itself and is listed in the column | `test_work_saves_itself_and_is_listed_in_the_column` |
| An edit made just before a reload is kept, every time in forty | `test_an_edit_just_before_a_reload_is_kept` |
| What was just typed is kept through a reload and through another page | `test_what_was_just_typed_is_kept_whatever_comes_next` |
| A notebook or a file that couldn't be saved is saved once there is room, with nothing more typed; a download has it meanwhile | `test_a_notebook_that_could_not_be_saved_is_saved_once_there_is_room`, `test_a_file_that_could_not_be_saved_is_saved_once_there_is_room` |
| Leaving a page that couldn't be saved loses nothing, and closing the window asks first | `test_leaving_a_page_that_could_not_be_saved_loses_nothing`, `test_closing_the_window_asks_first_when_something_could_not_be_saved` |
| A notebook open in two tabs shows in each what was typed in the other, and Python keeps its names | `test_a_notebook_in_two_tabs_shows_in_each_what_was_typed_in_the_other`, `test_python_keeps_what_it_knows_when_another_tab_changes_the_notebook` |
| Changed in two tabs at once, both versions are kept | `test_a_notebook_changed_in_two_tabs_at_once_is_kept_twice` |
| An .ipynb copy added opens again with every kind of cell; so does a .py copy, from its own menu | `test_ipynb_and_py_copies_open_again_with_every_kind_of_cell` |
| A share link opens the notebook without keeping changes, and Make my own copy keeps one | `test_a_share_link_opens_the_notebook_without_keeping_changes` |
| The `.html` copy shows the notebook and its outputs, names each cell's kind, holds no script, and its link opens the notebook in dewcode | `test_the_html_copy_shows_the_notebook_runs_nothing_and_links_back` |
| Every cell of the Tour runs | `test_every_tour_cell_runs` |
| Every cell of every example runs | `test_every_example_cell_runs` |
| An example that comes with files opens in a folder of its own with them beside it; started again, it makes a second folder and asks nothing | `test_an_example_that_comes_with_files_gets_a_folder_of_its_own_each_time` |
| The sidebar's edge can be dragged and moved by keyboard, and its width is kept | `test_the_sidebar_edge_can_be_dragged_and_moved_by_keyboard` |
| Variables, Reference and Settings each open their part of the panel, show which is open, and shut it | `test_each_panel_button_opens_its_part_and_shuts_it_again` |
| Clear all outputs empties every cell and can be undone; Keys lists the keys | `test_the_notebook_menu_clears_every_output_and_can_bring_them_back` |
| Restart and run all runs every cell in order from a fresh Python | `test_restart_and_run_all_runs_every_cell_from_a_fresh_start` |
| A web page that is running keeps running while cells are added, moved and deleted around it | `test_a_web_page_keeps_running_while_cells_come_and_go_around_it` |

### The Site

| Criterion | Checked by |
|---|---|
| About says who made dewcode, and links to the source, dewlab, the author and the licence | `test_about_says_who_made_dewcode_and_links_to_the_source_dewlab_and_the_author` |
| Every feature on What dewcode can do has its clip, and all the clips together stay under 5 MB | `test_every_feature_has_its_clip_and_they_are_light` |
| A clip plays when it is reached, one at a time, and can be paused | `test_a_clip_plays_when_it_is_reached_and_can_be_paused` |
| For someone who asked for less motion, no clip plays until they press Play | `test_nothing_moves_for_someone_who_asked_for_less_motion_until_they_press_play` |
| Each feature leads to somewhere to try it | `test_each_feature_leads_to_somewhere_to_try_it` |
| What Teach with dewcode says of amounts and addresses is what the code does | `test_teach_with_dewcode_says_what_the_code_does` |
| The pages about dewcode lead to each other, and each section's address opens its page there | `test_the_pages_about_dewcode_lead_to_each_other_and_open_at_a_section` |
| A small screen gets a note that dewcode works best on a bigger one, which can be closed | `test_a_small_screen_gets_a_note_that_can_be_closed` |

### The Page: the Column, the Mark and Tooltips

| Criterion | Checked by |
|---|---|
| The plain address opens the newest notebook, or the Tour when there are none; `#/help` goes to the Tour | `test_the_plain_address_opens_the_tour_first_then_the_newest_notebook` |
| A cell holds 80 characters of code and a paragraph about 70, at any text size, where the window has room; Run is under the code | `test_the_page_is_set_in_characters` |
| Every notebook is in the column; the one on show is marked and follows a rename; deleting it goes to the one opened last; the Tour opens from Help at the foot, which marks Help, and unfolds to its headings | `test_every_notebook_is_in_the_column_and_the_tour_at_its_foot` |
| Give feedback offers three doors to GitHub and closes with Escape; with the column folded, the ⋯ menu offers it | `test_give_feedback_offers_three_doors_and_closes_with_escape` |
| A new notebook left empty and unnamed is not kept | `test_a_new_notebook_left_empty_and_unnamed_is_not_kept` |
| A change made just before leaving the page is kept, a new notebook's first included | `test_a_change_made_just_before_leaving_is_kept` |
| The notebook on show lists its headings, not those in code; choosing one goes there; the mark follows the reading and the list follows edits | `test_the_current_notebook_unfolds_to_its_headings_and_follows_the_reading` |
| The column folds away and stays folded; on a narrower window it opens over the page and Escape closes it | `test_the_column_folds_away_and_opens_over_a_narrow_window` |
| Files added in the column are kept, and deleted, without Python | `test_files_added_in_the_column_are_kept_without_python` |
| A folder holds notebooks; a new one goes beside the one on show; folders come first, and all is kept | `test_a_folder_holds_notebooks_and_new_ones_land_beside_the_one_on_show` |
| Renaming happens in the row and refuses a name already in the folder; the title follows, and can't take such a name either | `test_renaming_in_place_refuses_a_name_already_in_the_folder` |
| Move to… and dragging move; a name already there asks Replace it, Keep both or Cancel; a folder can't go inside itself | `test_move_to_and_dragging_move_and_a_name_already_there_is_a_question` |
| Deleting goes to Recently deleted, whole, with Undo; Put back and Delete now | `test_deleting_goes_to_recently_deleted_with_undo_and_put_back` |
| The tree answers the keyboard: arrows, Home and End, Enter, type-ahead; one row in the Tab order | `test_the_tree_answers_the_keyboard` |
| Adding a file with a name already there asks; a .ipynb added is a notebook | `test_adding_a_file_with_a_name_already_there_asks` |
| One notebook added on its own opens, under the name it had here; several things are added without leaving the page, and a notice says what and where; an .ipynb that can't be read is kept as a file and said | `test_one_notebook_added_opens_and_several_things_are_added_and_said` |
| Add files here… in a folder's menu puts a .zip in that folder; from the + it goes at the top | `test_a_folders_own_add_files_puts_a_zip_in_that_folder` |
| Files dropped on the page are added to My work, not typed into the cell under them | `test_files_dropped_on_the_page_are_added_and_not_typed_into_a_cell` |
| Start from an example… in the + lists every example, and Find offers each by name; the one chosen opens beside the notebook on show | `test_an_example_starts_from_the_plus_or_from_find_beside_the_notebook_on_show` |
| Moving a file that code names warns first | `test_moving_a_file_that_code_names_warns_first` |
| The column's edge drags and moves by keyboard, and its width is kept and drawn from the start, with no jump | `test_the_column_is_as_wide_as_it_is_dragged_and_stays_so` |
| The line above the title shows where code runs and follows a move; Copy path shows and copies the path from the notebook, and the full path | `test_the_page_shows_where_code_runs_and_the_menu_copies_paths` |
| A row dragged into a Python cell types its path in quotes; into HTML, bare | `test_a_row_dragged_into_code_types_its_path` |
| A string offers the folders and files reachable from the notebook; outside strings, Python's names only | `test_a_string_offers_the_files_reachable_from_here` |
| A missing file says where Python looked and where the file is, and can move it there; a name found nowhere says so | `test_a_missing_file_says_where_python_looked_and_where_the_file_is` |
| The bar holds Python's chip (its state, Restart Python, Restart and run all) and Settings, which opens the panel, from any page; the column's foot holds Help (Tour, Keys, Find and the pages about dewcode), whose menu opens upwards, whole | `test_the_bar_holds_pythons_chip_and_settings_and_the_foot_holds_help` |
| On a wide window the cells are centred and stay put as the column and the panel open; the two are the same width, and the panel's buttons sit over the panel | `test_on_a_wide_window_the_cells_are_centred_and_stay_put_as_the_sides_open` |
| A notebook's row menu and the bar's ⋯ say the same words in the same order; Duplicate everywhere; a cell's ⋯ keeps Add a cell below… | `test_a_notebooks_row_and_the_bar_say_the_same_words` |
| Right-click on a cell outside its code opens its ⋯; in code the browser's menu stays | `test_right_click_on_a_cell_opens_its_menu_but_code_keeps_the_browsers` |
| Find lists every action grouped by owner with nothing typed; students' words find an action and say where it lives; Enter does it; Shift+Enter opens its menu with focus on it | `test_find_does_an_action_or_shows_where_it_lives` |
| Download or share… from another notebook's row opens that notebook and its window | `test_download_or_share_from_another_notebooks_row_opens_it_there` |
| A notebook whose code uses files is offered first as a .zip of it and them, unzipping to one folder where its paths work; the files are listed with where the code uses them, a missing one said; the file is named Name - Folder - Notebook, and the name is kept | `test_a_notebook_that_uses_files_is_offered_as_a_zip_named_for_the_pile` |
| A notebook with its files packed inside opens here with the files back at the paths its code uses | `test_a_packed_notebook_puts_its_files_back_when_it_is_opened_here` |
| A notebook that uses no files is offered alone first, without the forms that carry files; a file name written by the student is used; the last form chosen is chosen first next time | `test_a_notebook_alone_is_first_when_it_uses_no_files_and_the_last_choice_is_kept` |
| Alone, when there were no files to send, isn't a choice to remember | `test_a_notebook_sent_alone_for_want_of_files_does_not_leave_out_the_next_ones` |
| On a laptop the window's buttons are in sight, and stay where they are whichever form is chosen | `test_on_a_laptop_the_download_button_is_in_sight_and_stays_put` |
| The whole folder goes as one .zip, pictures byte for byte | `test_the_whole_folder_goes_as_one_zip` |
| A .zip becomes a plain folder, what the computer made for itself left out; added again, it asks, and Keep both is Week 3 2 | `test_a_zip_becomes_a_plain_folder_and_adding_it_again_asks` |
| A .zip of loose files becomes a folder named for the .zip | `test_a_zip_of_loose_files_is_named_for_the_zip` |
| Add a folder… copies a folder from the computer in, with what it holds | `test_a_folder_from_the_computer_is_copied_in_with_what_it_holds` |
| Download all keeps My work as one .zip, empty folders included, and that .zip brings it all back | `test_download_all_keeps_my_work_and_brings_it_back` |
| Download all's line turns rust a week after a change it doesn't hold, and never interrupts | `test_download_all_turns_rust_after_a_week_of_changes_and_never_interrupts` |
| Ctrl K opens Find; a file shows its folder and Enter shows it in the column; a notebook opens; a line of a cell opens its notebook with the line chosen; Escape clears, then closes | `test_find_reaches_files_notebooks_and_lines_with_where_they_are` |
| A slash in Find looks inside a folder, from the notebook's folder for `../`, a folder anywhere by its name, capitals aside; choosing a folder goes into it | `test_a_slash_looks_inside_a_folder_from_the_notebook_on_show` |
| Find goes to a heading, opens a setting with its control focused, a Reference topic opened in the panel, a Tour section in the Tour, and answers how to save | `test_headings_settings_reference_and_answers` |
| Find lists the examples, and finds one by its name; choosing it opens a copy | `test_an_example_is_found_by_its_name_and_opens_as_a_notebook` |
| What was deleted is found, with where it was, and Enter puts it back | `test_what_was_deleted_is_found_and_put_back` |
| The mark opens and folds the ways around dewcode without leaving the notebook; first visit open, then remembered; going to a notebook or an example folds it | `test_the_mark_opens_and_folds_the_way_around_without_leaving_the_notebook` |
| On a first visit there is a cell to try: Run pressed before Python is ready waits for it, none of its names reach the notebook, and what was typed goes along to a notebook of the student's own; after that the band is the list alone | `test_the_cell_on_a_first_visit_runs_and_carries_on_in_a_notebook` |
| The Tour is under the band until there is something in My work, and the arrow goes down to it | `test_the_tour_is_under_the_band_until_there_is_something_in_my_work` |
| A link to an example shows the example on a first visit, with the band folded | `test_a_link_to_one_notebook_shows_the_notebook_on_a_first_visit` |
| Tooltips show after a pause or at once from the keyboard, with their key; no browser tooltips remain | `test_tooltips_show_after_a_pause_or_at_once_from_the_keyboard` |
| On a wide window Run all starts where the title starts, and follows it as the column folds | `test_run_all_starts_where_the_title_starts_and_follows_it` |
| Where the title starts further left, the bar's buttons keep clear of the corner | `test_where_the_title_starts_further_left_the_buttons_keep_clear_of_the_corner` |
| On a narrow window the bar keeps to one line, its icons named by their tooltips | `test_on_a_narrow_window_the_bar_keeps_to_one_line_and_its_icons_say_what_they_are` |
| A cell's corner covers the code only where the code reaches it | `test_a_cells_corner_covers_the_code_only_where_the_code_reaches_it` |

### Work Kept in a Folder on the Computer

| Criterion | Checked by |
|---|---|
| Choosing a folder copies My work into it, and each change after that follows; closing the browser's window changes nothing | `test_the_guide_the_copy_and_every_change_after_it` |
| A folder with work in it comes into My work, nothing on either side is replaced, and what isn't shown is counted and never touched | `test_a_folder_with_work_in_it_comes_in_and_nothing_is_replaced` |
| Renaming a folder takes along the files dewcode doesn't show, and a change made there a moment before | `test_a_renamed_folder_takes_along_what_is_not_shown` |
| A folder arriving as another takes its name leaves one of each | `test_a_folder_arriving_as_another_takes_its_name_leaves_one_of_each` |
| A folder with a file in it open in another program keeps its old name on the computer, whole, until the file is closed; a file open there is written, moved or deleted then; the page says so once, and everything else goes on | `test_a_folder_with_a_file_open_elsewhere_is_renamed_once_it_is_closed`, `test_a_file_open_elsewhere_is_written_and_deleted_once_it_is_closed` |
| A folder is renamed or moved whole though a file in it goes meanwhile, as the passing files of Word do | `test_a_folder_moves_whole_though_a_file_in_it_goes_meanwhile` |
| A file another program saves in the moment dewcode is renaming it, or the folder it is in, is read, not lost or written over | `test_a_file_saved_elsewhere_as_dewcode_renames_it_is_read` |
| A file another program saves in the moment dewcode is writing it, or a new one of its name, is kept beside dewcode's as "(other copy)" | `test_a_file_saved_elsewhere_as_dewcode_writes_it_is_kept_too` |
| A file that arrives, or changes, as its folder is deleted or it is moved here is still in My work, where it was put | `test_a_file_that_arrives_as_its_folder_goes_is_still_in_my_work` |
| Code reads and writes the files in the folder | `test_code_reads_and_writes_the_folder` |
| A change, a move, a new file or a deletion in the folder shows in My work, and Put back writes the file again | `test_a_change_in_the_folder_shows_here` |
| A notebook seen half copied is that notebook once it arrives; one broken by another program is written again, and the broken one kept | `test_a_notebook_seen_half_copied_is_the_notebook_once_it_arrives` |
| With the folder out of reach the work goes on; changed on both sides, both are kept | `test_out_of_reach_the_work_goes_on_and_both_changes_are_kept` |
| Choosing another folder, or stopping, leaves the files where they are | `test_changing_and_stopping_leave_the_files_alone` |
| Two tabs share the folder | `test_two_tabs_share_the_folder` |
| A first save offers a folder once; a browser that can't give a page one offers nothing | `test_a_first_save_offers_a_folder_once`, `test_a_browser_without_folders_offers_none` |

### File View

| Criterion | Checked by |
|---|---|
| To the file and back without an edit changes nothing, for every kind of cell | `test_there_and_back_changes_nothing` |
| Edits come back as the same cells, new ones where `# %%` was typed, and are kept without switching back | `test_edits_in_the_file_come_back_as_cells_and_are_kept` |
| An edited cell keeps its output, marked as changed; the others are untouched | `test_an_edited_cell_keeps_its_output_and_the_others_are_untouched` |
| Cut and pasted, a cell moves with its output; undone, it comes back | `test_a_cell_cut_and_pasted_in_the_file_moves_and_undo_puts_it_back` |
| A download from File view has what the file says | `test_download_from_the_file_has_what_it_says` |
| Run the file starts fresh, counts lines from the file's top, shows no last value, and an error goes to its line | `test_run_the_file_runs_it_whole_from_a_fresh_start` |
| A file that shows nothing says why; input() and Stop work | `test_a_file_that_prints_nothing_says_why_and_input_and_stop_work` |
| A heading goes to its line, and Find switches back to the same place | `test_the_heading_and_the_cursor_carry_across` |
| At laptop widths the bar's buttons stay clear of Find | `test_the_bars_buttons_stay_clear_of_find` |

### Files Open on the Page

| Criterion | Checked by |
|---|---|
| A file opens at an address of its own, saves as it is typed, and keeps the last words typed before a reload | `test_a_file_opens_at_an_address_of_its_own_and_saves_as_it_is_written` |
| The notebook left for a file keeps its names and outputs, and reads what was typed at once | `test_the_notebook_left_for_a_file_keeps_its_python_and_sees_the_edit_at_once` |
| Code still running can be stopped from the file's page | `test_running_code_can_be_stopped_from_a_files_page` |
| A `.csv` shows as a table, commas and new lines inside quotes included, and as text to change | `test_a_csv_shows_as_a_table_and_as_its_text` |
| A long table says how many rows it has | `test_a_long_table_says_how_many_rows_it_has` |
| The code offered for a table, a picture or JSON runs in the notebook as it is, from another folder too | `test_the_code_a_files_page_offers_reads_it_from_the_notebook` |
| Line endings and the mark at the start are kept, an older encoding is only for reading, and a file that isn't text says what it is | `test_a_file_is_never_damaged_by_being_opened` |
| A very long file shows its beginning and can't be typed in | `test_a_very_long_file_shows_its_beginning_and_says_so` |
| What code writes into the open file shows; typed over at the same moment, both are kept | `test_a_file_code_writes_while_it_is_open_shows_the_new_contents_and_typing_is_kept` |
| A change in the folder on the computer shows in the open file, and the notebook behind it is as it is now | `test_a_change_in_the_folder_on_the_computer_shows_in_the_open_file` |
| Two tabs with one file keep what each wrote | `test_two_tabs_with_one_file_keep_what_each_wrote` |
| New file… asks for a name with an ending and opens it ready to write | `test_new_file_asks_for_a_name_with_its_ending_and_opens_ready_to_write` |
| The title renames a file, asks before breaking a path, and a new ending changes how it shows | `test_a_files_title_renames_it_and_its_ending_says_what_it_is` |
| Enter on its row, Find, and a link in a `.md` file open a file; its headings are in the column | `test_the_keyboard_the_column_and_find_open_a_file` |
| Deleting the open file goes back to its notebook; deleting the notebook leaves the file open | `test_deleting_the_open_file_goes_back_to_its_notebook` |
| The Reference puts an example in a file of its language only | `test_the_reference_puts_an_example_in_the_file` |
| An `.html` file shows the page it makes, closed off, with its stylesheet and pictures; links go between pages and back | `test_an_html_file_shows_the_page_it_makes_and_links_go_between_pages` |
| A page says which file it could not find, where it looked and where that file is | `test_a_page_says_which_file_it_could_not_find` |
| A Web cell becomes a folder of real files that works as the cell did | `test_a_web_cell_becomes_a_folder_of_real_files` |
| A `.py` file opens as a notebook of its own beside it, and stays as it is; no other file is offered it | `test_a_py_file_opens_as_a_notebook_beside_it_and_stays_as_it_is` |

### Offline and Installing

| Criterion | Checked by |
|---|---|
| Without the isolation headers, a first visit reloads once into isolation and keeps dewcode; with the server switched off, the Reference, the Tour and About still open | `test_a_first_visit_isolates_the_page_and_keeps_dewcode_for_offline` |
| A release lands at the next load, though the server lets the browser keep files ten minutes | `test_a_new_release_is_served_at_once_though_the_browser_may_keep_files` |
| Once a notebook has opened, Python runs with the server switched off | `test_python_runs_offline_once_a_notebook_has_opened` |
| The site gathered to publish has every file the service worker is told to keep | `test_the_site_gathered_to_publish_has_every_file_it_lists` |
| The manifest's icons exist at their stated sizes, one for masks | `test_the_manifest_names_icons_that_exist` |
| Install is at the column's foot always, and in the bar while the browser offers it; without an offer it shows this browser's steps; an offer prompts once | `test_install_is_in_the_column_and_in_the_bar_while_the_browser_offers_it` |
| Once the browser says dewcode is installed, nothing offers to install it, in the app or in a tab | `test_once_installed_dewcode_stops_offering_to_install` |
| The browser's list of installed apps can say dewcode is installed and, later, removed; an announced install holds where the list says nothing | `test_the_browsers_list_of_apps_says_whether_dewcode_is_installed` |
| In the installed app the work is "on this computer", and the Tour never says "browser" | `test_in_the_installed_app_the_work_is_on_this_computer` |
| A first save offers Install once, and Not now puts it away for good | `test_a_first_save_offers_install_once` |
| Only `app/config.js` names addresses outside dewcode | `test_every_address_outside_dewcode_is_named_in_config_only` |
| Theme and accent apply before the page draws | `test_theme_and_accent_apply_before_the_page_draws` |
| Light means light even on a computer set to dark | `test_light_theme_is_light_even_on_a_dark_computer` |
| Every accent passes WCAG AA as text and under text, in both themes | `test_accent_colours_pass_contrast_in_both_themes` |
| Settings change the theme and accent from the sidebar, and reset | `test_settings_change_the_theme_and_accent_from_the_sidebar` |

## Python in dewcode

Python is [Pyodide](https://pyodide.org) 0.29.5 (Python 3.13), running in a
Web Worker so that the page stays responsive and **Stop** can interrupt a
running cell.

### What a Cell Starts With

Nothing beyond Python itself is imported for the student. `numpy`, `pandas`,
`matplotlib`, `sqlite3` and `Pillow` are loaded before the first cell runs, so
importing them is instant; a cell still writes `import numpy as np`. Any other
library Pyodide provides (scipy, sympy, scikit-learn and others) loads the first
time a cell imports it, with "Loading scipy…" in the status line. `micropip`
installs pure-Python packages from PyPI.

### Showing Results

dewcode follows Jupyter:

- The value of a cell's last line is shown, unless it ends in `;` or is `None`.
- A value is shown through its richest representation: `_repr_html_` (a pandas
  DataFrame as a table), `_repr_svg_`, `_repr_png_`, `_repr_markdown_`,
  `_repr_latex_` (maths, drawn by KaTeX), then `repr()`.
- `display(value)` shows a value mid-cell, the same way. It is available
  without an import, as in Jupyter, and `from IPython.display import display,
  HTML, Markdown, Math, Latex` works, through a small `IPython.display` module that dewcode
  provides.
- `print()` output appears as it happens, not when the cell ends.

### matplotlib

- A figure drawn in a cell appears when the cell ends, without `plt.show()`.
- `plt.show()` shows the figures drawn so far, so two calls in one cell give two
  pictures.
- A `FuncAnimation` left as the last line plays as a moving picture.
- Figures are pictures (PNG). Zooming or panning with the mouse, and a figure
  that redraws itself during a loop, do not work; the Tour shows how to
  draw several frames or use a slider instead.

### input()

`input("Your name? ")` shows a box below the cell and waits for the answer, then
the cell carries on. This depends on the page being cross-origin isolated (see
[Working Offline](#working-offline)); where it is not, `input()` says so in
plain words.

### Widgets: interact()

dewcode implements the part of Jupyter's `ipywidgets` that a page without a
Jupyter server can offer: `interact` and `interact_manual`, used as a function
or a decorator, `interactive`, and `fixed`.

```python
from ipywidgets import interact

@interact(size=(1, 10), colour=["red", "blue"], label="Hello", grid=True)
def draw(size, colour, label, grid):
    ...
```

| Argument | Control |
|---|---|
| `(low, high)` or `(low, high, step)`, whole numbers | Slider of whole numbers, starting in the middle |
| The same with any decimal | Slider of decimals; the step is 0.1, or finer for a range under 1 |
| A lone number | Slider around it, as Jupyter makes one |
| A list or tuple of choices, a dict, or `(label, value)` pairs | Dropdown |
| A string | Text box |
| `True` or `False` | Tick box |
| `fixed(value)` | No control: the value is passed as it is |
| `IntSlider`, `FloatSlider`, `Dropdown`, `Text`, `Checkbox` | That control, with the settings given |

A default in the function's own arguments sets where its control starts, and
an argument with a default and no control given gets a control made from the
default, both as in Jupyter. Changing a control runs the function again with
the new values, and its output replaces the previous output; a slider dragged
quickly is gathered into one more run at the end rather than one run per step.
An error in the function shows under the controls and leaves the cell alone.

`interact_manual`, or `interact.options(manual=True)`, adds a button that runs
the function only when pressed. Its words are `Run` unless `manual_name` says
otherwise; a screen reader hears "Run" and the function's name, apart from the
cell's own Run button.

How it works: the controls are drawn by the page from a description that
`python/dewcode_widgets.py` sends. When one changes, the page sends the new
values to Python's worker as a small job of its own, queued behind any cell
that is running, and Stop interrupts it as it interrupts a cell. After Restart,
or when the notebook is opened again, Python no longer has the function: the
controls keep their last values and result, are greyed out, and say to run the
cell. A copy for Jupyter keeps a line naming the function and its values, then
its last result, since Jupyter cannot draw the controls from a file.

Not offered: widgets made and laid out by hand (`widgets.Button`, `VBox`,
`.observe()`, `display(IntSlider())`) and image pickers. These need Jupyter's
widget machinery, which keeps a copy of every widget on both sides; importing
one raises an error that names what dewcode has instead. A button with
`on_click` would be possible in the same way as `interact_manual`'s, and is
left for when a teacher asks.

### What Is Not Available

Each of these is in the Tour, with what to do instead:

- `turtle` and `tkinter`: there is no window system in the browser.
- Reading a web address works only where that site allows pages from other
  sites to read it (CORS). `pyodide.http.pyfetch()` is the reliable way;
  `requests` and `urllib` work after `import pyodide_http;
  pyodide_http.patch_all()`.
- Threads and subprocesses.
- Packages with compiled code that Pyodide does not provide.

### Errors

A traceback shows the student's own lines only, never dewcode's. Common errors
get one plain-English sentence beneath them (a `NameError` for a name defined in
a cell not yet run; an `IndentationError`; a SQL `no such table`). These hints
are carried across from dewlab's tools, where they are tested. A
`FileNotFoundError` gets the account of where Python looked, from the page
(see Paths, Taught by the Interface).

### A Module That Has Changed

Python reads a module's file once, at its first import, and keeps that copy
until it restarts. So a student who changes `tools.py` and runs `import tools`
again gets the old answers, with nothing said. dewcode says it, in a line
between Run and the output: which file has changed, that this cell used the old
version, and why (*Python reads a file once, the first time it is imported, and
keeps that copy until it restarts*).

- **What counts as changed** is the contents: what Python read against what an
  import would read now (`python/dewcode_modules.py`). So a change is caught in
  one place wherever it came from: the column, the folder on the computer,
  code, an editor. A file changed back, or a folder renamed with its files the
  same, hasn't changed. An imported file is read again only when its time or
  size is new, so a run stays quick.
- **Which cells are told:** those that import the module or name something that
  came from it, themselves or through the notebook's own functions, or another
  module that imports it. A change alone says nothing until a cell uses it.
- **Where it shows, and when it goes:** once for each module, under the cell
  that used it last, so it is where the student is working and never repeated
  down the page. It goes at a restart, when the file is as it was, when code
  reads it again, and when its cell is cleared. It isn't kept with the notebook.
- **The button** is **Restart and run to here**. Restart alone is always right
  but forgets every name, so the student's next Run would be a `NameError`;
  running from the top down to this cell brings the names back, made by the new
  version. `importlib.reload()` was turned down: a function taken with `from
  tools import f`, and every object already made, would keep the old code while
  the page said all was well. In File view the button is Run the file, which
  starts afresh anyway.
- **A file deleted, moved or renamed** is said differently, with where it is
  now and no button: a restart would take away the only copy that works.

A student who writes `importlib.reload()` gets what Python gives: the notice
goes, and a name taken earlier with `from` is still the old one.

## Files

Notebooks and files share one tree, My work, which Python sees as `/work`.
When a notebook opens, its Python starts with a copy of the whole tree in
memory, notebooks included as `.ipynb` files, and runs code in the notebook's
own folder, which is also first on `sys.path`. So `open("data.csv")` finds the
file beside the notebook, `import helper` finds `helper.py` there, and
`os.getcwd()` says `/work/Week 3`. A path in code means what it would mean in
Jupyter, or on a computer with the same folders. The Tour and a shared
notebook run at `/work` itself.

- **What code changes is kept.** After each cell (and each change of an
  `interact()` control), Python lists what changed by size and time, and the
  page writes it to the store. A folder made by code is a folder in the tree;
  a `.ipynb` written by code is a notebook; something code deletes goes to
  Recently deleted, as a delete in the column does.
- **What the student changes reaches Python at once.** Adding, renaming,
  moving or deleting in the column is sent to the open notebook's Python as
  steps, taken after the cell it is running, if any; the store changes at the
  same moment. What a cell running meanwhile reports is read through those
  steps, so a file it wrote into a folder just renamed lands in the renamed
  folder.
- **The open notebook's own `.ipynb` is read-only to code**, and is brought up
  to date before each cell, so code that reads it sees the notebook as it is
  on the page. Writing to it gives a `PermissionError`; deleting it, it comes
  back.
- **Restart Python** starts Python again from what the store holds, so nothing a
  cell finished is lost.
- **Another tab** hears of each change and redraws its column; its Python
  keeps its own copy. A notebook or a file open in two tabs shows in each what
  was typed in the other ([Saving](#saving)).

### Opening a File

A file in My work opens in the page, at an address of its own (`#/f/<id>`), so
Back leaves it and a reload stays on it. It has a notebook's shape: its folder's
path, its name as the title, "Saved in…" under it. `app/textfile.js` decides
what a file is and `app/filepage.js` shows it.

| File | Opens as |
|---|---|
| `.html` | Its text, and under it the page it makes ([below](#the-page-an-html-file-makes)) |
| `.py`, `.txt`, `.json`, `.css`, `.js`, `.sql` and any other that turns out to be text | Its text, in the cells' own editor, coloured by its language, saved as it is typed |
| `.csv`, `.tsv` | **Table**, or **Text** to change it |
| `.md` | **Read**, or **Text**; its pictures and links find files by their paths, and a link to a file in My work opens it |
| Pictures | The picture, with its size in pixels; an `.svg` also as its **Text** |
| Sound and film | A player |
| Anything else (`.db`, `.zip`, bytes that aren't text) | What it is, its size, and Download |

- **The notebook left for a file waits.** Its page is hidden, not closed, and its
  Python goes on: names, outputs, a cell still running, the frames of Web cells
  and the place on the page are as they were on coming back, by the bar's ‹ Lab,
  its row, or Back. Losing every name for a look at `tools.py` would teach
  students not to look. Only one notebook waits; it ends when another notebook,
  or the Reference's page, opens. From one file to the next, it goes on waiting.
- **Python sees an edit at the next cell.** Each save is sent to the waiting
  notebook's Python as a step, as an upload is, and going back to the notebook
  saves first, so a cell run straight away reads what was typed. A module that
  was imported already is still the old one until it is imported afresh.
- **The code that reads it** stands above a data file, a picture or a module:
  `pd.read_csv("../Week 2/marks.csv")`, `import tools`. It is what a student
  wants next, and its path is right from the notebook the file was opened from,
  with the separator and the encoding the file has. Copy takes it.
- **Opening a file never changes it.** Nothing is written until something is
  typed. What is written keeps the file's own line endings, line by line, and
  the mark some Windows programs put at its start. dewcode writes UTF-8 only: a
  file in Windows-1252 or UTF-16 is read and shown, but can't be typed in, and
  says why, since saving it as something else could damage it for the program it
  came from.
- **Changed from elsewhere while it is open** (by code, in the folder on the
  computer, in another tab), the page shows the new contents where the student
  is, says so under the title, and undo brings back the old. If something typed
  was not yet saved, both are kept: the file has what was typed, and the other
  version is beside it as `marks (other copy).csv`, with a notice that names
  both. The folder on the computer names its second copies the same way.
- **A table** is read as Python's `csv` reads it: commas, new lines and doubled
  quotation marks inside quotes belong to their cell, and semicolons or tabs are
  recognised. It says how many rows and columns there are, and draws the first
  300 rows and 100 columns. Columns of numbers stand to the right. A quotation
  mark never closed, the usual reason a table comes out wrong, is named with its
  line. Editing in the table is not offered: the text is one press away.
- **Long files.** Past 2 MB, or with a line of 100,000 characters, the page shows
  the beginning, to read, and says so: an editor that takes a second for each
  key helps nobody. A table is counted up to about 40 million characters.
- **Renaming** is done in the title, all at once on Enter or on leaving it, not
  letter by letter as a notebook's is: a file's name is what code finds it by,
  and a rename that would break a path asks first. A new ending changes what the
  file opens as.
- **Not offered here**: Run all, since a file on its own has no cells (Open as a
  notebook, in a `.py` file's menu, gives it some), and Python's name
  completion, which needs the notebook's names. Paths complete, from the folder
  code will run in: the notebook's for a module, the page's own for a web page.
  The Reference's Insert puts an example in the file when it is in the file's
  language, and is Copy otherwise.

#### The Page an .html File Makes

Under the text of an `.html` file is the page it makes, drawn again at each save,
with the stylesheets, scripts, pictures and data it names in it, found from its
own folder. It is drawn as a Web cell's page is, by the same code
([Files a Page Uses](#files-a-page-uses)): closed off in a sandboxed frame, what
it prints and its errors under it, and a file it names that isn't there named
with its line and where it is. The text scrolls in a box of its own, so both are
in sight on a laptop. It is drawn again when a file it uses changes too.

- **A link to another page in My work shows that page** in the same place, with
  the way back and **Change about.html**, which opens that file. The frame never
  goes anywhere itself: it says which link was pressed, and dewcode draws that
  file in a new frame, closed off like the first. A link to a folder shows its
  `index.html`, as a website does. A web address is said under the page, to open
  in a tab; the site dewcode is on is never asked for a page.
- **Make a project of it**, in a Web cell's menu, makes a folder named after the
  page beside the notebook, with `index.html`, `style.css` and `script.js` in it,
  and opens `index.html`. The files the page uses stay where they are, and its
  paths are written to reach them (`cat.png` becomes `../cat.png`): one picture,
  not two that drift apart. Copies were the other choice, better for moving the
  folder somewhere else, but Download the page as separate files already gathers
  everything for that. The cell stays as it was.
- **Not yet**: the page beside a stylesheet or a script while it is being
  changed, the page in a tab of its own from its file, and taking away one site
  alone. The whole folder, in the notebook's Download or share, and Download all
  both hold it, as files.

### A Folder on the Computer

In Chrome and Edge on a laptop or desktop, a student can keep My work in a
folder of their own, and from then on the two are the same: a change in dewcode
is in the folder within a second or so, and a change to a file there shows in
dewcode. Firefox, Safari and phones give a page no such folder, so there
nothing about it is offered.

**What the student sees.** After the first notebook saves, a small notice
offers it, once; **Keep in a folder…** at the column's foot always does, and so
does an empty My work, for someone arriving at a second computer. All three
open one window that goes from the explanation to the end:

1. *The guide.* Where to put the folder (OneDrive, or another place that saves
   your files so you can open them on any of your computers; Documents, for
   someone with one computer), three steps, and that a Word document or a PDF
   in the folder stays there but isn't shown. It stays open behind the
   browser's window.
2. *The browser's window*, opening at Documents, then its question about
   changing files.
3. *A question, only if the folder isn't empty.* With notebooks in it: use it,
   and they come into My work beside what is here. With only other things in
   it: choose again, or use it anyway.
4. *Copying*, with how far it has got.
5. *Done*: how many went, and what to know for next time.

Closing the browser's window goes back to the guide and says nothing has
changed. After that My work keeps its name, with *In your dewcode folder* under
it, so that messages and the Tour read the same for everyone, and *Saved in your
dewcode folder* stands under a notebook's title once it is there. A page is
told a folder's name and never where it is, so dewcode can't say *in OneDrive*.
**Your folder…** at the foot says how things stand, chooses another, or stops
using it, which deletes nothing on either side.

**Coming back.** Installed, dewcode opens straight into the folder. In a tab the
browser wants a press first: **Reconnect your dewcode folder**, at the top of the
column. Until then the work goes on, saved in the browser, and catches up.

**How the two are kept the same** (`app/disk.js`; `app/folder.js` says when). The
store stays the copy the page works from. A third store, `disk`, holds for each
item what the folder had when the two last agreed: its path, size, time and
SHA-256. Comparing each side with that says which has changed, and only that is
carried across.

- *Out:* after every write to the store. A file is looked at before it is
  written over, moved or deleted; if the folder's has changed since, it is
  read first. A failed write is tried again three times, then every few
  seconds, and the page says the work is saved in the browser meanwhile.
- *Open in another program:* Word and Excel on Windows let nothing else write,
  move or delete a file they have open. That one thing waits and the rest goes;
  a line under My work names it and says it will be done once the file is
  closed, without a notice at each try. A folder is renamed whole or not at
  all: until then the computer has the old name and My work the new one.
- *In:* when dewcode opens, when the student comes back to the page, and as it
  happens where the browser can watch a folder (`FileSystemObserver`, version
  133 on). A file gone from one place and the same bytes new in another is the
  same notebook, moved or renamed. A notebook on show changes where it is, with
  Python still running ([Saving](#saving)); one that is running, or being typed
  in, waits.
- *Both changed:* both are kept, the folder's as *Lab (other copy)*, and a
  notice says which is which. When a folder is first chosen and a name is in
  both, the folder's keeps the name, since other computers know it by that.
- *Deleting* here deletes the file; the copy in Recently deleted stays 30 days.
  Something deleted in the folder goes to Recently deleted here, unless it has
  been changed here since. A file code writes over is replaced, as Python does
  anywhere: no copy is kept.
- *Left out:* files of a kind dewcode has no use for, and any over 50 MB. They
  are not read, changed or deleted; *2 files not shown*, under the tree, names
  them. Renaming a folder takes them along. Deleting one leaves them, and so
  the folder, on the computer.
- *Names* Windows refuses (*What is 2?*) are kept in My work and written as near
  as can be (*What is 2-.ipynb*).
- *Two tabs* take turns (a Web Lock) and tell each other.

The tests hand dewcode a folder in the browser's private file system, which
answers the same calls. They can't press the buttons in the browser's own
window, or stand in for a syncing program.

## Saving, Keeping and Sharing

### Saving

Every change saves itself within a second, in this browser, in IndexedDB (not
localStorage, whose five-megabyte limit a notebook with pictures can reach).
The tree is two stores: `items`, one small record per folder, notebook or file
(its name, its folder, its dates, and when it went to Recently deleted), and
`contents`, a notebook's cells or a file's bytes. The column reads only items.
A change to the tree is written in one transaction, all or nothing. Leaving
the page (a reload, a closed tab) writes what is unsaved, or still on its way,
at once, without waiting its turn behind other work, since the page may be gone
before a queue drains; and every write is committed as soon as it is queued,
since a browser throws away a write it hadn't been told to commit when the
page goes first.

A notebook and a file are saved by the same code (`app/saver.js`), so they keep
the same promises.

- **When a save fails** (the disk is full, say), "Not saved" is under the title,
  a notice says why, and dewcode tries again every five seconds until it works,
  on another page too. Until then, opening the notebook or the file again shows
  what was typed, every download carries it, and the browser asks before the
  window closes. The notice goes once the work is saved.
- **When something else has written it** (another tab, code, the folder on the
  computer), the page shows the change where the student is and says so under
  the title, for a minute or until something is typed. In a notebook only the cells that changed are drawn again, and
  Python keeps its names. Each writing of a notebook or a file has a name of its
  own, kept with it, and a page knows the name of the one it is showing.
- **When both have changed,** both are kept: what was typed here under the name,
  and the other version beside it as *Lab (other copy)*, with a notice that
  names both. A cell that is running counts as something typed, as its output is
  still to be saved.

### Download or Share

One window, from the download arrow on the notebook's row in the column, or
Download or share… in the notebook's ⋯ (the bar's or its row's). It is how a
notebook leaves dewcode, and so how a student keeps a term's work on a lab
computer that wipes the browser at logout. A folder is already the bundle a
teacher wants; the window asks only what form it travels in, since that
depends on where the teacher opens the work and what the course site accepts.
It offers only the forms that apply. A notebook whose code uses no files has no
.zip of them and nothing to pack, so those two aren't there, and a line says
why, for a student who was asked for a .zip.

| Form | What it gives |
|---|---|
| **The notebook and the files it uses (.zip)** | The notebook as an .ipynb and each file its code uses, laid out from the folder that holds them all, so it unzips to one folder in which every relative path still works. Runs in dewcode, Jupyter or Colab once unzipped. |
| **The notebook with its files packed inside (.ipynb)** | One file, for a course site that takes only .ipynb. The files go in the one place the format has for them, a text cell's attachments, in a first text cell that says what it holds. Opened in dewcode, that cell is taken away and the files go back beside the notebook at the paths its code uses, folders made as needed and a name already there asked about as usual. Jupyter keeps them when it saves but never puts them in the folder, so there the code needs them saved beside it; the window says so. Pictures keep their kind; anything else is packed as bytes. Offered up to 10 MB of files, since packing adds a third. |
| **The notebook alone (.ipynb)** | A Jupyter notebook. Opens in Jupyter, JupyterLab, Colab and VS Code. SQL, JavaScript and Web cells travel as Markdown cells holding a fenced code block, with the kind recorded in the cell's metadata under `dewcode` (and a Web cell's CSS and JavaScript beside it), so other tools show them as text and dewcode restores them. Python's outputs are kept. When the code uses files, the choice says which it leaves out. |
| **The whole folder (.zip)** | The notebook's folder as it stands, each notebook an .ipynb beside its files, empty folders kept: everything, unused files too. A notebook at the top offers the whole of My work. |
| **A page to read (.html)**, or print, or save as PDF | One web page of the notebook as it stands: text written out, code in colour, outputs, plots and errors, and each Web cell's page in a frame, with its pictures. It holds no script and runs nothing, so it opens in any browser, offline, by email or on a course page, and can do no harm where it is opened. Hidden code or output stays hidden. An **Open in dewcode** link at the top carries the notebook as a share link, for a reader who wants to run it. It looks as the notebook does in dewcode, each cell's kind at its top right in its own colour. A runnable page was considered and left: it would be a second, smaller dewcode inside every file, always behind the real one. Print goes to the browser's print dialog, with a print stylesheet: code and outputs, no buttons or sidebar, and no cell split across pages where it can be avoided. |
| **The code alone (.py)** | One Python file in the "percent" format (`# %%` between cells, `# %% [markdown]` for text). SQL, JavaScript and Web cells are comments under `# %% [sql]`, `# %% [javascript]` and `# %% [web]`, a Web cell's CSS and JavaScript under `# %% [css]` and `# %% [js]` after it, so the file still runs as Python. A first-line header, `# dewcode export`, is discarded when the file comes back. Not one of the five hand-in forms, but kept for a student who wants the program. |
| **Copy a link** | The notebook packed into the address: compressed (deflate), then base64url, after `#/share/`. Opening the link shows the notebook read-only, with **Make my own copy**. Nothing is stored anywhere; the part after `#` is never sent to a server. Pictures and outputs are left out to keep links short, and a link over 8,000 characters warns that some apps will cut it. A link carries the notebook, not its files, and says so when the code uses any. |

**The files it uses** are found by reading the code, as the warnings about
moves do (`work.pathsIn`): a string that names a file from the notebook's
folder, and a file an import names (`import helpers` reads `helpers.py`). A
Web cell's page adds what it [uses](#files-a-page-uses) and links to.
Each is listed with how and where, *read in cell 2*, *imported in cell 1*,
*written in cell 4*, *used in cell 5*, with a box to leave it out. The list keeps its place,
greyed, when a form that takes no files is chosen, so the window never changes
height under the pointer. A string that looks like a file but names nothing
there is listed too, struck through, *named in cell 3, but not in Week 3, so it
can't go in*: a student finds out before the teacher does. A path built at run time (`f"week{n}.csv"`) is not found; the whole
folder is the form for that.

**Which form is chosen first.** The .zip when the code uses files, because it
runs everywhere; the notebook alone when it uses none. The student's last
choice is remembered and chosen first next time where it fits, so a course
whose site takes only .ipynb sets packing once. Alone, for a notebook that uses
no files, isn't a choice against sending them, so it isn't remembered.

**The file is named for the teacher's pile**: the student's name, the
notebook's folder and the notebook, *Sam Okafor - Week 3 - Lab.zip*, not
thirty copies of *untitled.ipynb*. The name is asked in the window and kept
in Settings (*Your name, for files you hand in*); the file name can be
changed for one download. Characters no computer allows in a file name
become hyphens. Under it, *Last downloaded*, kept per notebook in this
browser.

**Zips** are written and read by `app/zip.js`, with no library: each file
deflated by the browser's own `CompressionStream` where that makes it smaller,
and stored as it is where it does not or where the browser has none. Reading
takes stored and deflated entries, which is what every computer's own *Compress*
or *Send to zip* writes; a locked .zip, or one packed another way, is refused
with a sentence that says which.

### Bringing Work In

A teacher hands out a folder: a notebook, a `data` folder, a helper module,
usually as a `.zip` on the course site. It comes into dewcode as a plain folder
of the student's own, the same as one they made, with nothing that remembers
where it came from: no teacher's copy, no link back, no locked files. Starting
over is adding the .zip again.

**Add files…** is the one way in, whatever the files are: in the +, in the band
under the mark, as **Add files here…** in a folder's menu, or files dropped
anywhere on the page. A student doesn't have to know which kind of file needs
which door.

- **One notebook on its own opens**, since that is what it was added for. It
  goes beside the notebook on show, under the name it had here: *Sam Okafor -
  Week 3 - Lab.ipynb* and *Lab (1).ipynb* are both *Lab*, and a file renamed on
  the computer keeps its new name.
- **Several things** are added without leaving the page, and a notice says what
  came and where: *Added 2 notebooks and 1 file to Week 3.*
- **A .zip** becomes a folder at the top of My work, or inside the folder it
  was dropped on or whose menu was used, and opens with its first level
  showing. A .zip holding one folder becomes that folder (*Week 3.zip* holding
  *Week 3/* is one *Week 3*, not *Week 3/Week 3*); a .zip of loose files
  becomes a folder named for the .zip.
- **Add a folder…** in the +, or a folder dropped on the page, copies a
  folder from the computer in, with everything it holds, the same way.
- **Added again**, a folder of that name already there is the usual question:
  Replace it (the old one goes to Recently deleted, whole), Keep both
  (*Week 3 2*), or Cancel.
- **What the computer made for itself is left out**: names starting with a dot
  (`.DS_Store`, `.git`, `.ipynb_checkpoints`), `__MACOSX`, `Thumbs.db` and
  `desktop.ini`. The notice says how many: *Added Week 3 to My work: 1 notebook
  and 2 files. Left out 3 hidden files the computer made for itself.*
- An `.ipynb` is a notebook and anything else a file, kept byte for byte. A
  `.py` stays a file, since a module beside a notebook is what it usually is;
  its own menu opens it as a notebook. An `.ipynb` that can't be read as one (a
  sign-in page saved under its name, say) is kept as a file, and the notice
  says so.

An `.ipynb` from elsewhere keeps its outputs until a cell is run. Anything
dewcode cannot run (a `%%bash` cell, say) arrives as a Python cell with a
notice listing what will not work.

This copies a folder in. To work in a folder on the computer itself, see A
Folder on the Computer.

### Download All

At the column's foot, **Download all** gives one .zip of the whole of My work,
named *Sam Okafor - My work - 2026-12-20.zip*: every folder, every notebook as
an .ipynb beside its files, empty folders kept, the notebook on show as it is
this moment. It is the answer to a lab computer that wipes the browser at
logout, and to a browser cleared by accident. Added in dewcode on any
computer, that .zip brings all of My work back as it was, with no *My work*
folder around it; each folder already there is asked about as above.

Under it, a line says when: *Last downloaded: 9 days ago*. When something has
changed since, and the oldest such change is more than a week old, the line
turns rust and says so, *Last downloaded: 9 days ago, changed since*, or
*Never downloaded, after a week of work*. It never interrupts: no notice, no
dialog, nothing that stops the work. A student who downloads every Friday
never sees it turn.

## Working Offline

### The Installable App

dewcode is a progressive web app: a browser can install it, with its own icon
and window, and after the first visit it opens without the internet.

One service worker, `sw.js`, does two jobs, and must, because a site gets only
one:

1. **Cross-origin isolation.** It adds the `Cross-Origin-Opener-Policy` and
   `Cross-Origin-Embedder-Policy` headers that GitHub Pages cannot set. Without
   them, `input()` and Stop do not work. On a first visit the page reloads once
   so the worker can add them. (This part is adapted from `coi-serviceworker`,
   which dewlab uses on its own.)
2. **Keeping dewcode.** Once a page has loaded, it asks the worker to keep
   dewcode's own files, listed in `offline-files.json` (which `tools/gather_site.py` writes
   as the site is published) with a fingerprint of each, so only a changed file
   is fetched again, and a release is always used whole. Python, about 40 MB, is kept
   once a notebook has been opened, or when dewcode runs as an installed app.
   Since the page is a notebook, that is on a first visit, except to the
   Reference on its own page. A library loaded on
   import is kept the first time it loads.

dewcode's own files are fetched fresh whenever the network answers, so a new
release arrives at once with no "updated" note to read; the kept copy answers
when the network fails, or takes more than four seconds. Fresh means asked of
the server each time (`no-cache`), since GitHub Pages lets a browser keep a
file for ten minutes, and a release inside those ten minutes would otherwise
arrive late, or half old and half new; a file that hasn't changed costs a
short "not modified". Python's files are
served from the kept copy first: their address names the Pyodide version, so
they never change, and a new version's files replace the old ones.

Nothing heavy happens while the worker installs, because a browser holds back
a page's requests until it has: a first visit would wait for the whole
download.

**Installing.** The manifest (`manifest.webmanifest`) gives the app its name,
icons (one drawn for Android's masks) and own window. Where the browser offers
to install (Chrome, Edge), the About page shows **Install dewcode**. It says
where things stand in this browser (kept, Python kept, or not yet) and how to
install in this one.

Installing is offered in more places, because notebooks live in the
browser's storage and an installed dewcode keeps them better: it asks the
browser to keep its storage (which Chrome and Edge grant an installed app
without asking), and Safari, which clears a site's storage after seven days
away, exempts apps on the Dock or Home Screen.

- **Install dewcode** at the foot of the column, below Help, until it is
  installed (see below). Where the browser makes no offer (Safari, or Chrome before it has
  decided), it opens the steps for this browser. In Firefox, which can't
  install, it is not shown.
- **Install** in the bar, beside Variables, only while the browser offers it.
- **Install dewcode** at the foot of the band under the mark, until it is
  installed.
- **Once**, after a student's first notebook saves, a notice low on the left:
  their notebooks live in this browser, and what installing does about it,
  with **Install dewcode** and **Not now**. It is never shown again.

**Knowing it is installed.** None of these is offered once dewcode is
installed on the computer, whether the page is the app or a tab in the same
browser. Three things say so: the page is the app (it runs in a window of its
own); the browser announced the install (`appinstalled`), which is
remembered; or the browser's list of installed apps holds it
(`getInstalledRelatedApps`, in Chrome and Edge, from `related_applications`
in the manifest). Only the list can say the app was later removed, so its
"no" clears only what it had said. In a tab with the app installed, About
says so and to open it from the computer's apps. Where the browser says
nothing (Safari), the offer stays.

Chrome and Edge give the app the page's notebooks; Safari gives an app on the
Dock or Home Screen notebooks of its own, so there the steps say to bring
them over with Download all.

**This browser, this computer.** In a tab, dewcode says the work is kept
*in this browser*: that is where it lives, and the browser is what a student
must not clear or swap. In the installed app nothing on screen says it is a
browser, and a student or teacher who meets the word there may wonder what
they have broken, so the same lines say *on this computer* ("Saved on this
computer", the toasts, Find's answers, About, the Tour). Messages that once
blamed "this browser" for a failed copy or save now say what failed.

### The Zip

`dewcode-offline.zip` holds the whole site with Pyodide and a larger set of
packages included, and `serve.py`, a small server, since browsers do not run
these scripts from a file opened off disk. For a room with no internet at all.

## Appearance and Look

### Settings

In the sidebar's Settings tab, in three groups:

- **Page:** theme (follow the computer, light, dark); accent colour (six, see
  [Look](#look)); font (Literata, Atkinson Hyperlegible, Lexend, OpenDyslexic, this
  computer's, monospace); high contrast; text size (16 to 24 px); line length, of code
  (60, 72, 80, 88 or 100 characters; see [The Measure](#the-measure)).
- **Editor:** code size, as a share of the text size (0.7 to 1.1, shown in
  pixels); spacing (compact, cozy, relaxed); cursor (thin, medium,
  thick); line numbers; highlight the current line.
- **Cells:** borders round code (none, faint, the default, clear, strong,
  highest contrast); colours for the kinds of cell (one for each, the
  default; a colour-blind-safe set; one colour; none); the kind named on every
  cell or only the current one; the word Run on every cell; beside Run, the
  run number, how long it took and the time it ran, each on or off; a Web
  cell's parts as tabs or side by side. And one button to reset everything.

Where a setting is a matter of taste or of eyesight, it offers a range rather
than one or two choices: five strengths of border, not "borders on or off".

dewlab's "cell buttons as icons, words or both" is left out: dewcode's cell
buttons always carry words beside their icons, which settles the question.

Settings are read before the page draws, so a dark-theme reader never sees a
white flash.

### Look

The page is a school copybook without the margin. A cool white page,
blue-black ink, faint blue rules, and code in tinted blocks with a faint
border. Each cell names its kind at its top right in that kind's colour, and the
cell being worked on gets a bar of the same colour down its left. Rust is kept
for dewcode's drop and for "Changed since it ran"; errors have a red of their
own, so a warning and a mistake never look alike. Everything else is quiet: no
shadows, no cards, a hairline under the bar.

| Name | Light | Dark | Used for |
|---|---|---|---|
| Paper | `#fbfcfe` | `#131a29` | The page |
| Paper, sunk | `#f1f4f9` | `#1b2335` | Behind code |
| Ink | `#1b2440` | `#e4e9f5` | Text |
| Pencil | `#5d6579` | `#a4adc2` | Second-rank text |
| Rule | `#d3ddec` | `#2c3750` | Lines and borders |
| Accent | `#2747b5` | `#93a9ff` | The main action, links, the current cell |
| Error | `#d2414b` | `#ee7a82` | Errors and Failed |
| Mark | `#c96d2c` | `#e08a4c` | The dewcode drop: burnt orange rust |
| Mark, as text | `#a5531c` | `#f0a36c` | "Changed since it ran" |

Each kind of cell has a colour, chosen to sit with navy and rust, to differ
from the others at a glance, and to read as text on the page (4.5:1). The kind
is always named too, so colour is never the only sign. The colour-blind-safe
set follows Okabe and Ito's palette, darkened to read as text.

| Kind | Light | Dark | Colour-blind safe, light | dark |
|---|---|---|---|---|
| Python | `#2f55c8` | `#8fa8ff` | `#0072b2` | `#56b4e9` |
| Text | `#6a7184` | `#a4adc2` | `#6a7184` | `#a4adc2` |
| SQL | `#17786a` | `#6fd0bd` | `#00785a` | `#3cc6a0` |
| JavaScript | `#9a6a06` | `#e0b75a` | `#a65400` | `#f0a64a` |
| Web | `#8b3f96` | `#d49ae0` | `#a8467a` | `#e19ac2` |

The type is Literata for the page and Atkinson Hyperlegible Mono for code,
both kept in the site rather than fetched, so every computer shows the same
letters and they work offline. Literata is a serif drawn for reading at
length on screens; the page's line height rises to 1.65 for it. Atkinson
Hyperlegible Next, the earlier default, is a choice in Settings, and so are
Lexend and OpenDyslexic. Their files (380 KB) are among those kept for offline
use, after the page has loaded, so they never delay it. Which font
is easiest to read differs from person to person, so Settings makes no claim
for either. OpenDyslexic's letters are far wider than the others', so the bar,
tabs and buttons use a smaller cut of it, and every button stays on screen
(`test_every_font_loads_and_keeps_the_bar_on_screen`). Settings keep
only what differs from the defaults, so a changed default reaches everyone who
didn't choose otherwise.

The accent can be changed in Settings to one of six, each with its own value
for each theme, chosen so text in the accent and text on it pass WCAG AA:

| Accent | Light | Dark |
|---|---|---|
| Ink blue (default) | `#2747b5` | `#93a9ff` |
| Sea | `#0b6b72` | `#6fd3d8` |
| Moss | `#2f6b2f` | `#8fd18f` |
| Heather | `#7a3e9d` | `#d1a6f0` |
| Rust | `#a24a14` | `#f3a56e` |
| Slate | `#44546f` | `#b6c2d9` |

The drop stays rust whichever accent is chosen: it is dewcode's mark.

**The logo** is a rust drop with a pair of curly braces cut out of it, on a
navy square (`#1b2a4a`) for the app icon and favicon: dewnote's navy and rust,
so the two read as one family. On the page the drop stands beside the word
dewcode, rust in both themes and whatever the accent; in the bar it is
too small to carry the braces, so it is a plain drop there, and the word
stays beside it at every width. The maskable icon
keeps the drop inside the middle 72%, so Android's masks never cut it.

### The Measure

The page is set in characters, not pixels, so it holds its shape whatever the
text size. A cell is wide enough for 80 characters of code, the line most
style guides keep to; paragraphs of writing stop at seven eighths of that,
about 70 characters, the comfortable measure for reading. Headings, tables,
pictures, code and output use the cell's full width. Code is set at 0.85 of the
text size, so larger text gives the same lines, larger. Settings change the
line length (the prose follows) and the share.

Where the window is wide enough, the cells sit centred in the window itself,
not in the space between the column and the panel, so opening or folding
either moves nothing: on a 1920-pixel screen the code has the same margin on
each side, the column and the panel open into it, and the cells stay where
they were. Where the column leaves too little room for that, the cells go only
as far right as the column needs, and where the panel then leaves too little
room on the right, they narrow and long lines wrap; nothing folds away by
itself. On a 1366-pixel laptop at the usual text size, with the column and
the panel both open, a cell holds about 58 characters of code.

## The Tour and Starters

### The Tour

A notebook of how dewcode works, opened from Help at the foot of the column, and by
itself on a first visit. It was called Help; Tour says that it is a walk
through, read and run in order, not a page to turn to when something breaks.
Each section
is short, with cells to run and change:

1. Changing a cell: run, change, and see that the output is still the old one
   until it runs again. The cell in the band just above says hello and has a
   word changed, so the Tour's first starts one step on.
2. Adding and arranging cells: the row of + buttons, the kind at the top right,
   the grip, the cell's ⋯.
3. Finding anything: Find and Ctrl K, an action found by the student's own
   words, Shift+Enter to be shown where it lives; Help at the column's foot.
4. Cells share names; Run's row, its numbers and Changed since it ran; Restart Python in Python's chip, and Run all that becomes Stop.
5. The last line shows itself; `display()`.
6. Text cells, and headings as the outline in the column.
7. Libraries: what is ready, what loads on import, installing with micropip.
8. Plots, and sliders that redraw them: `interact()`. These two cells arrive
   with their outputs, so the first look at the Tour shows what it makes; the
   others are empty, because running them is the lesson.
9. SQL: a table, a query, reading `db` from Python.
10. Files: writing and reading one, importing your own module.
11. `input()`.
12. JavaScript and Web cells: a JavaScript cell to try things, a
    Web cell whose JavaScript box makes its page respond, and downloading
    a page.
13. When something goes wrong: a cell with a misspelt name, to read Python's
    message and dewcode's sentence under it. It is the last code cell, so Run
    all reaches every other cell first; it carries Jupyter's
    `raises-exception` tag, which the check below reads.
14. The panels on the right: Variables, Reference, Settings.
15. Make it yours: what Settings changes.
16. Keeping your work: Download or share, and what clearing the browser does.
17. Install dewcode, and use it offline.
18. Examples to start from.
19. Questions, errors and ideas: Give feedback.
20. What is different here: turtle, the web, threads, plots as pictures, Stop.
21. Keys: the two that run a cell; the rest are under Keys, in Help.

Its section on text cells shows maths, and says how pictures go in.

A check runs every Tour cell in the browser on every change to dewcode and
fails if any cell errors where it should not, or if the cell tagged
`raises-exception` does not.

### Starters

Eight notebooks, in the + and under the mark as Start from an example…, and in
Find by name, from the first hour onwards: the five in Python, then SQL, then
the two that make a web page.

1. **Hello, Python**: printing, names, `input()`, a loop.
2. **A chart from a table**: a made-up class survey in pandas, questions, a bar
   chart, a CSV file.
3. **Explore with a slider**: how many times must a die be rolled before it
   looks fair? A function that draws the rolls, then `interact()` to change
   how many. Moving the slider is the lesson: with few rolls the bars jump,
   with many they settle. Then several dice at once, with a slider and a
   dropdown.
4. **Files and modules**: comes with a module, `rain_tools.py`, and a table,
   `data/rain.csv`. List the folder, read the table, import the module, write
   a file in a new folder, and the paths between them all.
5. **Algebra with sympy**: expand, factor, solve, rearrange a formula,
   differentiate, each answer drawn as maths. It says that the first cell
   downloads sympy, which takes a moment and needs the internet that once.
6. **Ask a table questions with SQL**: SELECT, WHERE, ORDER BY and AVG on a
   table of Irish animated films, then into pandas.
7. **A small web page**: a Web cell whose JavaScript box makes a button
   work, and a JavaScript cell to try JavaScript on its own.
8. **A small game**: a ball that moves, to show the loop alone, then a game
   in about a hundred lines: drops fall, and a bucket catches them. The numbers
   to change are at its top. Nothing moves until Start is pressed. The arrow
   keys go to the game only while it is focused, which a line round it shows;
   clicking elsewhere stops it, and Clear takes the page away. For a reader
   whose computer reduces motion, the drops fall slowly and don't speed up.

Each opens as the student's own copy, ends with something to try, and runs from
top to bottom without an error. The same browser check runs every starter.

An example that comes with files has them packed inside, as Download or Share
packs a notebook's. It opens in a folder named after it, the files put back at
the paths its code uses. Started again, it makes a second folder rather than
asking about names already there: each copy has its own files, so a module
changed in one doesn't change the other. In the repository the packed files are
kept as plain text, not base64, so they can be read and edited where they are.

## The Reference

Short notes on the things a first course looks up most, one set per language:
Python, SQL, JavaScript, and HTML & CSS together. They sit in the sidebar's
Reference tab, beside the cell being written, and on a page of their own at
`#/reference`.

Each language is an index of topics: its sections' names (Showing and asking,
Loops, Lists, Joining tables, Layout and so on) as small plain headings, and
under each the name of every topic in it, one to a line. A topic opens in
place to a sentence or two on what it does and one example that runs on its
own; any number can be open at once. The examples are coloured by the same
highlighter as the cells, so a student sees an example as it will look once it
is theirs.

The sections used to fold, which hid the topics' names behind a section's
name a student had to guess. A student looks for a word, *while* or
*Sorting*, and the index puts all of them in view at once (Python's 49 topics
under 14 headings), with the long examples out of the way until one is
chosen.

- **Choosing a language.** The tab opens on the language of the cell being
  worked on (Python from a Text cell). Once the reader picks one, it stays.
- **Find.** The box searches as you type, in the same rows. First comes every
  section whose name holds the words, whole: "list" gives Lists and its four
  topics. Then, under *Also with "list"*, the other topics that hold them,
  each with its section's name: those named by the words first, then those
  whose sentence says them. A topic found only in its example's code shows
  only when nothing else is, since nearly every Python example says `print()`.
  A word is found where a word starts with it, so "list" finds "lists" and not
  "enlist". Enter opens the first topic found, and a topic opened while
  searching stays open when the search is cleared.
- **Insert** puts the example into the current cell when it is the right kind,
  on lines of its own below the cursor's line, and moves the cursor there. A
  CSS example goes into a Web cell's CSS box, and a JavaScript example,
  when the current cell is a Web cell, into its JavaScript box. When the current cell is
  another kind, the example goes into a new cell below it. The page of its own
  has no Insert, and leaves out the sentences that mention it.
- **Copy** puts the example on the clipboard.
- **The colour picker**, under HTML & CSS and under Python's charts: a swatch
  and a box that takes a hex code or any of CSS's 148 names, a sample with the
  text colour that reads best on it and the contrast ratio, and the colour as
  hex, rgb(), hsl() and its name or nearest name, each with Copy. Insert puts
  the hex code or name at the cursor, in quote marks in Python.

The notes are Markdown files in `reference/`, one per language, so a teacher can
change them without touching code: `##` for a section, `###` for an entry, one
fenced example per entry (`norun` after the language for one the tests should
not run, such as `input()`), and `::colour-picker` for the picker. They are
teaching material, under the same licence as the Tour.

## Accessibility

- Every control can be reached and used from the keyboard, with a visible focus
  ring.
- Every icon button has a text label for screen readers, and the cell buttons
  can show words.
- Running, finished and failed cells are announced politely to screen readers.
- Colour contrast meets WCAG 2.1 AA in every theme, and AAA in high contrast.
- Animations respect the reader's reduced-motion setting.
- Lexend and OpenDyslexic are included in the site, not fetched from elsewhere.

Where the keyboard is, and where it goes:

- Tab indents in code, so Escape and then Tab leaves it. The editor says so to a
  screen reader, and Keys lists it.
- A menu, a window, Find and the panel give the keyboard back to the button
  that opened them.
- Opening a notebook, a file or a page takes the keyboard there. Deleting a
  cell takes it to the same button on the next one. It is never left at the top
  of the window.

An automated check (axe) looks at every screen a reader can open: the first
visit, the pages about dewcode, the column, menus and windows, Find, a file of
each kind, each kind of cell run and not run, the panel, File view and a narrow
window. It does so in light, dark, and both in high contrast. What it finds that
is right as it is stands in `tests/test_accessibility.py`, each with its reason.

axe can say that a control has a name, and not whether the name helps. It
can't tell whether the order of things makes sense, whether what is announced
comes at the right moment, or how a page sounds from start to finish. Nobody has
used dewcode with a screen reader yet, and that needs a person.

## Privacy

dewcode has no accounts, no server of its own, no analytics and no cookies. It
fetches its own files and Pyodide's, and a cell fetches what its code asks for.
A share link carries the notebook in the part of the address after `#`, which
browsers do not send to the server. The About page says all of this in plain
words.

## How It Is Built

### Layout

```
index.html                the one page: the bar, the column, the band under the mark and its text
app/
  main.js                 start-up and the address
  config.js               every outside address, the Pyodide release, the preloaded packages
  intro.js                the band the mark opens and folds: where to go in dewcode
  firstcell.js            the cell to try in it, on a first visit
  pages.js                the frame the pages about dewcode share, and their words
  features.js             What dewcode can do: the features in words, and their clips
  about.js                About's part that lives: offline and installing, as they stand here
  library.js              the column: My work as a tree, Recent, Recently deleted, and its foot: Help, Install, Give feedback; Settings in the bar
  actions.js              every action: its word, the words students use, whose it is, where it lives, its key; menus, Find and Show me draw from it
  folder.js               My work in a folder on the computer: which, how it stands, when to look at it
  disk.js                 keeping that folder and the store the same
  keep.js                 what the student sees of it: the guide, Your folder, the lines in the column
  work.js                 the tree: paths, names, changes, and keeping it and Python's /work in step
  notebook.js             a notebook: cells, its buttons in the bar, sidebar
  filepage.js             a file on a page of its own: its text, its table or its picture
  pageview.js             the page an .html file makes, under its text, and the links between pages
  textfile.js             what a file is: its kind, encoding, line endings and rows, and the code that reads it
  download.js             Download or share: the window, its forms and the name a file goes by
  handin.js               what a hand-in holds: the files the code uses, each form's file, the name for the pile
  tips.js                 dewcode's own tooltips
  engine.js               the page's side of Python
  editor.js               the cell editor
  formats.js              .ipynb (files packed inside included), .py and share links
  fileview.js             File view's words: the cells as one Python file, and an edited file as cells
  snapshot.js             the .html copy: the notebook as one page that runs nothing
  webpage.js              a Web cell's page: in its frame, as one file, as separate files
  pagefiles.js            the files in My work a Web cell's page uses, and putting them in it
  addresses.js            the addresses HTML, CSS and JavaScript name: found, and changed in place
  install.js              Install: the column's row, the bar's button, the one notice
  zip.js                  writing and reading a .zip, deflated by the browser, no library
  saver.js                saving what is typed, for a notebook and a file alike, again until it works
  store.js                the tree's records and contents (IndexedDB)
  settings.js             the reader's settings
  markdown.js, sanitize.js  text cells, their maths and pictures, and cleaning HTML
  ui.js                   elements, icons, menus, notices
engine/worker.js          Python, in a Web Worker
python/dewcode_runtime.py what Python cells run inside: display, errors, SQL, variables
python/dewcode_modules.py which imported modules have changed since Python read them, testable without a browser
python/dewcode_widgets.py interact(): the controls' rules, testable without a browser
style/                    the stylesheet, its fonts and the site icon
notebooks/tour.ipynb      the Tour
starters/                 the examples, and index.json listing them
vendor-src/               CodeMirror, marked and KaTeX, bundled with esbuild into vendor/
clips/                    the clips on What dewcode can do, made by tools/record_clips.py
tools/fetch_pyodide.py    a trimmed Pyodide for the tests
tests/                    the browser tests
```

No framework and no build step for the site itself: the browser loads the
modules directly. The only bundle is `vendor/`, made from `vendor-src/` and
committed, so the site needs no Node to serve.

### What dewlab Taught

dewcode's code is new, but each part follows a part of dewlab's Notebook that
classes have used:

| Part | Follows | What changed |
|---|---|---|
| The worker | `assets/pyodide-worker.js`, `input-wait.js` | One file; input() and Stop share one pair of buffers |
| Output and errors | `assets/dewlab_tools.py` | Jupyter's display() in place of dewlab's show(); hints rewritten |
| .ipynb and .py | `compose/notebook.js` | The same fenced-markdown scheme for SQL, JavaScript and Web cells, under a `dewcode` key |
| JavaScript cells | `compose/js-cell-engine.js` | One sandboxed frame per notebook |
| The editor | dewlab's CodeMirror bundle | dewcode's own colours, read from the stylesheet |

### Checks

| Check | What it proves |
|---|---|
| Python unit tests (pytest) | Display, `interact`, SQL, error hints and formats, without a browser |
| Browser tests (Playwright) | Every feature in this document, in Chromium, from a student's side |
| The Tour and starters | Every cell in them runs as it says |
| Round trips | A notebook with every kind of cell survives `.ipynb`, `.py`, a link and `.html` |
| Offline | The installed app opens and runs a cell with the network off |
| Accessibility | axe finds nothing wrong on any screen, in light, dark and high contrast; a notebook is made, run and downloaded by keyboard alone; the keyboard is never dropped at the top of the page |
| Lint | ruff for Python, and a JavaScript check |

CI runs all of them on every pull request. The site is published to GitHub
Pages at dewcode.ie from `main`. The code is licensed MPL-2.0; the Tour and starters CC BY-NC-SA 4.0, with their code cells MIT-0, as in
dewlab.

## Order of Work

The first version is released whole, but it is built in this order, each step
merged with its tests before the next begins:

1. The repository: licence, CI, the vendor bundle, an empty page on Pages.
2. The look: two mockups, one chosen, the stylesheet.
3. The engine, carried across; a Python cell that runs, stops and restarts.
4. Saving, the column and the address.
5. Text cells, then SQL, JavaScript and Web cells.
6. Display, matplotlib, `input()`, errors.
7. Files, in all three places.
8. The sidebar: Files, Variables, Settings, with every appearance setting.
9. `.ipynb` and `.py`, then the link, print and `.html`.
10. `interact()`.
11. The installable app and the zip.
12. The Tour and the starters.
13. Accessibility pass; the About page; dewcode.ie.

Colleagues can be shown each step on a preview address while it is built,
before the launch.

## Where It Stands

The first version, December 2026. Built and tested:

- the band under the mark, the Tour, eight examples, the not-here page;
- all five kinds of cell, with Run, Run all, Stop, and Python's chip with Restart Python;
- Python: shared names, the last line shown, live print(), display(), tables,
  plots, input(), Stop that keeps names, errors with hints, libraries loaded on
  import, name completion;
- saving in the browser, the column, Duplicate, Delete;
- Download or share: the notebook and the files its code uses as a .zip, with
  its files packed inside, alone, the whole folder, an .html page, print or PDF,
  .py, a share link; only those that apply, the likeliest first, named for the
  teacher's pile;
- bringing work in by one door, Add files…: a notebook opens, with any files
  packed in it, and a .zip or a folder from the computer becomes a plain folder
  of the student's own; Download all, one .zip of My work that brings it back,
  with a line that turns rust after a week of changes;
- the panel on the right: Variables and Reference, each opened from its own
  button in the bar, and Settings, from the bar's right end beside them;
- files in the column: list, add, download, delete, make, and open on a page of
  their own to read or change, with the notebook's Python left running;
- the Reference: notes for four languages with examples to insert or copy, a
  colour picker, and a page of its own;
- every setting in [Appearance](#appearance-and-look), with six accents and
  light and dark themes;
- a sidebar whose width can be dragged or set from the keyboard;
- the column of notebooks with the open one's headings, Help, Install and
  Give feedback at its foot, and dewcode's own tooltips;
- one list of actions, which the menus and Find are drawn from, and Show me;
- the page set in characters: 80 columns of code, about 70 of prose, Run under
  the code;
- cells moved by a grip, their kind changed from its name at their top right, and their code or
  output hidden; Restart and run all, Clear all outputs, and Keys under Help;
- `interact()`: sliders, dropdowns, text boxes, tick boxes and a Run button;
- maths in text cells (KaTeX, kept in the site) and from Python, and pictures
  pasted or dropped into text cells, kept as Jupyter keeps them;
- Web cells that use the files in My work, by the paths their code names;
- File view: the notebook as one Python file, edited there and run whole;
- My work in a folder on the computer, in Chrome and Edge;
- a notice under a cell that used an old version of a changed module;
- an automated accessibility check on every screen, and the faults it found put
  right;
- the installable app: one service worker for isolation and keeping dewcode,
  Python kept once a notebook opens, a manifest and icons, and Install.

Set aside: the offline zip, since dewcode installs and works offline, and a
notice for a private window.

## Risks and Open Questions

- **Scope.** This is more than dewlab's Notebook does today, released at once.
  The first feedback comes late. Showing steps on a preview address (above)
  reduces the risk without changing the plan.
- **The service worker.** Combining isolation and caching in one worker is the
  least familiar part. It is built at step 11 but should be tried early, in a
  small spike, since `input()` and Stop depend on it.
- **Share links.** Long notebooks make long links, and some apps cut them. The
  warning at 8,000 characters is a guess to check with real messages and
  learning platforms.
- **`interact()`.** Only part of `ipywidgets` is offered. `IntSlider(...)` and
  its kin work as arguments to `interact`, but a notebook from Colab that lays
  widgets out by hand (`VBox`, `Button`, `.observe()`) fails with an error that
  says what to use instead. Whether that matters depends on what teachers bring.
- **Storage.** IndexedDB in a private window may be cleared when the window
  closes. A notice for this is set aside.
- **Safari.** No real-folder support; OPFS writing from the page arrived late.
  Each feature needs a Safari check by hand until CI can run WebKit.

## Not in the First Version

- `turtle`, or any drawing in a window.
- Widgets laid out by hand, buttons with `on_click`, and image pickers.
- The Workspace: a view of a whole website, its pages, styles and scripts side by
  side. What is possible now is a folder of `.html`, `.css` and `.js` files in My
  work, each opened and changed on its own page, with the page an `.html` file
  makes under it and links that go between pages.
- Accounts, a server, or saving anywhere but the student's own browser and
  files.
- Working on one notebook with someone else at the same time.
