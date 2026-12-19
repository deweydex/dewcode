# Testing dewcode

A draft, for discussion before any test is changed. It says what dewcode's
tests are for, what a test should and shouldn't check, how the suite is
arranged, and what that means for the tests there are today.

## What the tests are for

dewcode is kept by one person and used by students who can't be asked to
work around a broken page. The tests are there so that its look, wording and
layout can change freely without breaking what students and teachers rely
on.

A test earns its place when its failure would mean a student or teacher is
let down. A test that fails because a sentence was improved, a colour tuned
or a button moved costs time and protects no one. Those failures also teach
whoever meets them to distrust the suite, which is worse than the minutes
lost.

## A test checks a criterion

[DESIGN.md's Criteria](DESIGN.md#criteria) already lists what each part must
do, each row naming the test that checks it. This document makes that the
rule in both directions:

- Every test checks a row of the Criteria, and its name says the row's
  promise in plain words: *a new notebook left empty and unnamed is not kept*.
- Every row names its test, or says *Not yet tested*.

A test that can't be named as a promise is probably pinning a detail. A
detail worth keeping becomes a criterion first, where it can be argued over,
and then gets a test.

## What is worth promising

In order of what a failure would cost:

1. **Work is never lost.** Saving, reloading, copies that open again with
   every kind of cell, deletion that sticks, storage moved to new names,
   files kept between visits.
2. **Code behaves as it would in Jupyter.** Names shared between cells, the
   last line showing itself, `input()`, Stop, `interact()`, errors that show
   the student's own lines. Where the rule lives in Python or JavaScript that
   doesn't need the page, it is tested there, as `tests/test_widgets.py` tests
   `interact()`'s rules: faster, and a failure points at the fault.
3. **The documentation runs.** Every cell of the Tour and the examples, and
   every example in the Reference. This checks content, but content that must
   be true.
4. **Properties the design commits to.** Every accent passes contrast in
   both themes; every outside address lives in `app/config.js`; the offline
   list is current; everything is reachable by keyboard; the page uses no
   browser tooltips. These are checked as properties, never as particular
   values.

## What a test should not check

- **Exact sentences.** A test may check that a hint appears and names the
  thing at fault (`radius`), not the words around it.
- **Particular colours, sizes and positions.** A test may check that the dark
  theme differs from the light one, or that a contrast ratio passes, not that
  the page is `#131a29`.
- **Which button is where.** Order and placement are design decisions,
  checked by looking.
- **The content of the Reference or the examples,** beyond that it is well
  formed and runs. A test that needs an example picks one from the file, not
  by its title.

Design decisions are checked against DESIGN.md and by eye, with screenshots
when a change touches layout. Screenshot comparisons in the suite are left
out on purpose: a font or a browser update would fail them all at once.

## How a test finds things

A test finds a control by its role and the name a screen reader announces:
the button named *Run all*, the tab named *Reference*. This couples tests to
those names, and that coupling is accepted. The name is part of the interface
for someone who can't see the page, and a test that finds controls this way
fails when a control stops being announced. Hidden test-only labels would
lose that.

A test waits for a **state**, not for a sentence. Several tests wait for the
words *Saved in this browser* to know a save has happened. They should wait
for the page to record that it has saved (an attribute on the notebook), so
the note can be reworded without touching them.

## How the suite is arranged

Three tiers, each a folder or a marker, so the fast ones can run all the time:

| Tier | What | Time |
|---|---|---|
| Without a browser | Python rules (widgets, the runtime's helpers), the format conversions, colour maths, the Reference's shape and its SQL and JavaScript examples, the config and offline-list rules | Seconds |
| A browser, no Python | The page: cells, saving and copies, the column, the Reference tab, settings, offline pages | About 40 s |
| A browser with Python | Python, SQL and `interact()` cells, and the Tour and the examples running end to end | Most of the suite's time |

CI runs all three. Locally, the first two run before every commit, the third
before a pull request. Making the third faster without changing how dewcode
runs Python is its own piece of work.

## Gaps

Promises that matter and have no test:

- The same notebook open in two tabs: the later save must not silently
  undo the earlier one.
- A malformed `.ipynb` or a file that isn't a notebook: it must say so and
  lose nothing.
- A whole task done by keyboard alone: make a notebook, add and run cells,
  keep a copy.
- An automated accessibility check (axe) over each page.
- How long a cell took, and the cell tools reached by keyboard (already
  marked *Not yet tested* in the Criteria).

## What this means for today's tests

About ninety of the hundred tests already check promises. The rest, and what
this document would do with each:

| Test | Pins | Proposal |
|---|---|---|
| `test_the_sidebar_button_is_last_in_the_bar_above_the_sidebar` | A button's position | Gone: the panel buttons replaced the sidebar button, and the test went with it |
| `test_about_links_to_the_source_dewlab_and_the_author` | Link texts | Replace: every link in About gets its address from `config.js` |
| `test_theme_and_accent_apply_before_the_page_draws` | Hex values | Compare against the light theme's values instead |
| `test_light_theme_is_light_even_on_a_dark_computer` | Hex values | As above |
| `test_unknown_addresses_say_so` | A sentence | Check the page shows and nothing errors |
| `test_an_error_shows_only_the_students_lines_and_a_hint` | The hint's words | Check a hint appears and names `radius` |
| `test_sql_cells_share_one_database_with_python` | The hint's words | Check a hint appears and names the table |
| `test_variables_tab_lists_the_students_names` | "3 rows, 1 columns" | Done: the tab now says "1 column", and the test checks the singular |
| `test_insert_puts_an_example_in_the_current_cell_or_a_new_one` | Reference titles and an example's text | Use whichever entry comes first, and its own code |
| `test_the_colour_picker_gives_each_form_and_the_nearest_name` | Advice wording | Keep the conversions; move them to the no-browser tier |
| The two offline tests and the install test | Whole status sentences, "Add to Dock" | Check the kept state, not its wording |
| `test_a_small_screen_gets_a_note_that_can_be_closed` | A sentence | Check the note shows and closes |
| Tests waiting on *Saved in this browser* | A sentence as a signal | Wait on a saved state |

Nothing here has been changed yet.
