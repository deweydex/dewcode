"""What dewcode says under an error, for the errors students meet most often.

Python's own message stays above it, and names the kind of error and the line.
This adds what the message most likely means and what to do about it, for
somebody who has never seen it before. An error with nothing useful to add
gets nothing: a guess that is wrong costs a beginner more than silence.

hint_for() looks down RULES, from the narrow to the general, for the first
rule whose error and message fit. To add one, put its class, a pattern for
Python's words, and what to say. tests/test_hints.py has examples.

This module imports nothing of Pyodide's or dewcode's.
"""

from __future__ import annotations

import difflib
import re
import sqlite3
import types

NUMBERS = {"int", "float", "bool", "complex"}
TO_A_NUMBER = 'int() or float() turns text such as "5", or whatever input() gives, into a number'
CHECK_THE_SPELLING = "Check the spelling, capitals included."
KINDS = {
    "str": "text", "int": "a whole number", "float": "a number with a decimal point", "bool": "True or False",
    "list": "a list", "tuple": "a tuple", "dict": "a dictionary", "set": "a set", "NoneType": "None",
    "function": "a function", "method": "a function", "builtin_function_or_method": "a function",
    "type": "a class", "module": "a module", "DataFrame": "a table", "ndarray": "an array",
}
NOTHING = ("A value here is None, Python's word for nothing. A function without a return gives None, and so do "
           "print() and methods that change a list where it is, such as .sort() and .append().")


def kind(name: str) -> str:
    """A type, as a beginner might say it."""
    name = name.rsplit(".", 1)[-1]
    return KINDS.get(name) or f"{'an' if name[0] in 'aeiouAEIOU' else 'a'} {name}"


def hint_for(exc: BaseException, in_file: bool = False, missed: str = "",
             tables: dict[str, list[str]] | None = None) -> str:
    """What to say under exc, or "" for nothing. in_file: a .py file was
    running, and not a notebook's cells. missed: the libraries the code
    imports that dewcode has and couldn't fetch. tables: what is in the
    database, each table's name and its columns."""
    if isinstance(exc, ModuleNotFoundError):
        return _module_not_found(in_file, missed)
    if isinstance(exc, NameError) and not isinstance(exc, UnboundLocalError):
        return _unknown_name(exc, in_file)
    if isinstance(exc, AttributeError):
        return _no_attribute(exc)
    if isinstance(exc, SyntaxError) and (exc.text or "").lstrip().startswith(("%", "!")):
        return ("That line is a command for Jupyter, not Python, and dewcode doesn't have it. "
                "Take the line out, or put # in front of it.")
    if isinstance(exc, KeyError) and type(exc) is not KeyError:   # a library's own, about something else
        return ""
    if isinstance(exc, sqlite3.Error):
        return _sql(str(exc), tables or {})
    message = exc.msg if isinstance(exc, SyntaxError) else str(exc)
    for error, pattern, say in RULES:
        found = isinstance(exc, error) and re.search(pattern, message or "", re.DOTALL)
        if found:
            return say if isinstance(say, str) else say(*found.groups())
    return ""


# ---------------------------------------------------------------- names, modules and what is after a dot

def _unknown_name(exc, in_file):
    message = str(exc)
    name = exc.name or (message.split("'")[1] if "'" in message else "that name")
    makes_it = ("The line that makes it has to run before this one" if in_file
                else "If a cell above makes it, run that cell first")
    return f"Python doesn't know the name {name!r} yet. {makes_it}; otherwise check the spelling, capitals included."


def _module_not_found(in_file, missed):
    if missed:
        return (f"dewcode has {missed}, but couldn't fetch it. A library comes from the internet the first time "
                "it is imported: check that this computer is online, then press Run again.")
    return ("Python found nothing of that name to import. A .py file of your own has to be in the same folder as "
            f"{'this file' if in_file else 'this notebook'}. A library can often be installed first: "
            f"{'in the shell, ' if in_file else ''}run  %pip install its-name")


