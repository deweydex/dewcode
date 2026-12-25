// A drawing, as Python sends it (python/dewcode_canvas.py): the turtle's steps
// in the order it took them, and what follows from them. How much room they
// need, how fast to show them, and which can still be seen.
//
// Places are the turtle's own: 0, 0 is the middle, and up is more.

const ROOM = 200;       // the turtle's steps in sight, at least, however small the drawing
const LONGEST = 6000;   // ms a drawing takes to watch, unless the student's code sets its pace
const LARGEST = 2.5;    // px to one of the turtle's steps, at most

export function newDrawing() {
  const pieces = [];
  const reaches = new Map();   // turtle -> how far its shape goes from where it is; none while it is hidden
  let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
  let size = null;           // what setup() asked for
  let ms = 0;
  let own = false;

  function reach([x, y], round = 0) {
    left = Math.min(left, x - round);
    right = Math.max(right, x + round);
    bottom = Math.min(bottom, y - round);
    top = Math.max(top, y + round);
  }

  function add(piece) {
    pieces.push(piece);
    ms += piece.ms || 0;
    switch (piece.do) {
      case "look": {
        const far = Math.max(0, ...piece.shape.map(([x, y]) => Math.hypot(x, y)));
        reaches.set(piece.who, piece.shown ? far : 0);
        if (piece.shown) reach(piece.at, far);
        break;
      }
      case "line":
        reach(piece.from, piece.width / 2);
        reach(piece.to, Math.max(piece.width / 2, reaches.get(piece.who) || 0));
        break;
      case "move": if (reaches.get(piece.who)) reach(piece.to, reaches.get(piece.who)); break;
      case "dot": reach(piece.at, piece.size / 2); break;
      case "stamp": for (const point of piece.points) reach(point, piece.width); break;
      case "write": {
        const start = piece.at[0] - piece.wide * { left: 0, center: 0.5, right: 1 }[piece.align];
        reach([start, piece.at[1]]);
        reach([start + piece.wide, piece.at[1] + piece.size]);
        break;
      }
      case "window": size = piece.size; break;
      case "pace": own = true; break;
      // no default
    }
  }

  return {
    pieces,
    add: (more) => { for (const piece of more) add(piece); },
    // How many of its own ms the drawing goes through in one of ours.
    pace: () => (own ? 1 : Math.max(1, ms / LONGEST)),
    // Whether there is anything to watch.
    moves: () => ms > 0,
    // Where to look from, for all of it to fit in a room of this many px:
    // what is in the middle, and how many px a step takes.
    view(width, height) {
      if (size) return { x: 0, y: 0, scale: scaleOf(width / size[0], height / size[1]) };
      if (left > right) return { x: 0, y: 0, scale: scaleOf(width / ROOM, height / ROOM) };
      return {
        x: (left + right) / 2, y: (bottom + top) / 2,
        scale: scaleOf(width / Math.max(ROOM, right - left), height / Math.max(ROOM, top - bottom)),
      };
    },
  };
}

const scaleOf = (across, up) => Math.max(0.001, Math.min(across, up, LARGEST));

// Follows a drawing from its start: what each turtle looks like and where it
// is, and what has been rubbed out.
export function follower() {
  const turtles = new Map();
  const cleared = new Map();   // turtle, or null for all of them -> the piece that rubbed out what came before it
  return {
    turtles,
    paper: "white",
    canBeSeen: (piece, n) => n > Math.max(cleared.get(piece.who) ?? -1, cleared.get(null) ?? -1),
    take(piece, n) {
      const turtle = turtles.get(piece.who);
      if (piece.do === "look") turtles.set(piece.who, piece);
      else if (piece.do === "line" || piece.do === "move") turtles.set(piece.who, { ...turtle, at: piece.to });
      else if (piece.do === "turn") turtles.set(piece.who, { ...turtle, heading: piece.to });
      else if (piece.do === "paper") this.paper = piece.colour;
      else if (piece.do === "clear") {
        cleared.set(piece.who, n);
        if (piece.who === null) turtles.clear();
      }
    },
  };
}

// A step while it is being taken, part of the way through: 0 to 1.
const between = (from, to, part) => from + (to - from) * part;
export function partOf(piece, part) {
  if (piece.do === "turn") return { ...piece, to: between(piece.from, piece.to, part) };
  if (!piece.to) return piece;
  return { ...piece, to: [0, 1].map((i) => between(piece.from[i], piece.to[i], part)) };
}
