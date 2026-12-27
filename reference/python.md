# Python

The words and patterns a first Python course uses most. Each example runs on its own. Press **Insert** to put one in your cell, then change it.

## Showing and asking

### print()
Shows values under the cell. Commas put a space between them.
```python
name = "Aoife"
print("Hello", name)
```

### f-strings
An f-string is text with `f` before the quote mark. Anything in `{curly brackets}` is worked out and put into the text.
```python
name = "Aoife"
age = 15
print(f"{name} is {age} years old.")
```

### Rounding in an f-string
`:.2f` after a value shows it with two decimal places.
```python
price = 3.14159
print(f"That costs €{price:.2f}")
```

### input()
Waits for you to type an answer under the cell. The answer is always text, so turn it into a number with `int()` or `float()` before doing sums.
```python norun
age = int(input("How old are you? "))
print(f"Next year you'll be {age + 1}.")
```

### A lot to show
Would you like to see your code and its output side by side? Open the cell's **⋯** and choose **Show output on the Canvas**. Everything the cell shows is then on the right, and long text and tables scroll there. Errors stay under the code.
```python
for number in range(1, 101):
    print(number, number * number)
```

## Names and types

### Making a name
`=` gives a value a name. A name can hold letters, digits and `_`, and can't start with a digit.
```python
score = 0
score = score + 10
print(score)
```

### The main types
`int` is a whole number, `float` a number with a decimal point, `str` text, and `bool` is `True` or `False`.
```python
count = 3          # int
height = 1.62      # float
city = "Cork"      # str
raining = True     # bool
print(type(height))
```

### Changing type
`int()`, `float()`, `str()` and `bool()` make a value of that type from another.
```python
text = "42"
number = int(text)
print(number + 1)
print(str(number) + "!")
```

## Maths

### Arithmetic
`/` always gives a float. `//` divides and drops the remainder; `%` gives only the remainder; `**` is "to the power of".
```python
print(7 + 2, 7 - 2, 7 * 2, 7 / 2)
print(7 // 2, 7 % 2, 7 ** 2)
```

### round(), abs(), min(), max(), sum()
Built-in helpers for numbers.
```python
print(round(3.14159, 2))
print(abs(-5))
print(min(4, 9, 2), max(4, 9, 2))
print(sum([10, 20, 30]))
```

### The math library
`import math` gives square roots, π and more.
```python
import math

print(math.sqrt(16))
print(math.pi)
print(math.floor(2.7), math.ceil(2.1))
```

### Random numbers
`random.randint(a, b)` picks a whole number from a to b, both included. `random.choice()` picks one item from a list.
```python
import random

print(random.randint(1, 6))
print(random.choice(["rock", "paper", "scissors"]))
```

## Text

### Length, capitals and spaces
`len()` counts the characters. `.upper()`, `.lower()` and `.strip()` give a new piece of text; the original doesn't change.
```python
word = "  Hello  "
print(len(word))
print(word.strip().upper())
```

### Finding and replacing
`in` checks whether one piece of text is inside another. `.replace()` swaps one piece for another.
```python
sentence = "I like cats"
print("cats" in sentence)
print(sentence.replace("cats", "dogs"))
```

### Splitting and joining
`.split()` breaks text into a list of words; `.join()` puts a list back together.
```python
words = "red,green,blue".split(",")
print(words)
print(" and ".join(words))
```

### Slicing
`text[start:stop]` takes part of the text. Counting starts at 0, and the stop position isn't included.
```python
word = "Python"
print(word[0])
print(word[0:3])
print(word[-1])
```

## Decisions

### if, elif, else
Runs a block only when its condition is true. The block is the indented lines under the colon.
```python
mark = 72
if mark >= 85:
    print("Distinction")
elif mark >= 40:
    print("Pass")
else:
    print("Try again")
```

### Comparing
`==` asks "equal?" (one `=` would give a name instead). `!=` is "not equal"; `<`, `<=`, `>` and `>=` compare sizes.
```python
x = 5
print(x == 5, x != 5, x < 10, x >= 7)
```

### and, or, not
Join conditions together.
```python
age = 16
has_ticket = True
if age >= 12 and has_ticket:
    print("Come in")
print(not has_ticket)
```

## Loops

### for with range()
`range(5)` counts 0, 1, 2, 3, 4. `range(1, 11)` counts 1 to 10.
```python
for i in range(1, 6):
    print(i, i * i)
```

