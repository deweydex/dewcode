// What there is to try in the intro's cell (firstcell.js). For each: a name;
// about, what a student needs to know first, for someone who has never heard of
// it; the number to change, what to change it to, and what to ask about that; and
// the code, whose comments go on from about. Each opens with a picture its code
// drew (style/first/), so there is something to see before Python is ready. The
// words for a picture are for those who can't see it.
//
// The order goes by what there is to know: the first asks for nothing and is
// different at every run, the second has only numbers and loops, and the last
// is the longest. No two that look alike are side by side.

export const EXAMPLES = [
  {
    id: "walks", name: "Random walks", change: "40", to: "100",
    about: "Forty walkers start in the same place. At each step, every walker chooses by chance: north, south, east or west. Nobody has a plan. How far from the start will they get?",
    ask: "What would 100 walkers do?",
    shows: "Forty coloured paths, spreading out from the middle",
    code: `import random
import time
import turtle

walkers = 40

# Make the crowd. Each walker is a turtle with a
# pen, and they all start in the middle.
colours = ["orange", "gold", "navy", "teal"]
crowd = []
for number in range(walkers):
    walker = turtle.Turtle()
    walker.hideturtle()
    walker.pencolor(random.choice(colours))
    crowd.append(walker)

turtle.tracer(0)    # draw only at update()

# Everyone takes 200 steps.
for step in range(200):
    for walker in crowd:
        # 0 is east, 90 is north, 180 is west and
        # 270 is south. Choose one by chance.
        way = random.choice([0, 90, 180, 270])
        walker.setheading(way)
        walker.forward(8)
    turtle.update()     # show this step
    time.sleep(0.02)    # and wait a moment`,
  },
  {
    id: "fibonacci", name: "Fibonacci", change: "8", to: "10",
    about: "Begin with 1 and 1, and keep adding the last two numbers: 1, 1, 2, 3, 5, 8, 13, 21. Now draw a square for each number, as wide as the number says. Every new square fits exactly beside the others, and a curve from corner to corner makes a spiral.",
    ask: "What would ten squares look like?",
    shows: "Squares, each as wide as the last two together, with a spiral through them",
    code: `import turtle

squares = 8

turtle.speed(5)

# Two numbers to remember: the one we are at,
# and the one before.
before = 0
number = 1
for square in range(squares):
    # Draw a square for this number, 9 times as
    # large, so the first is big enough to see.
    size = number * 9
    turtle.pensize(1)
    turtle.pencolor("navy")
    for side in range(4):
        turtle.forward(size)
        turtle.left(90)

    # Draw a quarter of a circle inside, from one
    # corner to the opposite one. The next square
    # starts there.
    turtle.pensize(4)
    turtle.pencolor("chocolate")
    turtle.circle(size, 90)

    # Add the last two numbers to get the next:
    # 1 + 1 is 2, 1 + 2 is 3, 2 + 3 is 5.
    after = before + number
    before = number
    number = after
turtle.hideturtle()`,
  },
  {
    id: "montyhall", name: "Three doors", change: "3", to: "10",
    about: "In a game on television, a car is hidden behind one of three doors. Open the right door, and the car is yours. You choose a door. Before you open yours, the host opens another, with no car behind, and asks: will you stay with your door, or switch to the last one? Does the choice matter?",
    ask: "What if there were 10 doors, and the host opened 8?",
    shows: "Two bars, cars won by staying and by switching: switching wins about twice as many",
    code: `import random
import matplotlib.pyplot as plt

doors = 3

# How many cars do we win if we always stay with
# our door? And how many if we always switch?
stay = 0
switch = 0

# Play the game 300 times.
for game in range(1, 301):
    # The car goes behind one of the doors. Then
    # we choose a door. Both are by chance.
    car = random.randint(1, doors)
    choice = random.randint(1, doors)

    # The host knows where the car is, and opens
    # all the doors but two: ours, and one other.
    # The car is behind one of the two. So if our
    # choice was wrong, switching wins the car.
    if choice == car:
        stay = stay + 1
    else:
        switch = switch + 1

    # After every ten games, draw the two bars.
    if game % 10 == 0:
        plt.clf()
        plt.bar("Stay", stay, color="gold")
        plt.bar("Switch", switch, color="navy")
        plt.title(f"Cars won in {game} games")
        plt.pause(0.05)`,
  },
  {
    id: "sierpinski", name: "Sierpinski", change: "4000", to: "400",
    about: "Put a dot inside a triangle. Choose one of the three corners by chance, go halfway there, and put another dot. Then choose a corner again, and go on, 4,000 times. With so much chance, would you expect a pattern?",
    ask: "Can you see the pattern with only 400 dots?",
    shows: "A triangle made of three smaller triangles, each made of three smaller ones",
    code: `import random
import time
import turtle

dots = 4000

# The three corners. For each: how far across,
# and how far up.
corners = [(0, 170), (-190, -150), (190, -150)]

turtle.hideturtle()
turtle.penup()
turtle.tracer(0)    # draw only at update()

# Begin in the middle.
across = 0
up = 0
for number in range(dots):
    # Choose a corner, and go halfway there from
    # where we are.
    corner = random.choice(corners)
    across = (across + corner[0]) / 2
    up = (up + corner[1]) / 2
    turtle.goto(across, up)
    turtle.dot(3, "chocolate")

    # After every 20 dots, show them.
    if number % 20 == 0:
        turtle.update()
        time.sleep(0.01)`,
  },
  {
    id: "collatz", name: "Collatz", change: "300", to: "1000",
    about: "Choose any number. If the number is even, divide by 2. If the number is odd, multiply by 3 and add 1. Do the same with the answer, again and again. Every number anyone has tried comes down to 1 in the end, and nobody knows if every number does. Here are the paths of 300 numbers, growing up from 1.",
    ask: "What would the paths of 1000 numbers look like?",
    shows: "A curving tree of blue and orange lines, growing up from one stem",
    code: `import time
import turtle

numbers = 300

turtle.hideturtle()
turtle.pensize(2)
turtle.tracer(0)    # draw only at update()

# Where each number is in the picture, and which
# way its line points. Number 1 is at the bottom,
# and points up and to the right (90 is up).
places = {1: [(0, -200), 55]}

for start in range(2, numbers + 1):
    # Follow the rule, until we meet a number we
    # have drawn before.
    path = []
    number = start
    while number not in places:
        path.append(number)
        if number % 2 == 0:    # even
            number = number // 2
        else:                  # odd
            number = number * 3 + 1

    # Go to where we met, and draw the path from
    # there, back to the number we started with.
    place, way = places[number]
    turtle.teleport(place[0], place[1])
    turtle.setheading(way)
    for number in reversed(path):
        if number % 2 == 0:
            # Even: a blue step, a little left.
            turtle.pencolor("navy")
            turtle.left(15)
        else:
            # Odd: an orange step, to the right.
            turtle.pencolor("chocolate")
            turtle.right(35)
        turtle.forward(9)
        way = turtle.heading()
        place = turtle.position()
        places[number] = [place, way]
    turtle.update()
    time.sleep(0.01)`,
  },
  {
    id: "letter", name: "Letter", change: "300", to: "150",
    about: "Imagine a turning wheel, with a second wheel riding on the edge of the first, and a third on the edge of the second. Here are twelve, each turning at its own steady speed. Put a pen on the edge of the last one, and the wheels can write. The code never says which letter.",
    ask: "What if the wheels stopped halfway?",
    shows: "The letter d, in handwriting",
    code: `import time
import turtle

moments = 300

# The twelve wheels. For each: how large, how
# fast (below zero turns the other way), and the
# angle to begin at.
wheels = [
    [105, 2, 93], [76, -1, 250], [29, 1, 250],
    [29, -2, 26], [17, 5, 319], [15, -3, 241],
    [8, 4, 344], [7, -4, 194], [6, -5, 172],
    [5, 3, 80], [4, 9, 3], [3, 6, 113],
]
turtle.hideturtle()
turtle.penup()
turtle.tracer(0)    # draw only at update()

for moment in range(moments):
    # Start in the middle of the first wheel. Go
    # to the edge, where the second wheel is. Go
    # to the edge of the second, and so on.
    turtle.home()
    for size, speed, start in wheels:
        turtle.setheading(start + speed * moment)
        turtle.forward(size)

    # Now we are where the pen is. Leave a dot.
    turtle.dot(10, "navy")
    turtle.update()
    time.sleep(0.01)`,
  },
  {
    id: "koch", name: "Snowflake", change: "3", to: "0",
    about: "Begin with a triangle. Divide each side into three equal parts, and build a smaller triangle on the middle part. Now there are more sides, so do the same to every one of them. Here is the picture after 3 times. What would happen to the edge if we never stopped?",
    ask: "How did the snowflake begin?",
    shows: "A snowflake with six points, and smaller points on each",
    code: `import turtle

times = 3

# How to draw one side. With no times left, a
# side is one straight line. With some left, four
# shorter sides take its place, like this: _/\\_
# Each of the four is drawn in the same way, so
# side() uses side().
def side(length, times):
    if times == 0:
        turtle.forward(length)
    else:
        # The turn after each of the four: left,
        # back to the right, left, and none.
        for turn in [60, -120, 60, 0]:
            side(length / 3, times - 1)
            turtle.left(turn)

turtle.color("navy", "lavender")
turtle.speed(0)    # the fastest
turtle.teleport(-150, -87)

# The triangle we begin with has three sides. The
# first goes up from the left corner.
turtle.left(60)
turtle.begin_fill()
for corner in range(3):
    side(300, times)
    turtle.right(120)
turtle.end_fill()
turtle.hideturtle()`,
  },
  {
    id: "rule30", name: "Rule 30", change: "60", to: "100",
    about: "Begin with one dot. Each new row is made from the row above, by one small rule, the same for every place. Nothing is left to chance: run the code twice, and both pictures are the same. And yet, one side looks wild. Can you find a pattern there?",
    ask: "What comes further down?",
    shows: "A triangle of dots, tidy on the left and wild on the right",
    code: `import time
import turtle

rows = 60

size = 6    # of a dot
turtle.hideturtle()
turtle.penup()
turtle.tracer(0)    # draw only at update()

# Which places in this row have a dot? We begin
# with one, in the middle.
full = {0}
for row in range(rows):
    for place in full:
        turtle.goto(place * size, -row * size)
        turtle.dot(size, "navy")
    turtle.update()
    time.sleep(0.05)

    # Now make the row below. For each place in
    # it, look at the three places above.
    below = set()
    for place in range(-row - 1, row + 2):
        left = place - 1 in full
        middle = place in full
        right = place + 1 in full

        # The rule asks two questions. Is there a
        # dot on the left? Is there one in the
        # middle or on the right? If only one of
        # the answers is yes, a dot goes here.
        if left != (middle or right):
            below.add(place)
    full = below`,
  },
  {
    id: "marble", name: "Marble", change: "5", to: "8",
    about: "A marble falls for ever, and bounces off every ledge in the way. Nobody planned where the ledges are: the code chooses each place by chance. We fall beside the marble, so the ledges seem to rise past us. Press Stop when you have seen enough.",
    ask: "What if the marble bounced higher?",
    shows: "An orange marble falling between ledges",
    code: `import random
import turtle

bounce = 5

turtle.hideturtle()
turtle.pencolor("navy")
turtle.pensize(3)
turtle.tracer(0)    # draw only at update()

# Seven ledges, one under another. For each: how
# far across, by chance, and how high.
ledges = []
for number in range(7):
    place = random.randint(-170, 90)
    ledges.append([place, -80 - 80 * number])

# The marble: how far across, how fast sideways,
# and how fast down.
across = 0
sideways = 2
falling = 0

while True:    # for ever, until you press Stop
    # Things fall faster and faster.
    falling = falling + 0.3
    across = across + sideways
    if abs(across) > 170:    # too far: turn back
        sideways = -sideways

    # The marble stays at the same height in the
    # picture, and the ledges go up.
    turtle.clear()
    fall = falling
    for ledge in ledges:
        ledge[1] = ledge[1] + fall

        # Has the marble landed on this one? Then
        # bounce, and go off sideways by chance.
        over = ledge[0] < across < ledge[0] + 80
        if over and 0 <= ledge[1] < fall:
            falling = -bounce
            sideways = random.uniform(-4, 4)

        # Has this ledge gone out at the top?
        # Then use it again, further down.
        if ledge[1] > 280:
            ledge[0] = random.randint(-170, 90)
            ledge[1] = ledge[1] - 560

        turtle.teleport(ledge[0], ledge[1])
        turtle.forward(80)

    turtle.teleport(across, 11)
    turtle.dot(18, "chocolate")
    turtle.update()`,
  },
];