def _no_attribute(exc):
    found = re.search(r"has no attribute '(\w+)'", str(exc))
    if not found:   # a library's own words
        return ""
    name, obj = found[1], exc.obj
    if obj is None:
        return NOTHING if "'NoneType'" in str(exc) else ""
    if isinstance(obj, types.ModuleType):
        return f"The module {obj.__name__} has nothing called {name}. {CHECK_THE_SPELLING}"
    if isinstance(obj, dict) and name in obj:
        return f'A value in a dictionary is found with square brackets: ["{name}"] in place of .{name}'
    if name in ("length", "size", "len") and hasattr(obj, "__len__"):
        return "len(), with the value in its brackets, gives how many items are in a list, or characters in text."
    if name in ("append", "push", "add") and isinstance(obj, (list, str, dict)):
        return {list: "To add one item to the end of a list, use .append().",
                str: "Text has no way to add to it where it is. Join two pieces with + to make a new one.",
                dict: "To add to a dictionary, give a value to a new key: d[key] = value",
                }[next(t for t in (list, str, dict) if isinstance(obj, t))]
    if type(obj).__name__ == "DataFrame":
        return f"The table has no column or method called {name}. Check the names of its columns with df.columns."
    said = (f"The class {obj.__name__} has nothing called {name}." if isinstance(obj, type)
            else f"What is before the dot is {kind(type(obj).__name__)}, which has nothing called {name}.")
    # 5 has no append, however it is spelt.
    misspelt = type(obj).__name__ not in KINDS or difflib.get_close_matches(name, dir(obj))
    return f"{said} {CHECK_THE_SPELLING}" if misspelt else said


# ---------------------------------------------------------------- SQL

SQL_WORDS = ["SELECT", "INSERT", "UPDATE", "DELETE", "CREATE", "DROP", "ALTER", "INTO", "VALUES", "FROM", "WHERE",
             "GROUP", "ORDER", "HAVING", "LIMIT", "JOIN", "TABLE", "DISTINCT", "BETWEEN"]
STATEMENTS = {"SELECT", "INSERT", "UPDATE", "DELETE", "CREATE", "DROP", "ALTER", "WITH"}


def _nearest(name, names):
    """The name that was most likely meant, however its capitals are."""
    lower = {n.lower(): n for n in names}
    found = difflib.get_close_matches(name.lower(), lower, n=1, cutoff=0.7)
    return lower[found[0]] if found else None


def _sql(message, tables):
    if found := re.search(r"^table \W?(\w+)\W? already exists", message):
        return ("The table is in the database already, perhaps from an earlier run of this cell. To make it afresh each time, "
                f"put this line first:  DROP TABLE IF EXISTS {found[1]};")
    if found := re.search(r"^no such table: (.+)", message):
        if not tables:
            return "The database has no tables yet. Run the cell that makes them first."
        meant = _nearest(found[1], tables)
        return f"Did you mean {meant}?" if meant else (
            f"The database has {_these(tables, 'table')}. If a cell above makes {found[1]}, run that cell first.")
    if found := re.search(r"^no such column: (?:\w+\.)?\W?(\w+)", message):
        name = found[1]
        meant = _nearest(name, [column for columns in tables.values() for column in columns])
        return f"Did you mean {meant}?" if meant else (
            f"No table used here has a column called {name}. If {name} is text to look for, put it in single quotes: '{name}'")
    if found := re.search(r"^table (\w+) has \d+ columns? but \d+ values? were supplied", message):
        columns = ", ".join(tables.get(found[1], [])) or "its columns"
        return (f"Each row needs a value for every column, in this order: {columns}. To fill only some, "
                f"name them after the table, in brackets: INSERT INTO {found[1]} (…) VALUES (…)")
    if message.startswith("incomplete input"):
        return "The statement stops before it is finished. A bracket may not be closed."
    if message.startswith("unrecognized token"):
        return "A quote mark may be missing. Text goes between two single quotes: 'like this'"
    if found := re.search(r'^near "(.+)": syntax error', message):
        word = found[1].upper()
        if word in STATEMENTS:
            return f"If {word} begins a new statement, the one before it has to end with a ;"
        meant = None if word in SQL_WORDS else _nearest(word, SQL_WORDS)
        return f"Did you mean {meant}?" if meant else (
            f"SQL lost its way at {found[1]}. The mistake is there or just before it: a word or a comma left out, one too many, or a spelling.")
    return ""


