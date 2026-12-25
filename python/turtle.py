"""Python's turtle, drawing on dewcode's canvas.

Python's own turtle opens a window, which a browser hasn't got, so Pyodide
leaves it out. This one has the same names and does the same sums: a program
written here draws the same picture anywhere else Python runs. What can't be
done here is in _LEFT_OUT, and says so when it is called.

It is found as any module is, after the student's own folder, so a turtle.py of
theirs is used in its place, as it would be elsewhere. For the same reason this
imports nothing that isn't loaded before their folder can be seen.
"""

import math

import dewcode_canvas as canvas


class TurtleGraphicsError(Exception):
    """Something the turtle was asked for that it hasn't got."""


class Terminator(Exception):
    """What Python's own turtle raises once its window is shut. It never is here."""


class Vec2D(tuple):
    """A place, as (x, y), or a step from one place to another."""

    def __new__(cls, x, y):
        return tuple.__new__(cls, (x, y))

    def __add__(self, other):
        return Vec2D(self[0] + other[0], self[1] + other[1])

    def __sub__(self, other):
        return Vec2D(self[0] - other[0], self[1] - other[1])

    def __mul__(self, other):
        if isinstance(other, Vec2D):
            return self[0] * other[0] + self[1] * other[1]
        return Vec2D(self[0] * other, self[1] * other)

    def __rmul__(self, other):
        return Vec2D(self[0] * other, self[1] * other) if isinstance(other, (int, float)) else NotImplemented

    def __neg__(self):
        return Vec2D(-self[0], -self[1])

    def __abs__(self):
        return math.hypot(*self)

    def rotate(self, angle):
        """This step, turned to the left by angle in degrees."""
        c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        return Vec2D(self[0] * c - self[1] * s, self[1] * c + self[0] * s)

    def __repr__(self):
        return f"({self[0]:.2f},{self[1]:.2f})"


# ---------------------------------------------------------------- shapes and colours

def _both_sides(half):
    return [*half, *((x, -y) for x, y in reversed(half) if y)]


# The turtle's shapes as they are when it faces right, along x.
_SHAPES = {
    "arrow": [(0, 10), (10, 0), (0, -10)],
    "blank": [],
    "circle": [(10 * math.cos(math.radians(a)), 10 * math.sin(math.radians(a))) for a in range(0, 360, 18)],
    "classic": [(0, 0), (-9, 5), (-7, 0), (-9, -5)],
    "square": [(10, 10), (10, -10), (-10, -10), (-10, 10)],
    "triangle": [(-5.77, 10), (11.55, 0), (-5.77, -10)],
    "turtle": _both_sides([
        (17, 0), (16.4, 1.6), (14.6, 2.6), (12.4, 2.3), (10.6, 1.6),                    # its head
        (9.4, 4.2), (11.4, 7.4), (10.6, 9.6), (8.4, 9.6), (6.4, 7),                     # a front leg
        (3.2, 8), (-0.8, 8.2), (-4.4, 7.2), (-6.4, 9.4), (-8.6, 8.8), (-8.4, 5.2),      # its shell, and a back leg
        (-9.8, 1.6), (-12.6, 0),                                                        # its tail
    ]),
}
_SPEEDS = {"fastest": 0, "fast": 10, "normal": 6, "slow": 3, "slowest": 1}

# The names a browser and Python's turtle share.
_NAMES = frozenset("""
aliceblue antiquewhite aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue
chartreuse chocolate coral cornflowerblue cornsilk cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey
darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray
darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen
gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred ivory khaki lavender
lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey
lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow limegreen linen
magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen
mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olivedrab orange
orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple
red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna skyblue slateblue slategray slategrey snow
springgreen steelblue tan thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen
aqua crimson fuchsia indigo lime olive silver teal
""".split())


