// What there is to try in the intro's cell (firstcell.js): a name, the number
// to change, what to ask about it, and the code. Each opens with a picture
// its code drew (style/first/), so there is something to see before Python is
// ready. The words for a picture are for those who can't see it.

export const EXAMPLES = [
  {
    id: "walks", name: "Random walks", change: "40",
    ask: "What if there were more walkers?",
    shows: "Forty coloured paths, spreading out from the middle",
    code: `import random
import time
import turtle

walkers = 40

colours = ["orange", "gold", "navy", "teal"]
crowd = []
for number in range(walkers):
    walker = turtle.Turtle()
    walker.hideturtle()
    walker.pencolor(random.choice(colours))
    crowd.append(walker)

turtle.tracer(0)    # we say when to draw
for step in range(200):
    for walker in crowd:
        # Which way: east, north, west, south?
        way = random.choice([0, 90, 180, 270])
        walker.setheading(way)
        walker.forward(8)
    turtle.update()
    time.sleep(0.02)`,
  },
  {
    id: "marble", name: "Marble", change: "5",
    ask: "What if the marble bounced higher?",
    shows: "An orange marble falling between ledges",
    code: `import random
import turtle

bounce = 5

turtle.hideturtle()
turtle.pencolor("navy")
turtle.pensize(3)
turtle.tracer(0)

# For each ledge: how far across, how high.
ledges = []
for number in range(7):
    place = random.randint(-170, 90)
    ledges.append([place, -80 - 80 * number])
across = 0
sideways = 2
falling = 0

while True:
    falling = falling + 0.3    # ever faster
    across = across + sideways
    if abs(across) > 170:      # a wall
        sideways = -sideways

    # We fall with the marble, so what we see
    # is the ledges going up.
    turtle.clear()
    fall = falling
    for ledge in ledges:
        ledge[1] = ledge[1] + fall
        over = ledge[0] < across < ledge[0] + 80
        if over and 0 <= ledge[1] < fall:
            falling = -bounce
            sideways = random.uniform(-4, 4)
        if ledge[1] > 280:
            # Out of sight: use it again below.
            ledge[0] = random.randint(-170, 90)
            ledge[1] = ledge[1] - 560
        turtle.teleport(ledge[0], ledge[1])
        turtle.forward(80)
    turtle.teleport(across, 11)
    turtle.dot(18, "chocolate")
    turtle.update()`,
  },
  {
    id: "montyhall", name: "Three doors", change: "3",
    ask: "What if there were more doors?",
    shows: "Two bars: how many cars were won by staying, and by switching",
    code: `import random
import matplotlib.pyplot as plt

doors = 3

# How many cars would each choice win?
stay = 0
switch = 0
for game in range(1, 301):
    car = random.randint(1, doors)
    choice = random.randint(1, doors)
    # The host now opens doors with no car,
    # until yours and one more are shut.
    if choice == car:
        stay = stay + 1
    else:
        switch = switch + 1

    # Ten more games? Draw the chart again.
    if game % 10 == 0:
        plt.clf()
        plt.bar("Stay", stay, color="gold")
        plt.bar("Switch", switch, color="navy")
        plt.title(f"Cars won in {game} games")
        plt.pause(0.05)`,
  },
  {
    id: "collatz", name: "Collatz", change: "300",
    ask: "What if there were more numbers?",
    shows: "A tree of blue and orange branches, growing from one point",
    code: `import turtle

numbers = 300

turtle.hideturtle()
turtle.pensize(2)
turtle.tracer(20)
for start in range(2, numbers + 1):
    path = [start]
    while path[-1] != 1:
        number = path[-1]
        if number % 2 == 0:
            path.append(number // 2)
        else:
            path.append(number * 3 + 1)

    # Every path ends at 1, so begin at 1.
    turtle.teleport(0, -200)
    turtle.setheading(90)
    for number in reversed(path):
        if number % 2 == 0:
            turtle.pencolor("navy")
            turtle.left(15)
        else:
            turtle.pencolor("chocolate")
            turtle.right(35)
        turtle.forward(9)`,
  },
  {
    id: "rule30", name: "Rule 30", change: "60",
    ask: "What if there were more rows?",
    shows: "A triangle of blue dots, in a pattern that never settles",
    code: `import time
import turtle

rows = 60
size = 6

turtle.hideturtle()
turtle.penup()
turtle.tracer(0)    # we say when to draw
full = {0}    # one dot, in the middle
for row in range(rows):
    for place in full:
        turtle.goto(place * size, -row * size)
        turtle.dot(size, "navy")
    turtle.update()
    time.sleep(0.05)

    # For each place in the next row, look at
    # the three places above.
    below = set()
    for place in range(-row - 1, row + 2):
        left = place - 1 in full
        above = place in full
        right = place + 1 in full
        if left != (above or right):
            below.add(place)
    full = below`,
  },
  {
    id: "koch", name: "Snowflake", change: "3",
    ask: "What if every side changed once more?",
    shows: "A snowflake",
    code: `import turtle

times = 3

def side(length, times):
    if times == 0:
        turtle.forward(length)
    else:
        # One side becomes four.
        for turn in [60, -120, 60, 0]:
            side(length / 3, times - 1)
            turtle.left(turn)

turtle.color("navy", "lavender")
turtle.speed(0)    # the fastest
turtle.teleport(-150, 87)
turtle.begin_fill()
for corner in range(3):
    side(300, times)
    turtle.right(120)
turtle.end_fill()
turtle.hideturtle()`,
  },
  {
    id: "fibonacci", name: "Fibonacci", change: "8",
    ask: "What if there were more squares?",
    shows: "Squares, each larger than the last, with a spiral through them",
    code: `import turtle

squares = 8

turtle.speed(5)
before = 0
number = 1
for square in range(squares):
    size = number * 9
    turtle.pensize(1)
    turtle.pencolor("navy")
    for side in range(4):
        turtle.forward(size)
        turtle.left(90)

    # A quarter circle, corner to corner.
    turtle.pensize(4)
    turtle.pencolor("chocolate")
    turtle.circle(size, 90)

    # Add the last two to get the next.
    after = before + number
    before = number
    number = after
turtle.hideturtle()`,
  },
  {
    id: "sierpinski", name: "Sierpinski", change: "4000",
    ask: "What if there were more dots?",
    shows: "A triangle of orange dots, full of smaller triangles",
    code: `import random
import time
import turtle

dots = 4000
corners = [(0, 170), (-190, -150),
           (190, -150)]

turtle.hideturtle()
turtle.penup()
turtle.tracer(0)    # we say when to draw
across, up = 0, 0
for number in range(dots):
    # Choose a corner, and go halfway there.
    corner = random.choice(corners)
    across = (across + corner[0]) / 2
    up = (up + corner[1]) / 2
    turtle.goto(across, up)
    turtle.dot(3, "chocolate")
    if number % 20 == 0:
        turtle.update()
        time.sleep(0.01)`,
  },
  {
    id: "letter", name: "Letter", change: "300",
    ask: "What if the wheels stopped sooner?",
    shows: "The letter d, in blue dots",
    code: `import time
import turtle

moments = 300

# For each wheel: size, speed, first angle.
wheels = [
    [105, 2, 93], [76, -1, 250], [29, 1, 250],
    [29, -2, 26], [17, 5, 319], [15, -3, 241],
    [8, 4, 344], [7, -4, 194], [6, -5, 172],
    [5, 3, 80], [4, 9, 3], [3, 6, 113],
]
turtle.hideturtle()
turtle.penup()
turtle.tracer(0)    # we say when to draw
for moment in range(moments):
    # Each wheel rides on the one before.
    turtle.home()
    for size, speed, start in wheels:
        turtle.setheading(start + speed * moment)
        turtle.forward(size)
    turtle.dot(10, "navy")
    turtle.update()
    time.sleep(0.01)`,
  },
];
