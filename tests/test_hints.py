"""What dewcode says under an error: that it fits what the student did, and that
nothing is said where dewcode doesn't know. python/dewcode_hints.py needs no
browser and no Pyodide; test_runtime.py checks that a cell's error comes with it."""

import sqlite3
import sys
import warnings
from contextlib import closing

import pytest
from conftest import ROOT

sys.path.insert(0, str(ROOT / "python"))
from dewcode_hints import hint_for


def under(code, **how):
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", SyntaxWarning)   # Python's own guess at 5(2) and the like
        try:
            exec(compile(code, "<cell 1>", "exec"), {})
        except Exception as error:
            return hint_for(error, **how)
    raise AssertionError("that code has nothing wrong with it")


DOG = "class Dog:\n    def __init__(self):\n        self.name = 'Rex'\n    def bark():\n        pass\n    def eat(self, food):\n        pass\n"


@pytest.mark.parametrize("code, says", [
    # Text and numbers
    ("'Age: ' + 20", "use str() on the number"),
    ("20 + '5'", "whatever input() gives"),
    ("'5' - 2", "- works on numbers"),
    ("n = '5'\nn -= 2", "- works on numbers"),
    ("'3' * '4'", "both sides have to be numbers"),
    ("'3' < 4", "different types"),
    ("range('5')", "this is text. int()"),
    ("int('abc')", "'abc' isn't"),
    ("int(\"it's\")", "it's"),
    ("int('3.5')", "float() reads 3.5"),
    ("int(' ')", "nothing was typed"),
    ("float('1,5')", "with a point, not a comma: 1.5"),
    ("float('abc')", "'abc' isn't"),
    # Lists, text and dictionaries
    ("[1, 2][2]", "counted from 0"),
    ("[].pop()", "The list is empty"),
    ("[1]['a']", "use a dictionary"),
    ("[1] + 2", "use .append()"),
    ("[1].push(2)", "use .append()"),
    ("[1].length", "len()"),
    ("len(5)", "this is a whole number"),
    ("[1].remove(3)", "isn't in the list"),
    ("[1, 2](0)", "use square brackets"),
    ("'abc'[0] = 'z'", "Text can't be changed"),
    ("(1, 2)[0] = 5", "use a list"),
    ("{[1]: 2}", "can't be a list"),
    ("{'a': 1}['b']", "That key isn't there"),
    ("{'a': 1}.a", '["a"] in place of .a'),
    ("{}.append(1)", "d[key] = value"),
    ("'a'.append('b')", "Join two pieces with +"),
    ("a, b = 1, 2, 3", "as many as the values"),
    ("for n in 5:\n    pass", "range(n)"),
    ("max([])", "no largest"),
    # Nothing
    ("[2, 1].sort()[0]", "Python's word for nothing"),
    ("print('a') + 1", "Python's word for nothing"),
    ("None.append(1)", "Python's word for nothing"),
    ("for n in None:\n    pass", "Python's word for nothing"),
    # Names, and what is after a dot
    ("print(totl)", "doesn't know the name 'totl'"),
    ("'a'.uper()", "text, which has nothing called uper. Check the spelling"),
    (DOG + "Dog().nmae", "a Dog, which has nothing called nmae. Check the spelling"),
    ("import math\nmath.sqroot(4)", "The module math has nothing called sqroot"),
    ("from math import sqroot", "nothing called sqroot in it"),
    ("import nothing_like_it", "found nothing of that name to import"),
    ("x = 1\ndef f():\n    x = x + 1\nf()", "its own x"),
    # Functions
    ("sum = 5\nsum([1, 2])", "choose another name"),
    ("len[2]", "round brackets, not square"),
    ("import random\nrandom()", "is a module, not a function"),
    ("def f(a, b):\n    pass\nf(1)", "gives none for b."),
    ("def f(a):\n    pass\nf(1, 2)", "more values than the names"),
    ("def f(a):\n    pass\nf(b=1)", "nothing called b"),
    ("def outer():\n    def f():\n        pass\n    f(1)\nouter()", "more values than the names"),
    (DOG + "Dog().bark()", "with self"),
    (DOG + "Dog().eat(1, 2)", "it is self"),
    ("def f():\n    f()\nf()", "calling itself"),
    ("1 / 0", "divided by zero"),
    # Code Python couldn't read
    ("if True:\nprint(1)", "don't line up"),
    ("print('a'", "The ( on this line is never closed. Put )"),
    ("x = 1 + 2)", "This ) has no ( before it"),
    ("print('hello)", "no closing quote mark"),
    ("if True\n    pass", "end with a colon"),
    ("if 1 = 1:\n    pass", "use two: =="),
    ("print 'a'", 'print("hello")'),
    ("print(“a”)", "a curly quote mark"),
    ("x = 1\u00a0+ 2", "Delete it and type it again"),
    ("return 5", "below its def"),
    ("f'{x'", "This { has no }"),
    ("print('a' 5)", "A comma may be missing"),
    ("while True print(1)", "missing bracket, quote mark or colon"),
])
def test_the_errors_students_meet_most_are_explained(code, says):
    assert says in under(code)


@pytest.mark.parametrize("code", [
    "raise ValueError('the marks are out of 100')",
    "raise AttributeError('no such column')",
    "class Odd(KeyError):\n    pass\nraise Odd('x')",
    "assert 1 == 2",
    "open('nowhere.txt')",   # app/missing.js says where the file is
])
def test_nothing_is_said_of_an_error_dewcode_can_t_explain(code):
    assert under(code) == ""


def test_what_cannot_help_is_left_out():
    assert "spelling" not in under("(5).append(1)")
    assert "cell" not in under("print(totl)", in_file=True)
    assert "in the shell" in under("import nothing_like_it", in_file=True)


@pytest.mark.parametrize("sql, says", [
    ("create table books (title text)", "DROP TABLE IF EXISTS books;"),
    ("select * from book", "Did you mean books?"),
    ("select * from films", "one table, books. If a cell above makes films"),
    ("select titel from books", "Did you mean title?"),
    ("select * from books where title = Emma", "in single quotes: 'Emma'"),
    ("insert into books values ('Emma')", "in this order: title, year."),
    ("selct * from books", "Did you mean SELECT?"),
    ("select * from books select 1", "the one before it has to end with a ;"),
    ("select title year, from books group year", "at from"),
    ("select * from books where title = 'Emma", "single quotes"),
    ("select (1", "may not be closed"),
])
def test_what_is_said_under_an_error_in_sql(sql, says):
    with closing(sqlite3.connect(":memory:")) as db:
        db.execute("create table books (title text, year int)")
        with pytest.raises(sqlite3.Error) as error:
            db.execute(sql)
    assert says in hint_for(error.value, tables={"books": ["title", "year"]})