def _colour(given):
    """A colour as it is kept: a name or "#rrggbb"."""
    if len(given) == 1:
        given = given[0]
    if isinstance(given, str):
        if given.replace(" ", "").lower() in _NAMES:
            return given
        digits = given.removeprefix("#")
        if given.startswith("#") and len(digits) in (3, 6) and all(d in "0123456789abcdefABCDEF" for d in digits):
            return "#" + (digits if len(digits) == 6 else "".join(d * 2 for d in digits))
        raise TurtleGraphicsError(f"bad color string: {given}")
    try:
        parts = [round(255 * part / _screen._most) for part in given]
        if len(parts) == 3 and all(0 <= part <= 255 for part in parts):
            return "#" + "".join(f"{part:02x}" for part in parts)
    except TypeError:
        pass
    raise TurtleGraphicsError(f"bad color sequence: {given}")


def _said(colour):
    """A colour as pencolor() gives it: a name, or its red, green and blue."""
    if not colour.startswith("#"):
        return colour
    return tuple(int(colour[i:i + 2], 16) * _screen._most / 255 for i in (1, 3, 5))


def _place(x, y):
    """Where a place given as x, y, as (x, y) or as another turtle is."""
    if isinstance(x, Turtle):
        return x._at
    return tuple(x) if y is None else (x, y)


# ---------------------------------------------------------------- the turtle

