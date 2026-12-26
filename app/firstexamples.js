// What there is to try in the intro's cell (firstcell.js). Each is a small
// lesson about one thing worth knowing:
//
//   title, about   what this is, for someone who has never heard of it
//   guess          what to think about before pressing Run
//   after          what happened, and why
//   ask, answer    what to find out next, by changing one number to another, and
//                  what there is to say once that has been run
//   code           which shows the first steps slowly and says what they are,
//                  and then goes on faster. Its comments explain the idea as
//                  well as the Python, for someone who reads them in order.
//
// The code may be as long as the explaining needs: the page has room, and
// shorter code that leaves a student with questions teaches less. Each opens
// with a picture its code drew on the way (style/first/), so that there is
// something to see before Python is ready and still something to find out. The
// words for a picture (shows) are for those who can't see it.
//
// Letter is first, since it shows the most for the least reading, and Random
// walks last, since a crowd of dots shows the least. No two that look alike are
// side by side.
//
// A comment is one line, however long: the editor folds a line that doesn't
// fit, and a # on each piece would break the sentence up. Code keeps to 50.

// Said with each of them, since any may be the first that someone opens.
export const TURTLE = "The code draws with a turtle. A turtle is Python's name for a pen you can steer: forward(50) walks 50 steps, left(90) turns left, and the pen leaves a line behind.";