def _these(names, what):
    names = sorted(names)
    return f"one {what}, {names[0]}" if len(names) == 1 else f"these {what}s: {', '.join(names)}"


# ---------------------------------------------------------------- values of the wrong kind

def _arithmetic(sign, left, right):
    both = {left, right}
    if "NoneType" in both:
        return NOTHING
    if "str" in both and (both & NUMBERS or both == {"str"}):
        if sign == "+":
            return f"+ can't join text and a number. To join them as text, use str() on the number. To add, {TO_A_NUMBER}."
        return f"{sign} works on numbers, and there is text beside it. {TO_A_NUMBER}."
    if sign == "+" and left == "list":
        return f"+ joins a list only to another list, and this is {kind(right)}. To add one item to a list, use .append()."
    return f"{sign} can't be used between {kind(left)} and {kind(right)}."


def _compared(left, right):
    if "NoneType" in (left, right):
        return NOTHING
    if left != right and "str" in (left, right) and NUMBERS & {left, right}:
        return f"Text and a number are different types, and can't be put in order. {TO_A_NUMBER}."
    if left == right:
        return f"Python has no order for {kind(left)} and another: which comes first isn't defined."
    return f"{kind(left).capitalize()} and {kind(right)} are different types, and can't be put in order."


def _not_a_function(what):
    if what == "NoneType":
        return NOTHING
    if what == "module":
        return ("The name before the round brackets is a module, not a function. The function is inside it: "
                "after import random, for example, it is random.random().")
    if what in ("list", "tuple", "dict", "DataFrame"):
        start = f"Round brackets run a function, and this is {kind(what)}. To pick something out of it, use square brackets."
    elif what in NUMBERS:
        start = f"Round brackets run a function, and this is {kind(what)}. To multiply, put * before the bracket."
    else:
        start = f"Round brackets run a function, and this is {kind(what)}."
    return (f"{start} If the name was a function before, such as sum or list, your code has since used it for a value: "
            "choose another name, then restart Python.")


def _no_square_brackets(what):
    if what == "NoneType":
        return NOTHING
    if kind(what) == "a function":
        return "A function is run with round brackets, not square ones."
    return (f"Square brackets pick one thing out of several, as in a list or text, and this is {kind(what)}.")


def _not_repeatable(what):
    if what == "NoneType":
        return NOTHING
    if what in NUMBERS:
        return "A number can't be gone through one item at a time. To count up to a number n, use range(n)."
    return f"Python goes through a list, text or a range one item at a time, and this is {kind(what)}."


def _whole_number_wanted(what):
    return (f"A whole number has to go here, and this is {kind(what)}. int() makes a whole number of it."
            if what in ("str", "float") else f"A whole number has to go here, and this is {kind(what)}.")


def _unchangeable(what):
    if what == "str":
        return "Text can't be changed where it is. Make new text from it, for example with .replace()."
    if what == "tuple":
        return "A tuple can't be changed once it is made. If its items have to change, use a list, in square brackets."
    if what == "NoneType":
        return NOTHING
    return f"Square brackets put a value into a list or a dictionary, and this is {kind(what)}."


def _too_many_given(function, takes, given):
    # A method's own count has the object in it, which nobody typed.
    if "." in function.rsplit("<locals>.", 1)[-1]:
        if takes.endswith("0"):
            return "A function in a class is given the object itself first. Begin its brackets, on the def line, with self."
        return "This gives the function more values than it takes. The object itself counts as one of them: it is self."
    return "This gives the function more values than the names in the brackets of its def line."


# ---------------------------------------------------------------- the right kind, and the wrong value

def _int_of(text):
    text = text.strip()
    if not text:
        return "The text is empty, so there is no number to read. If it came from input(), nothing was typed."
    if re.fullmatch(r"[+-]?\d*\.\d*", text) and re.search(r"\d", text):
        return f"int() reads only whole numbers from text. float() reads {text}."
    return f"int() can read text only when all of it is a whole number, and {text!r} isn't."