class Turtle:
    """A turtle with a pen. forward() walks, left() and right() turn, and a line is left behind."""

    def __init__(self, shape="classic", undobuffersize=1000, visible=True):
        self._start(shape, visible)
        self._look()

    def _start(self, shape="classic", visible=True):
        if shape not in _SHAPES:
            raise TurtleGraphicsError(f"There is no shape named {shape}")
        self._shape, self._stretch, self._shown = shape, (1, 1, 1), visible
        self._pen = self._fill = "black"
        self._width, self._speed = 1, 3
        self._unit = 1             # how many degrees there are in what angles are given in
        self._to_middle()

    def _to_middle(self):
        self._who = None           # its number in the drawing, once it is in it
        self._at = (0.0, 0.0)
        self._facing = 90.0 if _screen._mode == "logo" else 0.0   # degrees, to the left from along x
        self._down = True
        self._filling = None       # while a shape is made to fill: where it began among the pieces, and its corners

    def _rest(self):
        """A new drawing begins. A turtle that an earlier cell made keeps the pen
        it was given there. The one that forward() alone moves is as new, or
        the same cell run twice could draw two different pictures."""
        if self is _first:
            self._start()
        else:
            self._to_middle()

    # ------------------------------------------------------------ what the page is told

    def _join(self):
        if self._who is None:
            self._who = canvas.now.join(self)
            self._look()

    def _add(self, do, **what):
        self._join()
        canvas.now.add(do, who=self._who, **what)

    def _look(self):
        if self._who is None:
            self._join()
            return
        wide, long, edge = self._stretch
        canvas.now.add("look", who=self._who, at=self._at, heading=self._facing, shown=self._shown,
                       shape=[(x * long, y * wide) for x, y in _SHAPES[self._shape]],
                       colour=self._css(self._pen), fill=self._css(self._fill), width=edge)

    @staticmethod
    def _css(colour):
        return colour.replace(" ", "").lower()

    def _ms(self, hops):
        """How long a step takes. Python's turtle takes it in hops, more of them the slower it is."""
        now = canvas.now
        return round((now.delay + 6) * (1 + int(hops)) / now.every) if self._speed and now.every else 0

    def _go(self, x, y, **more):
        self._join()
        was, self._at = self._at, (float(x), float(y))
        across, up = canvas.now.scales
        ms = self._ms(math.hypot((self._at[0] - was[0]) * across, (self._at[1] - was[1]) * up) / (3 * 1.1 ** self._speed * self._speed)) if self._speed else 0
        if self._down:
            self._add("line", **{"from": was, "to": self._at}, colour=self._css(self._pen), width=self._width, ms=ms, **more)
        else:
            self._add("move", **{"from": was, "to": self._at}, ms=ms)
        if self._filling:
            self._filling[1].append(self._at)

    def _turn(self, degrees, ms=None):
        self._join()
        was, self._facing = self._facing, (self._facing + degrees) % 360
        if ms is None:
            ms = self._ms(abs(degrees) / (3 * self._speed)) if self._speed else 0
        self._add("turn", **{"from": was, "to": was + degrees}, ms=ms)

    def _points(self):
        """The turtle's shape, where it now is."""
        wide, long, _ = self._stretch
        across, up = canvas.now.scales   # it is as large as ever, whatever numbers the canvas goes from and to
        turn = math.radians(canvas.facing(self._facing, (across, up)))
        c, s = math.cos(turn), math.sin(turn)
        return [(self._at[0] + (x * long * c - y * wide * s) / across, self._at[1] + (x * long * s + y * wide * c) / up) for x, y in _SHAPES[self._shape]]

    def _walk(self, distance, **more):
        turn = math.radians(self._facing)
        self._go(self._at[0] + distance * math.cos(turn), self._at[1] + distance * math.sin(turn), **more)

    # ------------------------------------------------------------ walking and turning

    def forward(self, distance):
        """Walk forward."""
        self._walk(distance)

    def back(self, distance):
        """Walk backward, still facing the same way."""
        self.forward(-distance)

    def left(self, angle):
        """Turn to the left, on the spot."""
        self._turn(angle * self._unit)

    def right(self, angle):
        """Turn to the right, on the spot."""
        self._turn(-angle * self._unit)

    def goto(self, x, y=None):
        """Go straight to a place. The middle is 0, 0."""
        self._go(*_place(x, y))

    def teleport(self, x=None, y=None, *, fill_gap=False):
        """Go to a place without drawing a line."""
        down, filling = self._down, bool(self._filling) and not fill_gap
        if filling:
            self.end_fill()
        self._down = False
        self._go(self._at[0] if x is None else x, self._at[1] if y is None else y)
        self._down = down
        if filling:
            self.begin_fill()

    def setx(self, x):
        """Go to this x, at the same height."""
        self._go(x, self._at[1])

    def sety(self, y):
        """Go to this height, y, at the same x."""
        self._go(self._at[0], y)

    def setheading(self, to_angle):
        """Turn to face this way: 0 is right, 90 is up, 180 is left and 270 is down."""
        whole = 360 / self._unit
        angle = (to_angle - self.heading()) * (-1 if _screen._mode == "logo" else 1)
        self.left((angle + whole / 2) % whole - whole / 2)

    def home(self):
        """Go back to the middle, and face right."""
        self.goto(0, 0)
        self.setheading(0)

    def circle(self, radius, extent=None, steps=None):
        """Walk round a circle, whose middle is to the left. extent is how much of it, in degrees."""
        whole = 360 / self._unit
        extent = whole if extent is None else extent
        if steps is None:
            steps = 1 + int(min(11 + abs(radius) / 6, 59) * abs(extent) / whole)
        turn = extent / steps * self._unit
        step = 2 * radius * math.sin(math.radians(turn / 2))
        if radius < 0:
            step, turn = -step, -turn
        self._turn(turn / 2, 0)
        for n in range(steps):
            self._walk(step, **({"on": True} if n else {}))   # one line, however many steps it takes
            self._turn(turn, 0)
        self._turn(-turn / 2, 0)

    def dot(self, size=None, *color):
        """Leave a round dot here."""
        if not color and isinstance(size, (str, tuple)):
            size, color = None, (size,)
        size = max(self._width + 4, 2 * self._width) if size is None else size
        self._add("dot", at=self._at, size=size, colour=self._css(_colour(color) if color else self._pen))

    def stamp(self):
        """Leave the turtle's shape here."""
        self._add("stamp", points=self._points(), colour=self._css(self._pen), fill=self._css(self._fill), width=self._stretch[2])
        return len(canvas.now.pieces)

    def speed(self, speed=None):
        """How fast to draw: 1 is slow, 10 is fast, and 0 shows the drawing at once."""
        if speed is None:
            return self._speed
        speed = _SPEEDS.get(speed, speed)
        self._speed = round(speed) if 0.5 < speed < 10.5 else 0
        self._join()
        canvas.now.set_pace()

    # ------------------------------------------------------------ where it is

    def position(self):
        """Where the turtle is, as (x, y)."""
        return Vec2D(*self._at)

    def xcor(self):
        """How far right of the middle the turtle is."""
        return self._at[0]

    def ycor(self):
        """How far above the middle the turtle is."""
        return self._at[1]

    def _angle(self, degrees):
        """An angle as the student gives them."""
        angle = round(degrees, 10) % 360
        return ((90 - angle) % 360 if _screen._mode == "logo" else angle) / self._unit

    def heading(self):
        """Which way the turtle faces: 0 is right, 90 is up."""
        return self._angle(self._facing)

    def towards(self, x, y=None):
        """The way to face to look at a place, or at another turtle."""
        there = _place(x, y)
        return self._angle(math.degrees(math.atan2(there[1] - self._at[1], there[0] - self._at[0])))

    def distance(self, x, y=None):
        """How far away a place, or another turtle, is."""
        return math.dist(self._at, _place(x, y))

    def degrees(self, fullcircle=360.0):
        """Give angles in degrees, or in any other number to a full turn."""
        self._unit = 360 / fullcircle

    def radians(self):
        """Give angles in radians."""
        self.degrees(math.tau)

    # ------------------------------------------------------------ the pen

    def pendown(self):
        """Put the pen down: walking draws a line."""
        self._down = True

    def penup(self):
        """Lift the pen: walking draws nothing."""
        self._down = False

    def isdown(self):
        """Whether the pen is down."""
        return self._down

    def pensize(self, width=None):
        """How wide the pen's line is."""
        if width is None:
            return self._width
        self._width = width

    def color(self, *args):
        """The colour of the pen, and of filled shapes: color("teal"), or color("black", "gold") for one each."""
        if not args:
            return _said(self._pen), _said(self._fill)
        pen, fill = args if len(args) == 2 else (args, args)
        self._pen, self._fill = (_colour(c if len(args) != 2 else (c,)) for c in (pen, fill))
        self._look()

    def pencolor(self, *args):
        """The colour of the pen."""
        if not args:
            return _said(self._pen)
        self._pen = _colour(args)
        self._look()

    def fillcolor(self, *args):
        """The colour of filled shapes."""
        if not args:
            return _said(self._fill)
        self._fill = _colour(args)
        self._look()

    def filling(self):
        """Whether a shape to fill has begun."""
        return self._filling is not None

    def begin_fill(self):
        """Begin a shape to fill."""
        self._join()
        self._filling = (len(canvas.now.pieces), [self._at])

    def end_fill(self):
        """Fill the shape drawn since begin_fill()."""
        if self._filling:
            under, points = self._filling
            if len(points) > 2:
                self._add("fill", points=points, colour=self._css(self._fill), under=under)
        self._filling = None

    def write(self, arg, move=False, align="left", font=("Arial", 8, "normal")):
        """Write words here."""
        name, points, *kind = font if isinstance(font, (tuple, list)) else (font, 8)
        kind = " ".join(map(str, kind)).lower()
        size = abs(points) * 4 / 3   # a font's size is given in points, and there are 96 px to an inch
        lines = str(arg).split("\n")
        wide = [round(0.55 * size * len(line), 1) for line in lines]
        across, up = canvas.now.scales
        for n, line in enumerate(reversed(lines)):
            self._add("write", at=(self._at[0], self._at[1] + size * (0.22 + 1.15 * n) / up), words=line, align=align.lower(), wide=wide[-1 - n],
                      font=str(name), size=size, bold="bold" in kind, italic="italic" in kind, colour=self._css(self._pen))
        if move:
            self._go(self._at[0] + max(wide) * {"left": 1, "center": 0.5, "right": 0}[align.lower()] / across, self._at[1])

    def clear(self):
        """Rub out what this turtle has drawn."""
        self._add("clear")

    def reset(self):
        """Rub out what this turtle has drawn, and begin again in the middle with a new pen."""
        self.clear()
        who = self._who
        self._start()
        self._who = who
        self._look()

    # ------------------------------------------------------------ how it looks

    def showturtle(self):
        """Show the turtle."""
        self._shown = True
        self._look()

    def hideturtle(self):
        """Hide the turtle. It still draws."""
        self._shown = False
        self._look()

    def isvisible(self):
        """Whether the turtle is shown."""
        return self._shown

    def shape(self, name=None):
        """The turtle's shape: "turtle", "arrow", "circle", "square", "triangle" or "classic"."""
        if name is None:
            return self._shape
        if name not in _SHAPES:
            raise TurtleGraphicsError(f"There is no shape named {name}")
        self._shape = name
        self._look()

    def shapesize(self, stretch_wid=None, stretch_len=None, outline=None):
        """How many times larger the turtle is: across, along, and the line round it."""
        if stretch_wid is stretch_len is outline is None:
            return self._stretch
        wide, long, edge = self._stretch
        if stretch_wid is not None:
            wide, long = stretch_wid, stretch_wid
        self._stretch = (wide, long if stretch_len is None else stretch_len, edge if outline is None else outline)
        self._look()

    def clone(self):
        """Another turtle, the same as this one and in the same place."""
        twin = object.__new__(type(self))
        twin.__dict__.update(self.__dict__, _who=None, _filling=None)
        twin._look()
        return twin

    def getturtle(self):
        """This turtle."""
        return self

    def getscreen(self):
        """What the turtle draws on."""
        return _screen

    fd, bk, backward, lt, rt = forward, back, back, left, right
    setpos = setposition = goto
    seth, pos = setheading, position
    pd, down, pu, up, width = pendown, pendown, penup, penup, pensize
    st, ht, turtlesize, getpen = showturtle, hideturtle, shapesize, getturtle


