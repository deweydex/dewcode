# Choices

The few large choices the code can't explain by itself, and what would change
each. When one stops being true, take it out.

**Nothing to build, and no framework.** The files in the repository are the
files the site serves, so anyone who can read JavaScript can change dewcode with
a text editor. *What would change it:* a part that can't be kept readable by hand.

**No accounts and no server.** There is nothing to sign up for, nothing to pay
for and nobody's work to lose or leak. The price is that work is on one computer.
*What would change it:* a school that needs work to follow a student, and someone
to look after a server for years.

**No start page.** The newest notebook opens. On a first visit, a cell to run is
there above the Tour. *What would change it:* watching students not know where
they are.

**The welcome page has the whole window.** It covers the bar, with the mark where
the bar's mark is, so that a click there opens it and another closes it. One sheet
of paper with no boxes on it leaves a drawing as large as it can be. It opens by
itself until there is something in My work. *What would change it:* students not
finding their way out of it.

**A few things to try, each named, and none moving by itself.** The welcome
page has fourteen programs to choose from, each with a picture its code drew,
there before Python is. Names say more than a row of dots, and code that changed
while someone read it would be lost to them. The first shows the most for the least reading: wheels that
write a letter. Random walks is last, as the plainest to look at. No two that look
alike are side by side. *What would change it:* seeing that students only ever try
the first.

**Each is a small lesson, and may be as long as that needs.** The page says what
this is, and what a turtle is, asks for a guess, and explains what happened only
after a run, about the number that was run. Then comes one number to change. The
code shows its first steps slowly, says what they are, and speeds up. Most take
twenty seconds or more, as watching a picture grow is what shows how the code
makes it. An earlier version kept each program to what fitted on the screen, and
was over before anyone knew what they had seen. *What would change it:* students
who press **Run** and never read.

**A comment is one line, and the editor folds it.** A new # on every piece breaks a
sentence up for no reason but the width of a window. In every cell, what is folded
goes on under the first word of its line, so that code keeps its indent. *What
would change it:* nothing we can think of.

**The drawings there are on the page itself.** The paper is light or dark as the
reader's is, and black is the page's ink. On the Canvas paper stays white, as there
the colours are the student's own choice. *What would change it:* a program for the
welcome page that needs a colour which can't be seen on both.

**A drawing starts where its story does.** Collatz begins with 1 at the left and
opens to the right, and Rule 30 and the walks go from left to right too, as
reading does. Only what grows evenly in every direction starts in the middle.
*What would change it:* pages in a language that is read from right to left.

**A selected word is marked where else it stands, quietly.** Whole words only: the
3 of `doors = 3` has nothing to do with the 3 in `301`. JupyterLab marks nothing,
VS Code marks parts of words too, and Thonny, which is made for beginners, marks
only names. The first visit's cell marks nothing, as the number to change is
selected there and may stand elsewhere with another meaning. *What would change
it:* a way to know a name's own uses from the same letters elsewhere, as Thonny
does.

**Text is written where it is read.** A click in the words puts the cursor there,
and nothing moves. The Markdown is out of sight except round the words the cursor
is in, and what is saved is what was typed, to the letter: the editor changes how
the text looks and never the text. Editors that build a document of their own
write the Markdown afresh when they save, and a teacher's file would come back
different. The price is that a table is edited as its Markdown. *What would change
it:* students who are to be taught Markdown, for whom Settings can keep the marks
in sight.

**A drawing can have a billion lines.** Memory runs out before that, so in
practice there is no limit, and Stop is what ends a loop that never ends. The
limit used to be 100,000 lines, which a careful program could meet too.

**One tree, which Python sees too.** My work in the column is the folder `/work`
to code, so a path means what it will mean on any computer. A missing file is the
mistake beginners meet most. *What would change it:* nothing we can think of.

**Both kept.** When two tabs, or dewcode and a folder on the computer, have each
changed the same thing, both versions stay and the student is told. An extra copy
is a small nuisance, and a lost evening is not.

**Work kept in a folder goes both ways.** In Chrome and Edge a student can choose
a folder, and dewcode keeps it and My work the same. That is about 1,000 lines,
the hardest here. *What would change it:* finding that nobody edits the files
there, when a copy that only goes out would do.

**One Python for each notebook.** Its names are its own, as in Jupyter, and
opening another notebook starts another Python. The notebook left last keeps
its Python, so its names are there on the way back; one left before that lets go
of it. Code left running goes on, and a notice says so, with Stop. *What would
change it:* classroom computers that run short of memory with two, or have
plenty for more.

