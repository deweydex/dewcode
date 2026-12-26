// What there is to try in the intro's cell (firstcell.js). For each: a name;
// about, what it is for and how the code goes about it, in paragraphs, for
// someone who has never written code or heard of the problem; the number to
// change, what to change it to, and what to ask about that; and the code. Each
// opens with a picture its code drew (style/first/), so there is something to
// see before Python is ready. The words for a picture are for those who can't
// see it.
//
// A comment is one line, however long: the page folds a line that doesn't fit.
// The first shows the most for the least reading, and no two that look alike
// are side by side.

// Said with every program that draws with a turtle, since any of them may be the
// first that someone opens.
const TURTLE = "The code draws with a turtle. That is Python's name for a pen that you steer: forward(50) walks 50 steps, left(90) turns left, and the pen leaves a line behind.";

// All there is to know first about one of them, in paragraphs.
export const premise = ({ about, code }) => (code.includes("import turtle") ? [...about, TURTLE] : about);

export const EXAMPLES = [
  {
    id: "letter", name: "Letter", change: "12", to: "3",
    about: [
      "Can wheels write? Picture a turning wheel, with a smaller wheel on its edge, and a smaller one on the edge of that. Each turns at its own steady speed. Now fix a pen to the last wheel, and let them all go.",
      "One wheel can only draw a circle. Two draw loops. With twelve, and the right sizes and speeds, the pen writes a letter by hand. Nothing in the code says which letter it is: there are only wheels.",
      "This is more than a trick. Phones and computers use the same idea to store music and photographs: anything with a shape can be made by adding circles together.",
    ],
    ask: "How well can only 3 wheels write?",
    shows: "The letter d, in handwriting",
    code: `import time
import turtle

wheels = 12

# Each wheel has a size, a speed and an angle to begin.
machine = [
    [108, 2, 93], [78, -1, 250], [30, 1, 250],
    [30, -2, 26], [18, 5, 319], [15, -3, 241],
    [8, 4, 344], [7, -4, 194], [6, -5, 172],
    [5, 3, 80], [4, 9, 3], [3, 6, 113],
]

# Wait for update() before showing anything.
turtle.tracer(0)

# We need two turtles. One draws the wheels.
drawer = turtle.Turtle()
drawer.hideturtle()
drawer.pencolor("sandybrown")

# The other one writes.
writer = turtle.Turtle()
writer.hideturtle()
writer.penup()
writer.pensize(9)
writer.pencolor("navy")

for moment in range(600):
    # Rub out the wheels, and go back to the middle.
    drawer.clear()
    drawer.penup()
    drawer.home()
    drawer.pendown()

    for size, speed, start in machine[:wheels]:
        # Turn it a little further than last time.
        drawer.setheading(start + speed * moment / 2)

        # Go from the middle of this wheel to its edge.
        drawer.forward(size)

        # Go once round the wheel, back to the same place.
        drawer.left(90)
        drawer.circle(size)

    # That was the last wheel. The writer goes there too.
    writer.goto(drawer.position())
    writer.pendown()
    turtle.update()
    time.sleep(0.02)

# The letter is written, so put the wheels away.
drawer.clear()
turtle.update()`,
  },
  {
    id: "sunflower", name: "Sunflower", change: "137.5", to: "137",
    about: [
      "A sunflower has to fit hundreds of seeds into one round head, with no gaps and no crowding. It can't plan ahead or measure anything. All it does is grow one seed at a time, and turn a little before the next.",
      "So how far should it turn? If it turned a quarter of the way round each time, the seeds would stand in four straight lines, with empty space between them. Most angles leave gaps like that.",
      "Real sunflowers turn about 137.5 degrees, and the seeds fill the head evenly. The code does the same: from the middle, turn, go outwards, leave a seed. Then change the angle by half a degree, and see how much that half matters.",
    ],
    ask: "Is half a degree less just as good?",
    shows: "A round head of brown and golden seeds, evenly spread, in curving lines",
    code: `import time
import turtle

turn = 137.5

# Hide the turtle, and lift its pen: we only want dots.
turtle.hideturtle()
turtle.penup()

# Wait for update() before showing anything.
turtle.tracer(0)

for seed in range(500):
    # Every seed starts from the middle of the flower.
    turtle.home()

    # Seed 1 turns once, seed 2 turns twice, and so on.
    turtle.left(seed * turn)

    # Later seeds go further out. (** 0.5 is a square root.)
    turtle.forward(12 * seed ** 0.5)

    # The seeds in the middle are brown, the rest golden.
    if seed < 150:
        turtle.dot(13, "saddlebrown")
    else:
        turtle.dot(17, "goldenrod")

    # Show the new seed, and wait a moment.
    turtle.update()
    time.sleep(0.03)`,
  },
  {
    id: "tables", name: "Times tables", change: "2", to: "3",
    about: [
      "You know the two times table: 1 becomes 2, 2 becomes 4, 3 becomes 6. What does it look like, if you draw it?",
      "Imagine a clock with 200 hours instead of 12. For each number, draw a straight line to its answer: from 1 to 2, from 2 to 4, from 3 to 6. After 200 the clock goes round again, as 13 o'clock is 1 o'clock.",
      "Every line is straight, but together they make a curve that nobody drew: a heart. Look for one very like it in a cup of tea, when light shines in from the side. Every other table has a shape of its own.",
    ],
    ask: "What shape is hiding in the 3 times table?",
    shows: "Two hundred straight lines in a circle, with the shape of a heart among them",
    code: `import time
import turtle

table = 2

turtle.hideturtle()
turtle.pencolor("navy")

# Wait for update() before showing anything.
turtle.tracer(0)

# Go to a number on the clock, and say where that is.
def go_to_number(number):
    turtle.penup()
    turtle.home()
    turtle.left(number * 360 / 200)
    turtle.forward(265)
    turtle.pendown()
    return turtle.position()

for number in range(200):
    # Find the answer, and remember the place.
    answer = go_to_number(number * table)

    # Go to the number itself, and draw a line across.
    go_to_number(number)
    turtle.goto(answer)

    # Show the new line, and wait a moment.
    turtle.update()
    time.sleep(0.07)`,
  },
  {
    id: "montyhall", name: "Three doors", change: "3", to: "10",
    about: [
      "You are in a television game. There are three doors. Behind one is a car, and behind the others there is nothing. You choose a door, but before you open it, the host opens one of the others and shows you there is no car there.",
      "Now the host asks: do you want to stay with your door, or switch to the last one? Two doors are left, so most people say it makes no difference. When a magazine printed the right answer in 1990, thousands of readers wrote in to say it was wrong.",
      "You don't have to trust anyone. The code plays the game 300 times, and counts the cars won by staying and the cars won by switching. Watch the bars grow.",
    ],
    ask: "What if there were 10 doors, and the host opened 8?",
    shows: "Two bars, cars won by staying and by switching: switching wins about twice as many",
    code: `import random
import matplotlib.pyplot as plt

doors = 3

# Nobody has won a car yet.
stay = 0
switch = 0

for game in range(1, 301):
    # Hide the car, and choose a door, both by chance.
    car = random.randint(1, doors)
    choice = random.randint(1, doors)

    if choice == car:
        # We had the right door, so staying wins.
        stay = stay + 1
    else:
        # We were wrong, so the last door has the car.
        switch = switch + 1

    # After every three games, draw the bars again.
    if game % 3 == 0:
        plt.clf()
        plt.bar("Stay", stay, color="gold")
        plt.bar("Switch", switch, color="navy")
        plt.title(f"Cars won in {game} games")
        plt.pause(0.1)`,
  },
  {
    id: "collatz", name: "Collatz", change: "30", to: "60",
    about: [
      "Think of a number. If it is even, halve it. If it is odd, multiply by 3 and add 1. Then do the same to the answer, again and again. From 3 you get 10, 5, 16, 8, 4, 2, 1.",
      "Every number anyone has tried comes down to 1 in the end. But will every number? Nobody knows. A child can follow the rule, and mathematicians have been stuck on the question since 1937.",
      "Here the numbers stand in a row, with 1 on the left. Each step is a jump: orange over the top when the number grows, blue underneath when it is halved. Some small numbers jump a very long way before they come home.",
    ],
    ask: "What if we start from 60 numbers?",
    shows: "Half circles growing from the left, orange above a line and blue below, the largest leaving the page",
    code: `import turtle

numbers = 30

# A page 720 wide, so that 1 is at its left edge.
turtle.setup(720, 560)
turtle.hideturtle()
turtle.pensize(2)

# Draw as fast as you can.
turtle.speed(0)

for start in range(2, numbers + 1):
    # Stand on this number. Each number is 7 steps wide.
    number = start
    turtle.teleport(-365 + 7 * number, 0)

    # Follow the rule until we come to 1.
    while number != 1:
        if number % 2 == 0:
            # Even: halve it. Face down, to jump back.
            answer = number // 2
            turtle.pencolor("navy")
            turtle.setheading(270)
        else:
            # Odd: times 3, add 1. Face up, to jump ahead.
            answer = number * 3 + 1
            turtle.pencolor("chocolate")
            turtle.setheading(90)

        # A jump is half a circle (180 of its 360 degrees).
        jump = 7 * abs(answer - number)
        turtle.circle(-jump / 2, 180)
        number = answer`,
  },
  {
    id: "fibonacci", name: "Fibonacci", change: "8", to: "10",
    about: [
      "Begin with 1 and 1. Add them to get 2. Add the last two again, 1 and 2, to get 3. Keep going: 5, 8, 13, 21. These are the Fibonacci numbers, and they turn up in pine cones, pineapples and the petals of flowers.",
      "What do they look like? Draw a square for each number, as wide as the number says. Each new square fits exactly along the side of all the squares before it, because its number is the last two added together.",
      "Then draw a curve through each square, from corner to corner. The curves join into a spiral that could go on for ever.",
    ],
    ask: "What would ten squares look like?",
    shows: "Squares, each as wide as the last two together, with a spiral through them",
    code: `import turtle

squares = 8

turtle.speed(3)

# Remember two numbers: this one, and the one before.
before = 0
number = 1

for square in range(squares):
    # Make it 16 times as large, so we can see the first.
    size = number * 16

    # Four sides, with a quarter turn after each.
    turtle.pensize(1)
    turtle.pencolor("navy")
    for side in range(4):
        turtle.forward(size)
        turtle.left(90)

    # A quarter of a circle, to the opposite corner.
    turtle.pensize(4)
    turtle.pencolor("chocolate")
    turtle.circle(size, 90)

    # Add the last two numbers to get the next.
    after = before + number
    before = number
    number = after

turtle.hideturtle()`,
  },
  {
    id: "rule30", name: "Rule 30", change: "115", to: "60",
    about: [
      "Does something complicated need a complicated cause? Here is one dot, at the left edge of the page. Each new column of dots is made from the column before it, by one small rule.",
      "The rule looks at three neighbours in the last column: the one above, the one beside, and the one below. It asks two questions. Is there a dot above? Is there a dot beside or below? If exactly one answer is yes, a new dot goes here. That is all.",
      "Nothing is left to chance: run it twice and you get the same picture. Yet half of it looks so wild that the rule has been used to make random numbers. The cone snail wears a pattern very like it on its shell.",
    ],
    ask: "What did the first half look like?",
    shows: "Blue dots opening out from one point on the left into a restless pattern of triangles",
    code: `import time
import turtle

columns = 115

# A page 720 wide, so that we can begin at its left edge.
turtle.setup(720, 560)
turtle.hideturtle()
turtle.penup()

# Wait for update() before showing anything.
turtle.tracer(0)

# The places with a dot. The first column has one, at 0.
dots = {0}

for column in range(columns):
    # Draw this column. Leave out what is off the page.
    for place in dots:
        if abs(place) < 46:
            turtle.goto(column * 6 - 350, place * 6)
            turtle.dot(6, "navy")
    turtle.update()
    time.sleep(0.1)

    # Now work out the next column, place by place.
    after = set()
    for place in range(-column - 1, column + 2):
        above = place + 1 in dots
        beside = place in dots
        below = place - 1 in dots

        # The rule. != means the two are not the same.
        if above != (beside or below):
            after.add(place)
    dots = after`,
  },
  {
    id: "koch", name: "Snowflake", change: "3", to: "1",
    about: [
      "How long is the coast of Ireland? It depends how closely you look. From far away you see a few big bays. Come nearer, and every bay has smaller bays, and every one of those has rocks.",
      "This snowflake works in the same way. Begin with a triangle. On the middle of each side, build a smaller triangle. Now there are more sides, so do the same to every one of them. Here that was done 3 times.",
      "If you never stopped, the edge would grow longer without end, and the snowflake would still fit on this page. The code is short because drawing a side uses itself: a side is made of four smaller sides.",
    ],
    ask: "What was the snowflake like after 1 time?",
    shows: "A snowflake with six points, and smaller points on each",
    code: `import turtle

times = 3

# How to draw one side of the snowflake.
def side(length, times):
    if times == 0:
        # Nothing more to build: draw a straight line.
        turtle.forward(length)
    else:
        # Four smaller sides, with a turn after each: _/\\_
        for turn in [60, -120, 60, 0]:
            side(length / 3, times - 1)
            turtle.left(turn)

# Blue lines, and pale blue inside.
turtle.color("navy", "lavender")
turtle.speed(9)

# Start at the lower left corner, facing up and right.
turtle.teleport(-210, -121)
turtle.left(60)

# Three sides make the triangle we begin with.
turtle.begin_fill()
for corner in range(3):
    side(420, times)
    turtle.right(120)
turtle.end_fill()
turtle.hideturtle()`,
  },
  {
    id: "sierpinski", name: "Sierpinski", change: "4000", to: "400",
    about: [
      "Can chance make something tidy? Mark three corners of a triangle, and stand anywhere inside. Now choose a corner by chance, walk halfway towards it, and leave a dot. Choose again, walk halfway again, leave another dot.",
      "Every step is decided as if by rolling dice, so you might expect a grey cloud of dots. Watch what appears instead.",
      "After the first few, there are places where no dot ever lands, however long you go on, and those empty places have a shape. The large one in the middle is a triangle, and so is every smaller one around it.",
    ],
    ask: "Can you see the pattern with only 400 dots?",
    shows: "A triangle made of three smaller triangles, each made of three smaller ones",
    code: `import random
import time
import turtle

dots = 4000

# Three corners: how far across, and how far up.
corners = [(0, 260), (-300, -260), (300, -260)]

turtle.hideturtle()
turtle.penup()

# Wait for update() before showing anything.
turtle.tracer(0)

# Begin in the middle.
across = 0
up = 0

for number in range(dots):
    # Choose one of the corners by chance.
    corner = random.choice(corners)

    # Go halfway there, and leave a dot.
    across = (across + corner[0]) / 2
    up = (up + corner[1]) / 2
    turtle.goto(across, up)
    turtle.dot(4, "chocolate")

    # Show them, 5 at a time.
    if number % 5 == 0:
        turtle.update()
        time.sleep(0.01)`,
  },
  {
    id: "marble", name: "Marble", change: "5", to: "8",
    about: [
      "How does a game make something fall? There is no gravity inside a computer, so we have to write it. This marble falls for ever, and bounces off every ledge in its way.",
      "A game is a loop: work out where everything is now, rub out the old picture, draw the new one, and do it again many times a second. To make the marble fall, its speed grows a little every time round. To make it bounce, its speed turns round when it meets a ledge.",
      "We fall beside the marble, so it is the ledges that seem to move. The code goes on until you press Stop.",
    ],
    ask: "What if the marble bounced higher?",
    shows: "An orange marble falling between ledges",
    code: `import random
import turtle

bounce = 5

turtle.setup(720, 560)
turtle.hideturtle()
turtle.pencolor("navy")
turtle.pensize(4)

# Wait for update() before showing anything.
turtle.tracer(0)

# Seven ledges: how far across, by chance, and how high.
ledges = []
for number in range(7):
    place = random.randint(-340, 220)
    ledges.append([place, -80 - 80 * number])

# The marble: where it is, and how fast it goes.
across = 0
sideways = 2
falling = 0

# This goes on for ever, until you press Stop.
while True:
    # Gravity: fall a little faster each time round.
    falling = falling + 0.3

    # Move sideways, and turn back at the edge of the page.
    across = across + sideways
    if abs(across) > 340:
        sideways = -sideways

    # Rub out the old picture.
    turtle.clear()
    fall = falling

    for ledge in ledges:
        # The marble falls, so the ledge goes up past it.
        ledge[1] = ledge[1] + fall

        # Has the marble landed on this ledge? Then bounce.
        over = ledge[0] < across < ledge[0] + 120
        if over and 0 <= ledge[1] < fall:
            falling = -bounce
            sideways = random.uniform(-4, 4)

        # Gone out at the top? Use it again, further down.
        if ledge[1] > 280:
            ledge[0] = random.randint(-340, 220)
            ledge[1] = ledge[1] - 560

        turtle.teleport(ledge[0], ledge[1])
        turtle.forward(120)

    # Draw the marble, and show the new picture.
    turtle.teleport(across, 13)
    turtle.dot(24, "chocolate")
    turtle.update()`,
  },
  {
    id: "walks", name: "Random walks", change: "40", to: "100",
    about: [
      "Drop some ink into a glass of still water. Nobody stirs it, and still the colour spreads. Why? Every tiny piece is pushed about by the water, this way and that, by chance.",
      "Here are 40 walkers, who all start in the same place. At every step, each one goes north, south, east or west, by chance. They have no plan and no memory of where they have been.",
      "Nobody can say where one walker will end. But the crowd is another matter: it spreads out in much the same way at every run, slower and slower. That is how smoke, smells and ink travel.",
    ],
    ask: "How far does a crowd of 100 spread?",
    shows: "Forty coloured paths, spreading out from the middle",
    code: `import random
import time
import turtle

walkers = 40

colours = ["orange", "gold", "navy", "teal"]

# Make the crowd. Each walker is a turtle of its own.
crowd = []
for number in range(walkers):
    walker = turtle.Turtle()
    walker.hideturtle()
    walker.pencolor(random.choice(colours))
    crowd.append(walker)

# Wait for update() before showing anything.
turtle.tracer(0)

# Everyone takes 200 steps.
for step in range(200):
    for walker in crowd:
        # 0 is east, 90 north, 180 west and 270 south.
        way = random.choice([0, 90, 180, 270])
        walker.setheading(way)
        walker.forward(10)

    # Show this step, and wait a moment.
    turtle.update()
    time.sleep(0.07)`,
  },
];