Pen = Turtle


# ---------------------------------------------------------------- what it draws on

class _Screen:
    """The canvas, with the names Python's turtle gives its window."""

    _most = 1.0            # colormode(): what the most of a colour is
    _mode = "standard"

    def bgcolor(self, *args):
        """The colour of the canvas."""
        if not args:
            return _said(canvas.now.paper)
        colour = _colour(args)
        canvas.now.paper = Turtle._css(colour)
        canvas.now.add("paper", who=None, colour=canvas.now.paper)

    def colormode(self, cmode=None):
        """Whether a colour's red, green and blue go up to 1 or to 255."""
        if cmode is None:
            return self._most
        if cmode in (1.0, 255):
            self._most = cmode

    def mode(self, mode=None):
        """"standard"; "logo", where a turtle starts facing up and angles go to the right; or "world", for setworldcoordinates()."""
        if mode is None:
            return "world" if canvas.now.world else self._mode
        if mode.lower() not in ("standard", "logo", "world"):
            raise TurtleGraphicsError(f"No turtle-graphics-mode {mode}")
        if mode.lower() == "world":
            self._mode = "standard"   # as far as angles go
            wide, high = self.window_width() / 2, self.window_height() / 2
            canvas.now.show_world((-wide, -high, wide, high))
        else:
            self._mode = mode.lower()
            if canvas.now.world:
                canvas.now.show_world(None)
        self.resetscreen()

    def setworldcoordinates(self, llx, lly, urx, ury):
        """Choose the numbers the canvas goes from and to: left, bottom, right, top."""
        if llx == urx or lly == ury:
            raise TurtleGraphicsError("The canvas has to go from one number to another, across and up")
        if not canvas.now.world:
            self.mode("world")
        canvas.now.show_world((llx, lly, urx, ury))

    def setup(self, width=0.5, height=0.75, startx=None, starty=None):
        """How large the canvas is, in the turtle's steps."""
        # A share of the screen, such as 0.5, means nothing here.
        size = (width if width and width > 1 else self.window_width(), height if height and height > 1 else self.window_height())
        if max(width or 0, height or 0) > 1:
            canvas.now.window = size
            canvas.now.add("window", who=None, size=size)

    def screensize(self, canvwidth=None, canvheight=None, bg=None):
        """The canvas is as large as the drawing, so this only takes a colour for it."""
        if bg is not None:
            self.bgcolor(bg)
        if canvwidth is canvheight is bg is None:
            return (400, 300)

    def window_width(self):
        """How wide the canvas is."""
        return canvas.now.window[0] if canvas.now.window else canvas.SIDE

    def window_height(self):
        """How high the canvas is."""
        return canvas.now.window[1] if canvas.now.window else canvas.SIDE

    def title(self, titlestring):
        """The drawing's name, which a screen reader says."""
        canvas.now.title = str(titlestring)

    def tracer(self, n=None, delay=None):
        """tracer(0) shows nothing until update(), or until the program ends."""
        if n is None:
            return canvas.now.every
        canvas.now.every = max(0, int(n))
        canvas.now.set_pace()
        if delay is not None:
            canvas.now.delay = delay

    def delay(self, delay=None):
        """How long to wait between one step and the next, in thousandths of a second."""
        if delay is None:
            return canvas.now.delay
        canvas.now.delay = delay
        canvas.now.set_pace()

    def update(self):
        """Show everything drawn so far."""
        if not canvas.now.every:
            canvas.now.add("wait", who=None, ms=16)
        canvas.now.send()

    def clearscreen(self):
        """Rub out everything, turtles too."""
        if canvas.now.pieces:
            canvas.now.add("clear", who=None)
        for turtle in canvas.now.turtles:
            turtle._start()
        canvas.now.turtles.clear()
        self.bgcolor("white")

    def resetscreen(self):
        """Send every turtle back to the middle, with nothing drawn."""
        for turtle in canvas.now.turtles:
            turtle.reset()

    def turtles(self):
        """The turtles on the canvas."""
        return list(canvas.now.turtles)

    def textinput(self, title, prompt):
        """Ask for words, under the cell."""
        canvas.now.send()
        return input(f"{prompt} ")

    def numinput(self, title, prompt, default=None, minval=None, maxval=None):
        """Ask for a number, under the cell."""
        while True:
            typed = self.textinput(title, prompt)
            if not typed.strip() and default is not None:
                return float(default)
            try:
                number = float(typed)
            except ValueError:
                print("That isn't a number.")
                continue
            if minval is not None and number < minval:
                print(f"The smallest number allowed is {minval}.")
            elif maxval is not None and number > maxval:
                print(f"The largest number allowed is {maxval}.")
            else:
                return number

    def done(self):
        """Programs for a window end with this, to keep the window open. Here there is nothing to wait for."""
        canvas.now.send()

    clear, reset = clearscreen, resetscreen
    mainloop = exitonclick = bye = done