**A Web page that stops answering is taken away.** The browser runs all the
Web cells' pages in one process, so an endless loop in one freezes them all.
dewcode asks each page once a second whether it is there, and after about five
silent seconds takes them all away and draws the others again (`stuck.js`).
Nothing is added to the student's code. A page paused in the browser's own
debugger looks just as silent, and goes too. *What would change it:* a course
that teaches the debugger.

**A library is loaded when code imports it, and not before.** Python then starts
sooner, and holds about 115 MB where numpy, pandas and matplotlib would make it
320. The first Run that imports one waits for it. The three are fetched in the
background all the same, so the wait is short and they work offline.

**The turtle is Python's own, and only its window is dewcode's.** `turtle.py` opens
a window with `tkinter`, which a browser hasn't got, so Pyodide leaves both out.
dewcode has `turtle.py` as Python has it, not a line changed, and gives it a small
window in tkinter's place (`python/dewcode_window.py`). A turtle rewritten for the
browser, as other sites have and dewcode had, is always missing something, and a
student can't tell whether their code is wrong or the turtle is. With Python's own,
what draws here draws the same anywhere else, and the errors are the same too.
*What would change it:* a tkinter that works in Pyodide.

**The code waits for the turtle.** It does in a window of Python's, so what the
code prints and asks comes in step with the drawing, and keys, clicks and timers
work. A long drawing takes as long as it does anywhere, and **Skip to the end**
has it go on without waiting. Nobody waits for a turtle that is out of sight.

**A cell starts a new drawing, and ends.** A cell run twice draws once, as with a
chart. `done()` keeps a window open until it is closed, and here the canvas is
open anyway: with nothing to listen for, the cell is finished, and the next can
run. With a key, a click or a timer to wait for, it goes on until Stop, which is
how such a program ends and not a failure.

**One of the turtle's steps is one px, until a drawing has no room.** That is so in
a window of Python's, and a student who doubles a number sees twice the size.
Every drawing used to be made to fit, and a square of 400 steps looked the same as
one of 800. The squares behind it count the steps, and can be put away.

**A chart stays under its cell, and plays on the canvas if it changes.** Most
charts are finished when they are drawn, and belong with the code that drew them,
as in Jupyter. One made with `plt.pause()` or an animation is there to be watched,
so it plays on the canvas, and its last picture stays under the cell. A finished
one goes to the canvas too when the reader asks, to be looked at closely.
matplotlib is unchanged: it is made to be given a window, and
`python/dewcode_charts.py` is one. An animation plays once, where a window would
repeat it until it was shut, because the next cell waits for this one to end.

**Where a cell's output goes is one choice for each cell.** It is under the code, or
all of it is on the canvas: text, tables, pictures, sliders and questions
together, since a student shouldn't have to look in two places for what one cell
says. Errors are the exception. They are about the code, and name its lines, so
they stay with it. The canvas has one cell's output at a time, the last that ran,
and a line under each of the others brings its own back. Long text scrolls there,
from the beginning, or from the end while the code is still going on, as in a
terminal. *What would change it:* students who want it for a whole notebook, when
it should be a setting.

**A cell is stepped through after it has run, not while it runs.** A debugger asks
a beginner to choose a line and press a button before they know what they are
looking for. Here every run is recorded, quietly, and **Step through** goes back
over it: forward, back, or playing by itself, like music. So it is the run there
was, with the numbers `random` gave and the answers that were typed, and an error
can be walked back from. What is said of a line is what it changed: the names, what
was printed, the drawing. A sentence about each would be wrong as soon as the
line was a hard one. Libraries aren't gone into, only what the student wrote.

**The recording never holds code up.** Python itself tells of each line, and after
20,000 steps, or about a third of a second spent on it, the recording ends and the
code goes on at full speed. It ends too where code reads the clock, or a student
timing two ways to sort would be timing the recording. The page says so in either
case. It isn't kept with the notebook, which would grow by megabytes. *What would
change it:* students who want to see the middle of a long loop, when it could keep
every hundredth turn.

**Jupyter's file format, and a real page for Web cells.** A notebook opens in
Jupyter, Colab and VS Code, and a Web cell can become ordinary files.

**Anything from someone else is closed off.** A page or a script a cell makes runs
in a frame that can't reach dewcode, and HTML in a notebook is cleaned before it
is shown, because every notebook in the browser shares one storage.

**One service worker does two jobs.** It lets Python wait for `input()` and be
stopped, which needs headers the host can't send, and it keeps dewcode for
working offline. *What would change it:* a host that sends the headers.

**Tested in Chromium only.** The college's computers have Chrome and Edge, which
are both Chromium. Firefox and Safari are not tested, and the page for teachers
says so. *What would change it:* students who can't use either.
