// A drawing, as Python sends it (python/dewcode_canvas.py): the turtle's steps
// in the order it took them, and what follows from them. How much room they
// need, how fast to show them, and which can still be seen.
//
// Places are the turtle's own: 0, 0 is the middle, and up is more. On the canvas
// one of its steps is one step too, unless setworldcoordinates() has said which
// numbers the canvas goes from and to: a "world". How wide a line is, how large
// a dot or a letter, is in the canvas's steps whatever the world.

const LONGEST = 6000;   // ms a drawing takes to watch, unless the student's code sets its pace

// How many of the canvas's steps one of the turtle's is, across and up.
export function scalesOf(world) {
  if (!world) return [1, 1];
  const [left, bottom, right, top] = world.at;
  return [world.size[0] / (right - left), world.size[1] / (top - bottom)];
}

// Which way a turtle is seen to face, in degrees, where across and up are not
// stretched alike.
export function facing(degrees, [across, up]) {
  if (across === up && up > 0) return degrees;
  const turn = (degrees * Math.PI) / 180;
  return (Math.atan2(Math.sin(turn) * up, Math.cos(turn) * across) * 180) / Math.PI;
}

// Where a piece leaves a mark: the places it goes to, and how far round them.
// Nothing for a piece that leaves none.
function marked(piece) {
  switch (piece.do) {
    case "line": return [[piece.from, piece.to], piece.width / 2];
    case "dot": return [[piece.at], piece.size / 2];
    case "fill": return [piece.points, 0];
    case "stamp": return [piece.points, piece.width];
    case "write": {
      const start = piece.at[0] - piece.wide * { left: 0, center: 0.5, right: 1 }[piece.align];
      return [[[start, piece.at[1]], [start + piece.wide, piece.at[1] + piece.size]], 0];
    }
    default: return null;
  }
}

export function newDrawing() {
  const pieces = [];
  const reaches = new Map();   // turtle -> how far its shape goes from where it is; none while it is hidden
  let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
  let size = null;           // what setup() asked for
  let world = null;          // and setworldcoordinates(), last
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
    const [places, round] = marked(piece) || [[]];
    for (const place of places) reach(place, round);
    switch (piece.do) {
      case "look": {
        const far = Math.max(0, ...piece.shape.map(([x, y]) => Math.hypot(x, y)));
        reaches.set(piece.who, piece.shown ? far : 0);
        if (piece.shown) reach(piece.at, far);
        break;
      }
      case "line":
      case "move": if (reaches.get(piece.who)) reach(piece.to, reaches.get(piece.who)); break;
      case "window": size = piece.size; break;
      case "world": world = piece.at && piece; break;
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
    // Where to look from, in a room of this many px: which of the canvas's
    // places is in the middle, and how many px a step takes. A step is one px,
    // as in a window of Python's, so that twice as far looks twice as far, and
    // 0, 0 is in the middle. A drawing with no room for that is looked at from
    // its own middle, and from further off if it has to be.
    view(width, height, world = null) {
      if (world) {
        const [across, up] = scalesOf(world);
        return { x: ((world.at[0] + world.at[2]) / 2) * across, y: ((world.at[1] + world.at[3]) / 2) * up, scale: Math.min(1, width / world.size[0], height / world.size[1]) };
      }
      if (size) return { x: 0, y: 0, scale: Math.min(1, width / size[0], height / size[1]) };
      if (left > right || (Math.max(-left, right) <= width / 2 && Math.max(-bottom, top) <= height / 2)) return { x: 0, y: 0, scale: 1 };
      return { x: (left + right) / 2, y: (bottom + top) / 2, scale: Math.min(1, width / (right - left), height / (top - bottom)) };
    },
    // Whether anything drawn is in a room of this many px, looked at from there.
    isIn({ x, y, scale }, width, height) {
      const scales = scalesOf(world);
      const room = [[x, width / 2 / scale], [y, height / 2 / scale]];
      const marks = pieces.map(marked).filter(Boolean);
      return !marks.length || marks.some(([places, round]) => room.every(([middle, half], i) => {
        const along = places.map((place) => place[i] * scales[i]);
        return along.some((n) => n + round >= middle - half) && along.some((n) => n - round <= middle + half);
      }));
    },
  };
}

// Follows a drawing from its start: what each turtle looks like and where it
// is, and what has been rubbed out.
export function follower() {
  const turtles = new Map();
  const cleared = new Map();   // turtle, or null for all of them -> the piece that rubbed out what came before it
  return {
    turtles,
    paper: "white",
    world: null,
    canBeSeen: (piece, n) => n > Math.max(cleared.get(piece.who) ?? -1, cleared.get(null) ?? -1),
    take(piece, n) {
      const turtle = turtles.get(piece.who);
      if (piece.do === "look") turtles.set(piece.who, piece);
      else if (piece.do === "line" || piece.do === "move") turtles.set(piece.who, { ...turtle, at: piece.to });
      else if (piece.do === "turn") turtles.set(piece.who, { ...turtle, heading: piece.to });
      else if (piece.do === "paper") this.paper = piece.colour;
      else if (piece.do === "world") this.world = piece.at && piece;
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