export const EXAMPLES = [
  {
    id: "letter", name: "Letter", change: "12", to: "3",
    title: "Can wheels write a letter?",
    about: "Imagine a large wheel, turning slowly. On its edge sits a smaller wheel, which turns too, and on the edge of the second sits a third. Put a pen on the last wheel, and the pen draws a line. Here are twelve wheels. Each one only turns, and never changes speed.",
    guess: "Which letter will the wheels write?",
    after: "A letter d! No wheel knows about letters. Each one adds a small pull, and the pulls together bend the line into a d. With enough wheels you can draw any line you like. Joseph Fourier had this idea in the 1800s, and today phones use the same one for sound: a voice is many steady waves, added together.",
    ask: "The first few wheels do most of the work. How much of the d is left with only 3?",
    answer: "With 3 wheels there are two soft loops, and you can almost read a d. The small wheels add the corners and the details. Phones make music and photos smaller in a similar way: they keep the large waves, and leave out many of the small ones.",
    shows: "Twelve turning wheels, each on the edge of the one before, writing a line",
    code: `import time
import turtle    # a pen that we can steer

wheels_used = 12

pause = 0.02    # seconds between two steps

# The wheels, from the largest to the smallest. For each: how far the edge is from the middle, how many degrees the wheel turns in a moment (below zero turns the other way), and the angle to begin at.
wheels = [
    [105, 2, 93], [76, -1, 250], [29, 1, 250],
    [29, -2, 26], [17, 5, 319], [15, -3, 241],
    [8, 4, 344], [7, -4, 194], [6, -5, 172],
    [5, 3, 80], [4, 9, 3], [3, 6, 113],
]
colours = ["royalblue", "chocolate", "teal",
           "mediumorchid"]

turtle.hideturtle()
turtle.tracer(0)    # show nothing until update()

# The pen is a second turtle. The first one draws the wheels, and draws them again every moment.
pen = turtle.Turtle()
pen.shape("circle")
pen.shapesize(0.6)
pen.pensize(8)
pen.penup()

def draw_wheels(moment, how_many):
    turtle.clear()
    turtle.pensize(2)
    turtle.teleport(0, 0)
    for number in range(how_many):
        size, speed, start = wheels[number]
        turtle.pencolor(colours[number % 4])

        # The wheel: a circle around the place we are at.
        across, up = turtle.position()
        turtle.teleport(across, up - size)
        turtle.setheading(0)
        turtle.circle(size, steps=50)

        # The arm: from the middle to the edge, at the angle the wheel has turned to. The next wheel sits at the end of the arm.
        turtle.teleport(across, up)
        turtle.setheading(start + speed * moment)
        turtle.forward(size)

# PART 1. Put the wheels together, one by one.
for how_many in range(1, wheels_used + 1):
    draw_wheels(0, how_many)
    pen.goto(turtle.position())
    turtle.update()
    time.sleep(0.8)

# PART 2. Put the pen down, and let every wheel turn. Small steps make a smooth line, so go a third of a moment at a time.
pen.pendown()
for third in range(900):
    draw_wheels(third / 3, wheels_used)
    pen.goto(turtle.position())
    turtle.update()
    time.sleep(pause)

# PART 3. Take the wheels away. What is left?
time.sleep(1)
turtle.clear()
pen.hideturtle()
turtle.update()`,
  },
  {
    id: "sunflower", name: "Sunflower", change: "137.5", to: "137",
    title: "How does a sunflower fit its seeds?",
    about: "A sunflower has hundreds of seeds in one round head, with no gaps and no crowding. The flower can't measure anything. All it does is grow one seed at a time, and turn a little before the next one. Real sunflowers turn about 137.5 degrees. First you will see eight seeds, one by one, and then the whole flower.",
    guess: "Each seed goes a little further out than the last. Will there be straight rows? Gaps?",
    after: "There are no gaps. With quarter turns, the seeds would stand in four straight lines, with empty space between. After turns of 137.5 degrees, no seed ever stands close behind another. Look for curved rows, and count them all the way round: there are 34 one way and 55 the other. Both are Fibonacci numbers.",
    ask: "Is half a degree less just as good?",
    answer: "Not at all! With half a degree less, the seeds stand in curved rows with empty space between. A mistake too small to see in one seed becomes a large one, because every seed after makes the same mistake again.",
    shows: "A round flower head, filled evenly with brown and golden seeds",
    code: `import time
import turtle    # a pen that we can steer

turn = 137.5

seeds = 600
pause = 1    # seconds between the first seeds

turtle.hideturtle()
turtle.tracer(0)    # show nothing until update()
writer = turtle.Turtle()
writer.hideturtle()

def go_to_seed(seed, spread):
    # Begin in the middle. Seed 1 turns once, seed 2 turns twice, and so on.
    turtle.teleport(0, -10)
    turtle.setheading(90)
    turtle.right(seed * turn)

    # Later seeds are further out, but not much. A flower twice as wide has room for four times as many seeds. So the way out is a square root, which is what ** 0.5 means.
    turtle.forward(spread * seed ** 0.5)

# PART 1. Eight seeds, far apart, one by one. A grey line shows which way each one went.
turtle.pensize(2)
turtle.pencolor("gray")
for seed in range(1, 9):
    go_to_seed(seed, 50)
    turtle.dot(26, "sienna")
    writer.clear()
    writer.teleport(0, 175)
    writer.write(f"Seed {seed}: {turn} degrees",
                 align="center",
                 font=("Arial", 16, "bold"))
    turtle.update()
    time.sleep(pause)

# PART 2. The whole flower, with the seeds close together and no lines.
turtle.clear()
writer.clear()
turtle.penup()
for seed in range(1, seeds + 1):
    go_to_seed(seed, 7.6)
    # Brown in the middle, and golden outside.
    if seed < 150:
        turtle.dot(11, "sienna")
    else:
        turtle.dot(12, "darkgoldenrod")
    turtle.update()
    time.sleep(0.02)`,
  },
  {
    id: "dots", name: "Dots", change: "3", to: "4",
    title: "Can a number have a shape?",
    about: "Put down 1 dot, then 2 more beside, then 3 more, then 4. The dots make a triangle, so 1, 3, 6 and 10 are called triangular numbers. People in ancient Greece put pebbles together in this way, and found that other numbers make squares.",
    guess: "There will be six layers. How many dots will there be in the end?",
    after: "There are 21 dots in the triangle, because 1 + 2 + 3 + 4 + 5 + 6 is 21. Every layer has one dot more than the last one. A shape with more sides grows faster.",
    ask: "What does each new layer of a square have? Look for a pattern in the numbers.",
    answer: "The layers of a square have 1, 3, 5, 7, 9 and 11 dots: the odd numbers. Begin at 1, add as many odd numbers as you like, and you always get a square. Here there are 36 dots, which is 6 times 6.",
    shows: "Dots in a triangle, in layers of blue and orange",
    code: `import time
import turtle    # a pen that we can steer

sides = 3

layers = 6
gap = 64     # from one dot to the next
pause = 2    # seconds to rest after each layer

# One turtle walks and leaves dots. Another one only writes, and we hide that one.
turtle.shape("turtle")
turtle.speed(3)    # 1 is slowest, 10 is fast
turtle.pensize(5)
turtle.penup()
writer = turtle.Turtle()
writer.hideturtle()

total = 0
for layer in range(1, layers + 1):
    # Two colours, to tell one layer from the next. The sign % gives what is left over after dividing. After dividing by 2, an odd layer leaves 1 and an even layer leaves 0.
    if layer % 2 == 1:
        turtle.color("chocolate")
    else:
        turtle.color("royalblue")

    # Begin at the corner. Walk along the bottom, past the dots already there, and leave a new one at the end.
    turtle.teleport(-160, -150)
    turtle.setheading(0)
    turtle.forward(gap * (layer - 1))
    turtle.dot(30)
    new = 1

    # Now turn, and leave dots along the next side, with a line through them. The first side and the last have their dots already. So there are sides - 2 left to walk.
    turtle.pendown()
    for side in range(sides - 2):
        turtle.left(360 / sides)
        for step in range(layer - 1):
            turtle.forward(gap)
            turtle.dot(30)
            new = new + 1
    turtle.penup()

    # Count: how many dots are new, and how many are there now?
    total = total + new
    writer.clear()
    writer.teleport(0, -205)
    writer.write(
        f"Layer {layer}: {new} more, so {total}",
        align="center",
        font=("Arial", 18, "bold"))
    time.sleep(pause)
turtle.hideturtle()`,
  },
  {
    id: "fibonacci", name: "Fibonacci", change: "8", to: "10",
    title: "The Fibonacci numbers",
    about: "Begin with 1 and 1. To get the next number, add the last two: 1, 1, 2, 3, 5, 8, 13. In the year 1202, a man called Fibonacci used these numbers in a puzzle about a growing family of rabbits. Here, each number becomes a square, with sides as long as the number.",
    guess: "When we put the squares side by side, will they fit together, or will there be gaps?",
    after: "There are no gaps. The new square is always as long as the last two squares together, because we get its number by adding theirs. The orange curve goes from corner to corner, and makes a spiral. You can count these numbers in pine cones and pineapples too.",
    ask: "What are the next two numbers after 21? Work them out first, then look.",
    answer: "After 21 come 34 and 55. Now divide a number by the one before: 34 divided by 21 is about 1.619, and 55 divided by 34 is about 1.618. The further you go, the closer you come to one special number, called the golden ratio.",
    shows: "Squares with the numbers 1, 1, 2, 3, 5, 8 and 13 in them, and a spiral through them",
    code: `import time
import turtle    # a pen that we can steer

squares = 8

unit = 11      # how long 1 is in the picture
pause = 1.5    # seconds to look at each square

# One turtle draws. Two more only write: one puts a number in each square, and the other shows the sum. We hide those two.
turtle.shape("turtle")
turtle.speed(4)    # 1 is slowest, 10 is fast
turtle.teleport(-75, 25)
turtle.setheading(90)
writer = turtle.Turtle()
writer.hideturtle()
adder = turtle.Turtle()
adder.hideturtle()

# Two numbers to remember: the one we are at, and the one before.
before = 0
number = 1
for square in range(squares):
    # Draw a square, with sides as long as the number.
    size = number * unit
    turtle.pensize(2)
    turtle.pencolor("royalblue")
    for side in range(4):
        turtle.forward(size)
        turtle.left(90)

    # Write the number in the middle: go half of the way along, and then half of the way in.
    writer.teleport(turtle.xcor(), turtle.ycor())
    writer.setheading(turtle.heading())
    writer.penup()
    writer.forward(size / 2)
    writer.left(90)
    writer.forward(size / 2)
    letters = 6 + number
    writer.sety(writer.ycor() - letters * 0.7)
    writer.write(
        number, align="center",
        font=("Arial", letters, "normal"))

    # Draw a quarter of a circle, from this corner to the opposite one. The next square begins there.
    turtle.pensize(5)
    turtle.pencolor("chocolate")
    turtle.circle(size, 90)

    # Add the last two numbers to get the next: 1 + 1 is 2, then 1 + 2 is 3, then 2 + 3 is 5.
    after = before + number
    adder.clear()
    adder.teleport(0, 165)
    adder.write(f"{before} + {number} = {after}",
                align="center",
                font=("Arial", 18, "bold"))
    time.sleep(pause)

    # Move on by one: the number we are at is now the one before.
    before = number
    number = after
turtle.hideturtle()`,
  },
  {
    id: "montyhall", name: "Monty Hall", change: "3", to: "10",
    title: "The Monty Hall problem",
    about: "You are on a television show. Behind one of three doors is a car, and behind the other two are goats. You choose a door. Monty Hall, the host, knows where the car is, opens another door, and shows you a goat. Will you keep your door, or switch to the last one?",
    guess: "Is keeping better, or switching? Or does the choice make no difference?",
    after: "Switching won about twice as often. Your first choice is right in only 1 game out of 3. In the other 2, the car is behind the last door, because Monty has just shown you the other goat. When a magazine printed this answer in 1990, thousands of readers wrote to say the answer was wrong.",
    ask: "Not sure yet? Imagine 10 doors, where Monty opens 8 of them and shows you 8 goats. Would you switch now?",
    answer: "Switching won about 9 games out of 10. With 10 doors, your first choice is right in only 1 game out of 10. In the other 9, the car is behind one of the doors you left, and Monty shows you which one: the only door Monty did not open.",
    shows: "Three doors: one open with a goat behind, one marked as our door, and one more. Under the doors is a score for keeping and for switching",
    code: `import random
import time
import turtle    # a pen that we can steer

doors = 3

slow_games = 4      # to watch step by step
quick_games = 196   # and then many more
pause = 1.5         # seconds between slow steps

turtle.hideturtle()
turtle.penup()
turtle.tracer(0)    # show nothing until update()

# In each game we ask: who would win the car, a player who keeps the first door, or a player who switches to the other one?
keep_wins = 0
switch_wins = 0

def write(words, across, up, size):
    turtle.color("black")
    turtle.goto(across, up)
    turtle.write(words, align="center",
                 font=("Arial", size, "normal"))

def box(left, bottom, width, height, colour):
    turtle.goto(left, bottom)
    turtle.color(colour)
    turtle.begin_fill()
    for length in [width, height] * 2:
        turtle.forward(length)
        turtle.left(90)
    turtle.end_fill()

def show(words, opened):
    # Draw the stage again: words, doors, score.
    turtle.clear()
    write(words, 0, 175, 17)
    room = 400 / doors    # for one door
    for door in range(1, doors + 1):
        left = -200 + room * (door - 1)
        middle = left + room / 2
        if door not in opened:
            box(left + room * 0.1, 10,
                room * 0.8, 140, "chocolate")
            write(door, middle, 60, int(room / 4))
        elif door == car:
            write("🚗", middle, 40, int(room / 2))
        else:
            write("🐐", middle, 40, int(room / 2))
        if door == ours:
            write("▲", middle, -20, 16)
            write("our door", middle, -42, 15)

    # The score: the longer the bar, the more cars.
    write(f"Keep: {keep_wins}", -150, -113, 17)
    box(-75, -115, keep_wins * 1.5, 30, "teal")
    write(f"Switch: {switch_wins}",
          -150, -168, 17)
    box(-75, -170, switch_wins * 1.5, 30,
        "royalblue")
    turtle.update()

every_door = range(1, doors + 1)
games = slow_games + quick_games
for game in range(1, games + 1):
    # The car goes behind one door, by chance. Behind every other door is a goat.
    car = random.choice(every_door)

    # We choose a door, also by chance, since we don't know where the car is.
    ours = random.choice(every_door)

    # Monty does know. Monty leaves one other door closed, and never shows us the car. So the door left closed is the one with the car, unless the car is behind ours. Then any other door will do.
    other = car
    while other == ours:
        other = random.choice(every_door)

    # All the rest are opened. Goats!
    goats = []
    for door in every_door:
        if door != ours and door != other:
            goats.append(door)

    slow = game <= slow_games
    if slow:
        words = f"Game {game}. We choose {ours}."
        show(words, [])
        time.sleep(pause)
        show("Monty shows us: no car!", goats)
        time.sleep(pause)
        show(f"Keep {ours} or switch to {other}?",
             goats)
        time.sleep(pause)

    # Open every door. Who has the car?
    if ours == car:
        keep_wins = keep_wins + 1
        words = f"Game {game}: keeping wins!"
    else:
        switch_wins = switch_wins + 1
        words = f"Game {game}: switching wins!"
    show(words, every_door)
    if slow:
        time.sleep(pause * 1.5)
    else:
        time.sleep(0.06)

words = f"Switching won {switch_wins} of {games}"
show(words + " games", every_door)`,
  },
  {
    id: "tables", name: "Times tables", change: "2", to: "3",
    title: "What does a times table look like?",
    about: "In the 2 times table, 1 becomes 2, 2 becomes 4 and 3 becomes 6. Let's draw the table on a clock, with a straight line from each number to its answer. After 12 the clock goes round again, so 14 is 2 o'clock. First you will see a clock with 12 hours, and then one with 200.",
    guess: "Every line will be straight. What will 200 of them look like together?",
    after: "All the lines are straight, but together they make a curve nobody drew. Mathematicians call the shape a cardioid, from the Greek word for heart. Where many lines pass close to each other, our eyes see the edge of a shape.",
    ask: "What shape is hiding in the 3 times table?",
    answer: "The 3 times table makes two round parts, like a kidney, and the 4 times table makes three. Each table has one part less than its number. Look for the curve of the 3 times table in a cup of tea, when light shines in from the side.",
    shows: "Straight blue lines across a circle, which together make the shape of a heart",
    code: `import time
import turtle    # a pen that we can steer

table = 2

pause = 1.2    # seconds between the first lines

turtle.hideturtle()
turtle.penup()
turtle.tracer(0)    # show nothing until update()
writer = turtle.Turtle()
writer.hideturtle()

# Which way 12 o'clock is: 90 is up.
twelve = 90

def go_to_hour(hour, hours, far):
    # From the middle of the clock: turn to the hour, and go out. The first hour is on the right of the top, as on every clock.
    turtle.teleport(0, -5)
    turtle.setheading(twelve - 360 * hour / hours)
    turtle.forward(far)

def draw_line(number, hours, far):
    # From a number to the answer. An answer of 14 goes once round a clock with 12 hours, and then 2 further, all by itself.
    go_to_hour(number, hours, far)
    start = turtle.position()
    go_to_hour(number * table, hours, far)
    turtle.pendown()
    turtle.goto(start)
    turtle.penup()

# PART 1. A clock with 12 hours, one line at a time.
turtle.pensize(3)
for hour in range(1, 13):
    go_to_hour(hour, 12, 185)
    turtle.dot(28, "royalblue")
    turtle.pencolor("white")
    turtle.sety(turtle.ycor() - 9)
    turtle.write(hour, align="center",
                 font=("Arial", 12, "bold"))
turtle.pencolor("chocolate")
for number in range(1, 13):
    draw_line(number, 12, 165)
    writer.clear()
    writer.teleport(-205, 190)
    answer = table * number
    writer.write(f"{table} × {number} = {answer}",
                 font=("Arial", 18, "bold"))
    turtle.update()
    time.sleep(pause)

# PART 2. The same again, on a clock with 200 hours. We hang this one upside down (270 is down), or the shape would stand on its head.
twelve = 270
turtle.clear()
writer.clear()
turtle.pensize(1)
turtle.pencolor("royalblue")
for number in range(1, 201):
    draw_line(number, 200, 200)
    turtle.update()
    time.sleep(0.06)`,
  },
  {
    id: "sierpinski", name: "Sierpinski", change: "3000", to: "300",
    title: "Can chance draw a pattern?",
    about: "Here is a game with three corners and a pen. Choose a corner by chance. Move the pen halfway there, and leave a dot. Now choose a corner again, move halfway there from where you are, and leave another dot. The first twelve jumps are slow, so you can follow.",
    guess: "What will thousands of dots look like? A cloud? A full triangle? Something else?",
    after: "The dots leave holes, and every part of the picture is a small copy of the whole. The reason is the halfway jump: from anywhere in the triangle, half of the way to a corner puts you in the small triangle at that corner, and never in the middle. The picture is named after Wacław Sierpiński, who described the shape in 1915.",
    ask: "How many dots do you need before you can see the pattern?",
    answer: "With 300 dots you can see the large hole in the middle, and perhaps three smaller ones around. The smaller a hole is, the more dots you need before you can see where they never go.",
    shows: "Orange dots in a triangle, with the first holes to be seen",
    code: `import random
import time
import turtle    # a pen that we can steer

dots = 3000

slow_jumps = 12    # to watch one by one
pause = 0.6        # seconds between slow steps

turtle.hideturtle()
turtle.penup()
turtle.tracer(0)    # show nothing until update()

# The three corners. For each: how far across, and how far up.
corners = [(0, 185), (-205, -170), (205, -170)]
for corner in corners:
    turtle.goto(corner)
    turtle.dot(14, "royalblue")

# This turtle shows where we are jumping to.
arrow = turtle.Turtle()
arrow.shapesize(0.7)
arrow.color("royalblue")

# Begin at the left corner.
across = -205
up = -170
for number in range(1, dots + 1):
    # Chance chooses one of the three corners.
    corner = random.choice(corners)

    # In the slow part, draw a line to the corner.
    slow = number <= slow_jumps
    if slow:
        arrow.clear()
        arrow.teleport(across, up)
        arrow.setheading(arrow.towards(corner))
        arrow.goto(corner)
        turtle.update()
        time.sleep(pause)

    # Halfway between two numbers: add them, and divide by 2. Do so for how far across, and for how far up.
    across = (across + corner[0]) / 2
    up = (up + corner[1]) / 2
    turtle.goto(across, up)
    turtle.dot(4, "chocolate")

    if slow:
        turtle.dot(9, "chocolate")
        turtle.update()
        time.sleep(pause)
    elif number % 10 == 0:
        # Now faster: show ten new dots at once.
        arrow.clear()
        arrow.hideturtle()
        turtle.update()
        time.sleep(0.03)`,
  },
  {
    id: "collatz", name: "Collatz", change: "16", to: "20",
    title: "A puzzle nobody has solved",
    about: "Choose any number. If the number is even, divide by 2. If the number is odd, multiply by 3 and add 1. Do the same with your answer, and go on. From 6 you get 3, 10, 5, 16, 8, 4, 2 and 1. This is the Collatz puzzle, from 1937. Here we go backwards from 1: first every number one step away, then two steps, then three.",
    guess: "If we never stop, will every number be somewhere in this picture?",
    after: "Nobody knows whether every number would be here. Computers have tried an enormous number of starts, and all of them came down to 1. But that is no proof. Blue lines go straight out, from a number to its double. Orange lines go to an odd number, and start a new branch. Look at 3: there are no orange lines on that branch, and there never will be.",
    ask: "How many numbers are 20 steps from 1?",
    answer: "There are 72 numbers on ring 20, and only 29 on ring 16. The rings fill faster and faster, but some small numbers are very far out: 27 is on ring 111. To see every number up to 100, we would need 118 rings.",
    shows: "Rings of dots around a 1 at the left, joined by straight blue lines and turning orange ones",
    code: `import math
import time
import turtle    # a pen that we can steer

rings = 16

pause = 1.2    # seconds to look at each ring

turtle.hideturtle()
turtle.tracer(0)    # show nothing until update()
writer = turtle.Turtle()
writer.hideturtle()

# PART 1. Go backwards. Begin at 1, and ask: which numbers come to 1 in one step? And which come to those? Each time, the answers are a new ring.

# From 10, for example, we can go back to 20, since half of 20 is 10. The double is always there. We can also go back to 3, since 3 times 3, plus 1, is 10. To find an odd number like 3, take away 1 and divide by 3. But the answer must be whole, and odd.
all_rings = [[1]]
began = {1: 0}    # on which ring a branch begins
for steps in range(1, rings + 1):
    ring = []
    for number in all_rings[steps - 1]:
        double = number * 2
        ring.append(double)
        began[double] = began[number]
        odd = (number - 1) // 3
        if odd * 3 + 1 == number:
            if odd > 1 and odd % 2 == 1:
                ring.append(odd)
                began[odd] = steps
    all_rings.append(ring)

# PART 2. Where does each number go? Every branch in the last ring gets a place, one below another. A branch that begins near 1 needs more room, since the rings are small there.
places = {}
place = 0
last = all_rings[rings][0]
for number in all_rings[rings]:
    if number != last:
        later = max(began[number], began[last])
        place = place + 1 / later
    places[number] = place
    last = number

# Turn the places into angles, from 90 (up) down to -90. And all of a branch has the same angle: a number stands in line with its double.
angles = {}
for ring in reversed(all_rings):
    for number in ring:
        if number in places:
            part = places[number] / max(place, 1)
            angles[number] = 90 - 180 * part
        else:
            angles[number] = angles[number * 2]

def go_to(angle, steps):
    # From 1, at the left: this many rings out, at this angle. The rings are wider than they are high, to fill the picture.
    out = steps / rings
    turn = math.radians(angle)
    turtle.goto(-200 + 385 * out * math.cos(turn),
                195 * out * math.sin(turn))

size = 132 // rings    # of the numbers we write

def label(number, steps):
    # A dot, with the number above and to the right. Far out, there is no room for numbers.
    go_to(angles[number], steps)
    turtle.dot(9)
    if steps < 9:
        writer.teleport(turtle.xcor() + 5,
                        turtle.ycor())
        font = ("Arial", size, "normal")
        writer.write(number, font=font)

# PART 3. Draw one ring after another.
sayer = turtle.Turtle()
sayer.hideturtle()
turtle.pensize(2)
turtle.penup()
label(1, 0)
for steps in range(1, rings + 1):
    # Grow a little at a time, all together.
    for part in range(30):
        for number in all_rings[steps]:
            if number % 2 == 0:
                turtle.color("royalblue")
                closer = number // 2
            else:
                turtle.color("chocolate")
                closer = number * 3 + 1
            start = angles[closer]
            turn = angles[number] - start
            go_to(start + turn * part / 30,
                  steps - 1 + part / 30)
            turtle.pendown()
            go_to(start + turn * (part + 1) / 30,
                  steps - 1 + (part + 1) / 30)
            turtle.penup()
        turtle.update()
        time.sleep(0.03)
    for number in all_rings[steps]:
        if number % 2 == 0:
            turtle.color("royalblue")
        else:
            turtle.color("chocolate")
        label(number, steps)

    sayer.clear()
    sayer.teleport(205, 175)
    count = len(all_rings[steps])
    sayer.write(
        f"{steps} steps from 1:\\n{count} numbers",
        align="right", font=("Arial", 15, "bold"))
    turtle.update()
    time.sleep(pause)`,
  },
  {
    id: "ladder", name: "Ladder", change: "7", to: "9",
    title: "Up and down the Collatz ladder",
    about: "Here is the Collatz puzzle once more, one number at a time. Odd numbers stand on the left of the ladder, and even numbers on the right, with 1 at the top. From an even number, go to half of the number. From an odd number, go to 3 times the number, plus 1.",
    guess: "We start at 7. How far down will the path go before we reach 1?",
    after: "From 7 we went as far down as 52, and came home in 16 steps. Did you see where the orange arrows go? They always cross to the right, because 3 times an odd number, plus 1, is always even. So after a step down, there is always a step up.",
    ask: "Where does the path of 9 meet the path of 7?",
    answer: "From 9 we went to 28, then 14, and then 7. From there on, the two paths are the same. If you have a few minutes, try 27 with a pause of 0.1: that path has 111 steps, and goes as far down as 9232.",
    shows: "A ladder with odd numbers on the left and even numbers on the right, and arrows between them",
    code: `import time
import turtle    # a pen that we can steer

start = 7

pause = 1.2    # seconds between two arrows

turtle.hideturtle()
turtle.penup()
turtle.tracer(0)    # show nothing until update()
writer = turtle.Turtle()
writer.hideturtle()

# PART 1. Follow the rule from the start down to 1, and remember every number on the way.
path = [start]
number = start
while number != 1:
    if number % 2 == 0:    # even: 0 left over
        number = number // 2
    else:                  # odd: 1 left over
        number = number * 3 + 1
    path.append(number)

# PART 2. Draw the ladder. At the top are 1 and 2, then 3 and 4, then 5 and 6. The largest number on our path says how many rungs we need, and so how close together they are.
rungs = max(path) // 2 + 1
gap = min(30, 390 / rungs)

def go_to(number):
    if number % 2 == 1:
        across = -150    # odd: on the left
    else:
        across = 30      # even: on the right
    down = (number - 1) // 2 * gap
    turtle.goto(across, 195 - down)

turtle.color("gray")
for number in range(1, rungs * 2, 2):
    go_to(number)
    turtle.dot(6)
    turtle.pendown()
    go_to(number + 1)
    turtle.dot(6)
    turtle.penup()

def write(number, colour):
    # A dot, with the number in white on top.
    go_to(number)
    turtle.color(colour)
    turtle.dot(gap * 1.2)
    letters = max(5, int(gap * 0.7))
    turtle.color("white")
    turtle.sety(turtle.ycor() - letters * 0.7)
    turtle.write(number, align="center",
                 font=("Arial", letters, "bold"))

# PART 3. Draw an arrow from each number to the next one.
turtle.pensize(3)
turtle.shapesize(0.8)
write(start, "chocolate")
turtle.update()
time.sleep(pause)
for step in range(len(path) - 1):
    number = path[step]
    after = path[step + 1]
    if number % 2 == 1:
        colour = "chocolate"
        kind = "odd"
        rule = f"{number} × 3 + 1 = {after}"
    else:
        colour = "royalblue"
        kind = "even"
        rule = f"{number} ÷ 2 = {after}"
    writer.clear()
    writer.teleport(120, 140)
    writer.write(f"{number} is {kind}:\\n{rule}",
                 font=("Arial", 14, "normal"))

    # Where does the arrow begin and end?
    go_to(after)
    end = turtle.position()
    go_to(number)
    turtle.color(colour)
    turtle.pendown()
    if number % 2 == 0 and after % 2 == 0:
        # Both are on the right. So go around the outside, in half a circle.
        turtle.setheading(0)
        height = end[1] - turtle.ycor()
        turtle.circle(height / 2, 165)
    else:
        turtle.setheading(turtle.towards(end))
        turtle.forward(turtle.distance(end) - gap)
    turtle.stamp()    # the head of the arrow
    turtle.penup()

    write(number, colour)
    if after % 2 == 1:
        write(after, "chocolate")
    else:
        write(after, "royalblue")
    turtle.update()
    time.sleep(pause)`,
  },
  {
    id: "koch", name: "Snowflake", change: "3", to: "5",
    title: "A small snowflake with an endless edge",
    about: "Begin with a triangle. On the middle of each side, put a smaller triangle. Now there are 12 sides, so do the same to all 12, and then to all the new ones. Helge von Koch described this shape in 1904. In each picture, orange shows what is new.",
    guess: "The edge gets longer in every round. If we never stop, will the snowflake fill the whole screen?",
    after: "The snowflake stays small, because the new triangles get smaller so fast. But the edge gets a third longer in every round, for ever. Draw one on paper with sides of 8 centimetres, and after 74 rounds the edge would be long enough to reach the Moon.",
    ask: "How many sides will there be after 5 rounds? Work the number out first.",
    answer: "There are 3072 sides. Each round turns one side into four, so begin with 3 and multiply by 4, five times. The newest triangles are so small now that you can hardly see them, but the edge is still getting longer. Coasts are like this too: the closer you look at the coast of Ireland, the longer it gets.",
    shows: "A snowflake with new orange points on every side",
    code: `import time
import turtle    # a pen that we can steer

rounds = 3

pause = 3    # seconds to look at each round

turtle.hideturtle()
turtle.tracer(0)    # show nothing until update()

# How to draw one side. With no rounds to go, a side is one straight line. If there are some to go, the side becomes four shorter ones, with a point in the middle, like this: _/\\_

# Each of the four is a side too, with one round less to go. So side() asks side() to draw them.
def side(length, rounds_to_go):
    if rounds_to_go == 0:
        turtle.forward(length)
    else:
        # The turn after each one: left, back to the right, left, and no turn at the end.
        for turn in [60, -120, 60, 0]:
            side(length / 3, rounds_to_go - 1)
            turtle.left(turn)

# A snowflake is a triangle made of three of those sides.
def snowflake(rounds_to_go, colour):
    turtle.teleport(-160, -70)
    turtle.setheading(60)
    turtle.fillcolor(colour)
    turtle.begin_fill()
    for corner in range(3):
        side(320, rounds_to_go)
        turtle.right(120)
    turtle.end_fill()

# Show each round, one after another.
for number in range(rounds + 1):
    turtle.clear()

    # Draw this round in orange, and the last one in blue on top. The orange still in sight is what is new.
    turtle.pencolor("chocolate")
    snowflake(number, "chocolate")
    if number > 0:
        turtle.pencolor("royalblue")
        snowflake(number - 1, "royalblue")

    # Every round has 4 sides for each side there was. ** says how many times to multiply by 4.
    sides = 3 * 4 ** number
    turtle.teleport(0, -207)
    turtle.pencolor("black")
    turtle.write(f"Round {number}: {sides} sides",
                 align="center",
                 font=("Arial", 18, "bold"))
    turtle.update()
    time.sleep(pause)`,
  },
  {
    id: "rule30", name: "Rule 30", change: "20", to: "100",
    title: "A small rule and a wild picture",
    about: "This picture grows from the left, one column at a time. Each new square is full or empty, and only three squares in the last column decide which. The rule is a list of 8 lines, near the top of the code. Nothing is left to chance: every run gives the same picture.",
    guess: "The rule is so small and tidy. Will the picture be tidy too?",
    after: "One side is tidy, and the other is wild. Nobody has found a pattern in the row along the middle, and computers have used this rule to make numbers that look like chance. There are 256 lists like this one, and their numbers go from 0 to 255. You can change a line in the list and make your own.",
    ask: "Does the wild side ever become tidy, if we go on?",
    answer: "As far as anyone has looked, one side stays wild. Stephen Wolfram, who described Rule 30 in 1983, has offered a prize to anyone who can prove something about the row along the middle: does it ever begin to repeat? The cone snail wears a pattern very like this one on its shell.",
    shows: "A triangle of blue squares, growing from the left, tidy along the top and wild along the bottom",
    code: `import time
import turtle    # a pen that we can steer

columns = 20

# The rule. On the left of each line: three squares, one under another, where # is full and . is empty. On the right: what goes beside the middle one.
rule = {
    "###": ".",
    "##.": ".",
    "#.#": ".",
    "#..": "#",
    ".##": "#",
    ".#.": "#",
    "..#": "#",
    "...": ".",
}

# Why 30? Read the right side from top to bottom, with 1 for # and 0 for a dot: 00011110. A computer reads those as 30.

slow_columns = 4    # to watch one by one
pause = 0.8         # seconds for each of those

# The picture is 400 wide and 400 high. A column has room for the pattern to grow by one place up and one place down each time.
places = columns * 2 + 1
wide = 400 / columns
high = 400 / places

turtle.hideturtle()
turtle.penup()
turtle.color("royalblue")
turtle.tracer(0)    # show nothing until update()
marker = turtle.Turtle()
marker.hideturtle()
marker.pensize(4)
marker.pencolor("chocolate")

def box(who, column, place, how_many):
    # Around some squares, one under another.
    who.teleport(-200 + column * wide,
                 200 - place * high)
    who.setheading(0)
    for length in [wide, how_many * high] * 2:
        who.forward(length)
        who.right(90)

def fill(column, place):
    turtle.begin_fill()
    box(turtle, column, place, 1)
    turtle.end_fill()

# The first column, at the left: all empty, but for one square in the middle.
squares = "." * columns + "#" + "." * columns
fill(0, columns)

for column in range(1, columns):
    # Make the next column, one square at a time. There is nothing outside the picture, so put an empty square at each end of the last one.
    last = "." + squares + "."
    squares = ""
    for place in range(places):
        # Look at the three squares to the left: one higher, one beside, and one lower. Then find those three in the rule.
        three = (last[place] + last[place + 1]
                 + last[place + 2])
        answer = rule[three]
        squares = squares + answer
        if answer == "#":
            fill(column, place)

        # In the slow part, mark the three and the new one, and say what the rule answers.
        slow = column <= slow_columns
        if slow and three != "...":
            marker.clear()
            box(marker, column - 1, place - 1, 3)
            box(marker, column, place, 1)
            marker.teleport(40, 120)
            marker.write(
                f"{three} gives {answer}",
                align="center",
                font=("Courier New", 28, "bold"))
            turtle.update()
            time.sleep(pause)
    marker.clear()
    turtle.update()
    time.sleep(0.2)`,
  },
  {
    id: "curves", name: "Curves", change: "180", to: "-180",
    title: "How does a computer draw a curve?",
    about: "The letters you are reading are made of curves, and four dots are enough for each curve. The first and last dots say where the curve begins and ends. The two in the middle pull the curve towards them. Pierre Bézier used curves like these in the 1960s, to design cars.",
    guess: "Watch the beads. Which of the four dots will the thick curve touch?",
    after: "The curve touches only the first dot and the last. Three blue beads move along the grey lines, two orange beads move between the blue ones, and the pen moves between the orange ones. When one bead is halfway, all of them are halfway. So every curve comes from one small sum: go part of the way from here to there.",
    ask: "What if the second dot were at the bottom?",
    answer: "Now the curve begins by going down, and then turns up towards the third dot. A curve always leaves the first dot in the direction of the second, and comes to the last dot from the direction of the third. In a drawing program, those two dots are the handles you can drag.",
    shows: "Grey lines between four dots, with blue and orange beads on their way, and a thick curve half drawn",
    code: `import time
import turtle    # a pen that we can steer

height = 180

pause = 0.03    # seconds between two moments

# Four dots. For each: how far across, and how far up. The curve begins at the first one, and ends at the last one.
one = (-180, -150)
two = (-160, height)
three = (60, 180)
four = (180, -150)

turtle.hideturtle()
turtle.tracer(0)    # show nothing until update()
pen = turtle.Turtle()
pen.shape("circle")
pen.shapesize(0.6)
pen.color("black")
pen.pensize(5)
pen.teleport(one[0], one[1])

def between(start, end, part):
    # A place on the way from start to end. Part 0 is the start, part 1 is the end, and part 0.5 is halfway.
    wide = end[0] - start[0]
    high = end[1] - start[1]
    return (start[0] + wide * part,
            start[1] + high * part)

def draw(places, colour):
    # Lines from place to place, with a bead on each.
    turtle.pencolor(colour)
    turtle.pensize(2)
    turtle.teleport(places[0][0], places[0][1])
    for place in places:
        turtle.goto(place)
        turtle.dot(14, colour)

for moment in range(501):
    part = moment / 500
    turtle.clear()
    draw([one, two, three, four], "gray")

    # Three blue beads, one on each grey line.
    first = between(one, two, part)
    second = between(two, three, part)
    third = between(three, four, part)
    draw([first, second, third], "royalblue")

    # Two orange beads, on the lines between the blue ones.
    fourth = between(first, second, part)
    fifth = between(second, third, part)
    draw([fourth, fifth], "chocolate")

    # The pen, on the line between the orange ones. Every bead goes the same part of its way.
    pen.goto(between(fourth, fifth, part))

    turtle.teleport(0, -205)
    turtle.pencolor("black")
    turtle.write(f"part = {part:.2f}",
                 align="center",
                 font=("Arial", 17, "normal"))
    turtle.update()
    time.sleep(pause)`,
  },
  {
    id: "marble", name: "Marble", change: "0.06", to: "0.01",
    title: "How do things fall in a game?",
    about: "In a game, nothing falls. The code only draws a picture, moves everything a little, and draws the next picture, about forty times in a second. This marble falls for ever, and bounces off every ledge in the way. Press Stop when you have seen enough.",
    guess: "Look at the marble between two ledges. Does it always fall at the same speed?",
    after: "The marble falls faster and faster, because gravity adds a little to its speed in every picture. One more thing is not what you see: the marble never moves down at all. It stays at one height, and the ledges go up.",
    ask: "On the Moon, gravity is six times weaker. What would the marble do there?",
    answer: "The marble falls slowly and bounces high, like an astronaut who jumps. The bounce itself has not changed. With less gravity, the marble needs longer to stop going up, and longer to come down again.",
    shows: "An orange marble falling between blue ledges",
    code: `import random
import time
import turtle    # a pen that we can steer

gravity = 0.06

bounce = 2.5    # how fast up from a ledge
pause = 0.02    # seconds between two pictures

turtle.hideturtle()
turtle.tracer(0)    # show nothing until update()

# Seven ledges, one under another. For each: how far across, by chance, and how far up. Every ledge is 90 long.
ledges = []
for number in range(7):
    across = random.randint(-190, 100)
    ledges.append([across, 20 - 80 * number])

# Three numbers for the marble: how far across, how fast sideways, and how fast down.
across = -190
sideways = 1
down = 0

while True:    # for ever, until you press Stop
    # Gravity makes a falling thing fall a little faster at every moment.
    down = down + gravity
    across = across + sideways

    # At the edge of the picture, turn back.
    if abs(across) > 190:
        sideways = -sideways

    # A picture can't be endless. So the marble stays at one height, and the ledges go up instead. To our eyes, the marble falls.
    for ledge in ledges:
        was = ledge[1]
        ledge[1] = ledge[1] + down

        # Did this ledge just meet the marble? Then the marble goes up, not down, and off to one side by chance.
        above = ledge[0] < across < ledge[0] + 90
        if above and was < 100 <= ledge[1]:
            ledge[1] = 100
            down = -bounce
            sideways = random.uniform(-2, 2)

        # Is this ledge gone, over the top? Then use it again, below all the others.
        if ledge[1] > 240:
            ledge[0] = random.randint(-190, 100)
            ledge[1] = ledge[1] - 560

    # Rub everything out, and draw all of it in its new place.
    turtle.clear()
    turtle.pencolor("royalblue")
    turtle.pensize(4)
    for ledge in ledges:
        turtle.teleport(ledge[0], ledge[1])
        turtle.forward(90)
    turtle.teleport(across, 115)
    turtle.dot(26, "chocolate")
    turtle.update()
    time.sleep(pause)`,
  },
  {
    id: "walks", name: "Random walks", change: "100", to: "400",
    title: "Why does ink spread in water?",
    about: "Put a drop of ink in still water. Nobody stirs, and still the colour spreads. Why? The water pushes every tiny piece of ink about, this way and that, by chance. Here each piece is a walker with a coin: heads is a step up, and tails is a step down. First you will see one walker, step by step, and then forty together.",
    guess: "After 100 steps, how far from the middle line will most walkers be?",
    after: "Most walkers are still near the middle, because a step up is often undone by a step down. The grey bar shows how far away the average walker is: about 8 steps, after 100 tosses. Nobody can say where one walker will end. But the crowd spreads out in much the same way every time.",
    ask: "With four times as many steps, will the walkers get four times as far?",
    answer: "No, only about twice as far: about 16 steps, where 100 tosses took them about 8. To get twice as far, a walker with no plan needs four times as many steps. To get three times as far, nine times as many.",
    shows: "Forty coloured paths, starting together at the left and spreading out to the right",
    code: `import random
import time
import turtle    # a pen that we can steer

steps = 100

walkers = 40
pause = 0.1    # seconds between two steps

turtle.hideturtle()
turtle.tracer(0)    # show nothing until update()
writer = turtle.Turtle()
writer.hideturtle()

# Every walk goes from left to right, 400 in all. So the more steps there are, the shorter each one is. Up and down, a step is always 7.
across = 400 / steps
height = 7

# We write above the walks. More steps go higher.
top = 125 + steps / 2

# A line along the middle, where everyone starts.
turtle.pencolor("gray")
turtle.teleport(-200, 0)
turtle.goto(200, 0)

def new_walker(colour):
    # A walker is a turtle: a dot with a pen, who leaves a line behind.
    walker = turtle.Turtle()
    walker.shape("circle")
    walker.shapesize(0.4)
    walker.color(colour)
    walker.pensize(2)
    walker.teleport(-200, 0)
    return walker

def take_a_step(walker):
    # Toss a coin. Heads is up, and tails is down.
    coin = random.choice(["heads", "tails"])
    if coin == "heads":
        up = height
    else:
        up = -height
    walker.goto(walker.xcor() + across,
                walker.ycor() + up)
    return coin

def write(words):
    writer.clear()
    writer.teleport(-200, top)
    writer.write(words,
                 font=("Arial", 18, "bold"))

# PART 1. One walker, slowly. Can you guess the next one?
first = new_walker("chocolate")
for step in range(15):
    write(take_a_step(first))
    turtle.update()
    time.sleep(0.6)
first.clear()
first.hideturtle()
write(f"Now {walkers} walkers")

# PART 2. A crowd. In each step, every walker tosses a coin of their own.
colours = ["royalblue", "teal", "chocolate",
           "mediumorchid"]
crowd = []
for number in range(walkers):
    colour = random.choice(colours)
    crowd.append(new_walker(colour))
for step in range(steps):
    for walker in crowd:
        take_a_step(walker)
    turtle.update()
    time.sleep(pause)

# PART 3. How far did they get? Measure how far each walker is from the middle line, and find the average.
total = 0
for walker in crowd:
    # Far down is as far as far up, and abs() makes a number below zero into one above.
    away = abs(walker.ycor())

    # Divide by the height of a step, to count in steps.
    total = total + away / height
average = total / walkers

# Draw a bar at the end, as far up and as far down as the average walker.
turtle.pencolor("gray")
turtle.pensize(8)
turtle.teleport(208, average * height)
turtle.goto(208, -average * height)
write(f"Average distance: {average:.0f} steps")
turtle.update()`,
  },
];