_screen = _Screen()


def Screen():
    """The canvas."""
    return _screen


# ---------------------------------------------------------------- what is left out

_WAITS = "The canvas shows what a program draws. It can't yet wait for a key, a click or a timer."
_LEFT_OUT = {
    **dict.fromkeys(("listen", "onkey", "onkeypress", "onkeyrelease", "onclick", "onscreenclick", "ondrag", "onrelease", "ontimer"), _WAITS),
    **dict.fromkeys(("undo", "undobufferentries", "setundobuffer", "clearstamp", "clearstamps"), "To take a step back, put # in front of its line and run the code again."),
    **dict.fromkeys(("addshape", "register_shape", "getshapes", "begin_poly", "end_poly", "get_poly", "get_shapepoly", "Shape"), "The shapes here are turtle, arrow, circle, square, triangle and classic."),
    **dict.fromkeys(("tilt", "tiltangle", "shearfactor", "shapetransform", "resizemode"), "shapesize() makes the turtle larger or smaller."),
    **dict.fromkeys(("pen",), "Use pencolor(), pensize(), penup() and pendown()."),
    **dict.fromkeys(("bgpic", "getcanvas"), "There is a canvas here, and no window."),
}


def _left_out(name, why):
    def cannot(*_args, **_kwargs):
        raise NotImplementedError(f"dewcode's turtle has no {name}(). {why}")
    cannot.__name__ = cannot.__qualname__ = name
    cannot.__doc__ = f"Not in dewcode's turtle. {why}"
    return cannot


for _name, _why in _LEFT_OUT.items():
    globals()[_name] = _left_out(_name, _why)
    for _class in (Turtle, _Screen):
        setattr(_class, _name, globals()[_name])

# forward(100), with no turtle named, moves this one. It comes to the canvas
# with the first thing asked of it, and not when turtle is imported.
_first = object.__new__(Turtle)
_first._start()

for _owner in (_screen, _first):   # clear and reset are the turtle's
    for _name in dir(type(_owner)):
        if not _name.startswith("_") and _name not in _LEFT_OUT:
            globals()[_name] = getattr(_owner, _name)

__all__ = [_name for _name in globals() if not _name.startswith("_") and _name not in ("math", "canvas")]