def _float_of(text):
    text = text.strip()
    if not text:
        return _int_of(text)
    if re.fullmatch(r"[+-]?\d+,\d+", text):
        return f"Python writes a decimal with a point, not a comma: {text.replace(',', '.')}"
    return f"float() can read text only when all of it is a number, and {text!r} isn't."


# ---------------------------------------------------------------- code Python couldn't read

def _strange_character(character):
    if character in "“”„‟«»":
        return 'That is a curly quote mark, the kind a word processor makes. Type a straight one in its place: "'
    if character in "‘’‚‛`´":
        return "That is a curly quote mark, the kind a word processor makes. Type a straight one in its place: '"
    return ("Python's code doesn't use that character. It often comes along when code is copied from a document or "
            "a web page. Delete it and type it again.")


CLOSES = {"(": ")", "[": "]", "{": "}"}
OPENS = {closing: opening for opening, closing in CLOSES.items()}

# (the error, a pattern for its message, what to say: words, or a function of the pattern's groups)
RULES = [
    (IndentationError, "",
     "The spaces at the start of a line don't line up. Lines in the same block need the same indent, and a line "
     "ending in a colon needs an indented line after it."),
    (SyntaxError, r"^'(.)' was never closed",
     lambda bracket: f"The {bracket} on this line is never closed. Put {CLOSES[bracket]} where it ends."),
    (SyntaxError, r"^unmatched '(.)'", lambda bracket: f"This {bracket} has no {OPENS[bracket]} before it. Take it out, or put in the one that is missing."),
    (SyntaxError, r"^unterminated (f-)?string",
     "This text has no closing quote mark. It has to be the same kind as the one the text starts with, and on the same line."),
    (SyntaxError, r"^unterminated triple-quoted", "Text that starts with three quote marks has to end with three of the same."),
    (SyntaxError, r"^expected ':'", "A line that begins a block, such as if, for, while or def, has to end with a colon."),
    (SyntaxError, r"Maybe you meant '=='",
     "One = gives a name a value, with the name on the left. To ask whether two things are equal, use two: =="),
    (SyntaxError, r"^Missing parentheses in call to '(\w+)'",
     lambda name: f'{name} is a function, so what it is given goes in round brackets: {name}("hello")'),
    (SyntaxError, r"^invalid character '(.)'", _strange_character),
    (SyntaxError, r"^invalid non-printable character", lambda: _strange_character("\u00a0")),
    (SyntaxError, r"^'return' outside function",
     "return belongs inside a function: on a line below its def, and indented. To show a value here, use print()."),
    (SyntaxError, r"^f-string: expecting '}'", "In text that starts with f, a value goes between { and }. This { has no } after its value."),
    (SyntaxError, r"Perhaps you forgot a comma", "Two values stand side by side with nothing between them. A comma may be missing, or a + or a quote mark."),
    (SyntaxError, "", "Python couldn't read this line. Look for a missing bracket, quote mark or colon, on this line or the one before."),

    (UnboundLocalError, r"local variable '(\w+)'",
     lambda name: f"A function that gives {name} a value has its own {name}, and here {name} is used before it has one. "
                  f"To start from the {name} outside, put it in the function's brackets, and return the new value."),
    (ImportError, r"^cannot import name '(\w+)' from '([\w.]+)'",
     lambda name, module: f"Python found {module}, but nothing called {name} in it. {CHECK_THE_SPELLING}"),

    (TypeError, r"^can only concatenate (\w+) \(not \"([\w.]+)\"\)", lambda left, right: _arithmetic("+", left, right)),
    (TypeError, r"^unsupported operand type\(s\) for (\S+?)=?(?: or pow\(\))?: '([\w.]+)' and '([\w.]+)'$", _arithmetic),
    (TypeError, r"^can't multiply sequence by non-int",
     f"* can repeat text or a list only a whole number of times. To multiply, both sides have to be numbers. {TO_A_NUMBER}."),
    (TypeError, r"not supported between instances of '([\w.]+)' and '([\w.]+)'", _compared),
    (TypeError, r"^'([\w.]+)' object is not callable", _not_a_function),
    (TypeError, r"^'([\w.]+)' object is not subscriptable", _no_square_brackets),
    (TypeError, r"^'([\w.]+)' object is not iterable", _not_repeatable),
    (TypeError, r"^cannot unpack non-iterable (\w+) object", _not_repeatable),
    (TypeError, r"^'([\w.]+)' object cannot be interpreted as an integer", _whole_number_wanted),
    (TypeError, r"indices must be integers",
     "A place in a list or in text is a whole number, counted from 0. To find a value by a name, use a dictionary."),
    (TypeError, r"^'([\w.]+)' object does not support item assignment", _unchangeable),
    (TypeError, r"^object of type '([\w.]+)' has no len\(\)",
     lambda what: NOTHING if what == "NoneType" else f"len() counts the items in a list, or the characters in text, and this is {kind(what)}."),
    (TypeError, r"^unhashable type: '([\w.]+)'",
     lambda what: f"A key in a dictionary, or an item in a set, can't be {kind(what)}, because it could change. A tuple, in round brackets, can."),
    (TypeError, r"\(\) missing \d+ required .*?arguments?: (.+)$",
     lambda names: f"The function needs a value for each name in its brackets, and this gives none for {names.replace(chr(39), '')}."),
    (TypeError, r"^(\S+)\(\) takes (.*?\d+) positional arguments? but (\d+) (?:was|were) given", _too_many_given),
    (TypeError, r"got an unexpected keyword argument '(\w+)'",
     lambda name: f"The function has nothing called {name} in its brackets. {CHECK_THE_SPELLING}"),

    (ValueError, r"^invalid literal for int\(\) with base 10: (['\"])(.*)\1$", lambda _, text: _int_of(text)),
    (ValueError, r"^could not convert string to float: (['\"])(.*)\1$", lambda _, text: _float_of(text)),
    (ValueError, r"^(?:too many|not enough) values to unpack",
     "The names on the left of = have to be as many as the values on the right. In a for line, each item has to hold that many."),
    (ValueError, r"not in list$", "That value isn't in the list. To check first, use in:  if value in my_list:"),
    (ValueError, r"^(?:max|min)\(\) (?:iterable argument|arg) is", "There is nothing in it, so there is no largest or smallest."),
    (ValueError, r"pure Python 3 wheel",
     "That library can't be installed in a browser. Part of it is written in another language, "
     "and nobody has made a version of it for the browser. It will need Python on a computer."),
    (ValueError, r"Can't fetch metadata",
     "No library of that name could be found. Check the spelling, and that this computer is online: "
     "the name to install can differ from the name to import."),

    (IndexError, r"out.of.(?:range|bounds)",
     "There is nothing at that place. Places are counted from 0, so in a list of 3 the last is [2]. [-1] is always the last."),
    (IndexError, r"^pop from empty", "The list is empty, so there is nothing to take out of it."),
    (KeyError, "", "That key isn't there. For a pandas table, check the column's exact name with "
                   "df.columns; for a dictionary, with d.keys()."),
    (Exception, r"^bad color",   # the turtle's
     "The turtle doesn't know that colour. Try a name such as 'teal' or 'orange', or a code such as "
     "'#2a7f62' from Colours in the Reference."),
    (Exception, r"^bad event type or keysym",
     "The turtle doesn't know a key of that name. The names of keys begin with a capital, as in 'Up', 'Left' and "
     "'Return', all but 'space'. A letter or a digit is its own name."),
    (ZeroDivisionError, "", "A number was divided by zero somewhere on this line."),
    (RecursionError, "", "A function went on calling itself and never stopped. It needs a case in which it returns without calling itself."),

    (ValueError, r"^Table '(.+)' already exists", lambda table:   # pandas's to_sql
     "The table is in the database already, perhaps from an earlier run. To put this one in its place, "
     'add if_exists="replace" inside the brackets of to_sql().'),
]