### for over a list
Takes each item of the list in turn.
```python
for fruit in ["apple", "banana", "cherry"]:
    print(fruit.upper())
```

### while
Repeats while its condition is true. Make sure something inside the loop changes, or it never stops (press **Stop** if it doesn't).
```python
count = 3
while count > 0:
    print(count)
    count = count - 1
print("Lift off!")
```

### break and continue
`break` leaves the loop; `continue` skips to the next turn.
```python
for n in range(10):
    if n == 3:
        continue
    if n == 6:
        break
    print(n)
```

### enumerate()
Gives each item with its position.
```python
for position, name in enumerate(["Ann", "Ben", "Cara"], start=1):
    print(position, name)
```

## Lists

### Making and reading a list
A list keeps values in order, inside square brackets. `[0]` is the first item and `[-1]` the last.
```python
colours = ["red", "green", "blue"]
print(colours[0], colours[-1], len(colours))
```

### Changing a list
`.append()` adds to the end, `.insert()` at a position, `.remove()` takes out a value, `.pop()` takes out the last item and gives it back.
```python
items = ["a", "b"]
items.append("c")
items.insert(0, "start")
items.remove("b")
last = items.pop()
print(items, last)
```

### Sorting
`sorted()` gives a new sorted list; `.sort()` sorts the list itself.
```python
scores = [40, 85, 62]
print(sorted(scores))
print(sorted(scores, reverse=True))
```

### Making a list from a list
A list comprehension builds a new list from an old one in a single line.
```python
numbers = [1, 2, 3, 4, 5]
squares = [n * n for n in numbers]
evens = [n for n in numbers if n % 2 == 0]
print(squares, evens)
```

## Dictionaries

### Making and reading a dictionary
A dictionary links keys to values, like words to their meanings.
```python
ages = {"Ann": 15, "Ben": 16}
print(ages["Ann"])
print(ages.get("Cara", "not listed"))
```

### Changing a dictionary
Give a key a value to add it or change it; `del` takes it out.
```python
ages = {"Ann": 15}
ages["Ben"] = 16
ages["Ann"] = 16
del ages["Ben"]
print(ages)
```

### Looping over a dictionary
`.items()` gives each key with its value.
```python
ages = {"Ann": 15, "Ben": 16}
for name, age in ages.items():
    print(f"{name} is {age}")
```

## Functions

### def and return
A function is a named block of code you can run again and again. `return` gives a value back.
```python
def area(width, height):
    return width * height

print(area(3, 4))
```

### Default values
An argument with `=` has a value to use when none is given.
```python
def greet(name, greeting="Hello"):
    return f"{greeting}, {name}!"

print(greet("Ann"))
print(greet("Ben", "Dia duit"))
```

### Explaining a function
A docstring, the text in triple quotes on the first line, says what the function does. `help()` shows it.
```python
def double(n):
    """Give back twice n."""
    return 2 * n

help(double)
```

## Errors

### try and except
Runs the `try` block, and if a particular error happens, runs the `except` block instead of stopping.
```python
text = "twelve"
try:
    number = int(text)
except ValueError:
    number = 0
    print(f"{text!r} isn't a number, so I used 0.")
print(number)
```

### Common errors
**NameError:** a name hasn't been made yet, or it's misspelt. **TypeError:** two values of the wrong types, like adding text to a number. **IndexError:** a position past the end of a list. **KeyError:** a key a dictionary doesn't have. **SyntaxError:** Python couldn't read the line; look for a missing bracket, quote mark or colon.
```python
try:
    print("Age: " + 15)
except TypeError as error:
    print("TypeError:", error)
```

### Seeing what code did, line by line
Run the cell, then press **Step through** under it. The arrows go a line forward or back, and under the code is what each name held at that line. After an error, **Step back from here** begins at the line that failed.
```python
numbers = [3, 8, 5]
biggest = numbers[0]
for number in numbers:
    if number > biggest:
        biggest = number
print(biggest)
```

## Files

### Writing a file
`open(name, "w")` makes a file, or empties one that exists. `with` closes it when the block ends.
```python
with open("notes.txt", "w") as f:
    f.write("first line\n")
    f.write("second line\n")
```

### Reading a file
`"r"` reads. Looping over the file gives one line at a time.
```python
with open("notes.txt", "w") as f:
    f.write("first line\nsecond line\n")

with open("notes.txt") as f:
    for line in f:
        print(line.strip())
```

### Modules: using your own .py file
A `.py` file beside the notebook is a module: `import helper` reads `helper.py`, and `helper.double()` uses what is in it. Python reads the file once, at its first import. After you change the file, choose **Restart Python** and import it again.
```python
with open("helper.py", "w") as f:
    f.write("def double(n):\n    return 2 * n\n")

import helper
print(helper.double(21))
```

## Paths

### Where code runs
Code runs in its notebook's folder, which the line above the notebook's title shows. A file name on its own, like `marks.csv`, means a file in that folder.
```python
import os
print(os.getcwd())
print(os.listdir())
```

### A folder inside
`data/marks.csv` means the folder `data`, beside the notebook, then `marks.csv` in it. A `/` goes between each folder and the next.
```python
import os
os.makedirs("data", exist_ok=True)
with open("data/marks.csv", "w") as f:
    f.write("name,mark\nAoife,71\n")
print(open("data/marks.csv").read())
```

### The folder above
`..` means the folder that holds this one, so `../marks.csv` is a file in the folder above the notebook's. `../../` climbs two.
```python
import os
here = os.getcwd()
print("This folder:", here)
print("The one above:", os.path.dirname(here))
```

### A full path
A path starting `/work/` begins at the top of My work, whichever folder the code runs in. It works in dewcode, but not once the folder is downloaded and opened somewhere else. A path from the notebook's folder, like `data/marks.csv`, works in both places.
```python
import os
print(os.path.abspath("data/marks.csv"))
```

### Finding a path without typing it
In the column, right-click a file and choose **Copy path**, or drag the file into a cell. Inside quotes, start typing and choose from the folders and files that are there. To list them in code, use `pathlib`.
```python
from pathlib import Path
for p in sorted(Path(".").iterdir()):
    print(p.name + ("/" if p.is_dir() else ""))
```

## Tables with pandas

### Making a table
pandas keeps data in a table called a DataFrame. Each column has a name.
```python
import pandas as pd

pets = pd.DataFrame({"name": ["Rex", "Tom", "Bo"], "kind": ["dog", "cat", "dog"], "age": [3, 5, 2]})
pets
```

### Reading a CSV file
A CSV file is a table saved as text, with commas between the columns.
```python
import pandas as pd

with open("pets.csv", "w") as f:
    f.write("name,age\nRex,3\nTom,5\n")
pets = pd.read_csv("pets.csv")
pets.head()
```

### Columns, rows and questions
`df["column"]` picks a column. A condition in the square brackets keeps only the rows where it's true.
```python
import pandas as pd

pets = pd.DataFrame({"name": ["Rex", "Tom", "Bo"], "kind": ["dog", "cat", "dog"], "age": [3, 5, 2]})
print(pets["age"].mean())
pets[pets["kind"] == "dog"]
```

### Groups and sorting
`.groupby()` puts rows into groups and sums each one up; `.sort_values()` sorts the rows.
```python
import pandas as pd

pets = pd.DataFrame({"kind": ["dog", "cat", "dog"], "age": [3, 5, 2]})
print(pets.groupby("kind")["age"].mean())
pets.sort_values("age", ascending=False)
```

## Drawing with a turtle

A turtle walks where your code tells it to, and its pen leaves a line behind. The drawing appears in the **Canvas**, on the right. This is the `turtle` that comes with Python, so the same code draws the same picture on any computer. The numbers along its edges count the turtle's steps. To look closer, press **+** or hold Ctrl and turn the mouse's wheel, and drag to move around.

### A shape
`forward()` walks and `left()` turns, in degrees. A square turns four times by 90. What would you change for a triangle?
```python
import turtle

for side in range(4):
    turtle.forward(100)
    turtle.left(90)
```

### Colour and a wider pen
`color()` takes a name such as `"teal"` or a code such as `"#2a7f62"`, and `pensize()` makes the line wider.
```python
import turtle

turtle.color("teal")
turtle.pensize(6)
turtle.circle(80)
```

### A filled shape
The turtle fills what it draws between `begin_fill()` and `end_fill()`. With two colours, the first is for the line and the second is for the inside.
```python
import turtle

turtle.color("orangered", "gold")
turtle.begin_fill()
for point in range(5):
    turtle.forward(180)
    turtle.right(144)
turtle.end_fill()
```

### Moving without a line
`penup()` lifts the pen and `pendown()` puts it back. `goto()` walks to a place: the middle is `0, 0`, more `x` is to the right, and more `y` is up.
```python
import turtle

for x in range(-100, 101, 50):
    turtle.penup()
    turtle.goto(x, 0)
    turtle.pendown()
    turtle.circle(20)
```

### Dots and words
`dot()` leaves a round dot, and `write()` writes words where the turtle is.
```python
import turtle

turtle.hideturtle()
turtle.dot(40, "gold")
turtle.penup()
turtle.goto(0, 40)
turtle.write("The sun", align="center", font=("Arial", 16, "bold"))
```

### How fast to draw
`speed()` goes from 1, slow, to 10, fast. With `speed(0)` the turtle doesn't walk, and each line appears whole. **Skip to the end**, under the Canvas, shows the drawing without the wait.
```python
import turtle

turtle.speed(10)
for step in range(60):
    turtle.forward(step * 3)
    turtle.left(91)
```

### Choosing the numbers
`setworldcoordinates()` chooses the numbers the canvas goes from and to: left, bottom, right, top. Here `x` goes from 0 to 360, and `y` from -1 to 1. What would `math.cos` draw?
```python
import math
import turtle

turtle.setworldcoordinates(0, -1, 360, 1)
for angle in range(0, 361, 5):
    turtle.goto(angle, math.sin(math.radians(angle)))
```

### More than one turtle
`turtle.Turtle()` makes another turtle, with a pen of its own.
```python
import turtle

ann = turtle.Turtle()
ben = turtle.Turtle()
ann.color("royalblue")
ben.color("tomato")
for step in range(36):
    ann.forward(10)
    ann.left(10)
    ben.forward(10)
    ben.right(10)
```

### Keys
`onkeypress()` runs a function each time you press a key: first the function's name, without brackets, and then the key's. `listen()` starts to listen, and `done()` keeps the code running until you press **Stop**. Which other keys could you use? `"space"`, `"Return"` and letters all work.
```python norun
import turtle

def walk():
    turtle.forward(20)

def turn():
    turtle.left(30)

turtle.onkeypress(walk, "Up")
turtle.onkeypress(turn, "Left")
turtle.listen()
turtle.done()
```

### Clicks
`onscreenclick()` runs a function each time you click the drawing, and gives it the place you clicked.
```python norun
import turtle

def leave_a_dot(x, y):
    turtle.goto(x, y)
    turtle.dot(20, "tomato")

turtle.onscreenclick(leave_a_dot)
turtle.done()
```

### An animation
`tracer(0)` has the turtle draw out of sight, and `update()` shows what there is. `ontimer()` runs a function after a wait, in thousandths of a second. Here the function asks for itself again, so the square goes on turning.
```python norun
import turtle

turtle.tracer(0)
turtle.hideturtle()

def draw_the_next_square():
    turtle.clear()
    for side in range(4):
        turtle.forward(100)
        turtle.left(90)
    turtle.left(3)
    turtle.update()
    turtle.ontimer(draw_the_next_square, 40)

draw_the_next_square()
turtle.done()
```

## Charts with matplotlib

### A line chart
`plt.plot()` joins points with a line. The chart appears when the cell ends. For a closer look, press **Show on the Canvas** under it, and zoom in with **+**.
```python
import matplotlib.pyplot as plt

days = [1, 2, 3, 4, 5]
temperature = [12, 14, 11, 15, 17]
plt.plot(days, temperature, marker="o")
plt.title("Temperature this week")
plt.xlabel("Day")
plt.ylabel("°C")
```

### A bar chart
`plt.bar()` draws one bar for each label.
```python
import matplotlib.pyplot as plt

plt.bar(["Walk", "Bus", "Car"], [12, 7, 5], color="#2a7f62")
plt.title("How we get to school")
```

### A chart that changes
`plt.pause()` shows the chart as it is now, waits a moment, and then your code goes on. The chart plays in the **Canvas**, on the right, and the last picture stays under the cell. Here a coin is tossed 50 times. Where do you think the line will end?
```python
import random
import matplotlib.pyplot as plt

heads = 0
shares = []
for toss in range(1, 51):
    heads = heads + random.choice([0, 1])
    shares.append(heads / toss)
    plt.clf()                          # clear the last chart
    plt.plot(shares)
    plt.ylim(0, 1)
    plt.title(f"Heads after {toss} tosses")
    plt.pause(0.05)
```

### Colours
A colour can be a name like `"teal"` or a hex code like `"#2a7f62"`. Pick one below and press **Insert**.

::colour-picker
