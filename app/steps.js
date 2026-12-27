// A cell's run, to step through: what python/dewcode_steps.py kept of it, as
// what there is to see at each step. A step is a line that has run, so all of
// this is as it was just after that line.
//
//   const run = stepsOf(json);
//   run.count             how many steps there are
//   run.lastError         the step the last error came at, or -1
//   run.turns             the steps at which a turn of a loop begins, of loops in no other
//   run.draws             whether it drew anything
//   run.at(n)             the step n, counted from 0:
//     lines       [first, last], the line that has run, or null
//     elsewhere   the code those lines are in, { title, source }, or null for the cell's own
//     waiting     the lines of the cell that wait for a function they called: [[first, last], …]
//     tables      the cell's names, then those of each function called and not yet done, the newest last:
//                 { title, from, code, lines, done, back, rows: [{ name, value, was, changed, inside, values, now }] }
//                 values: all it is in the whole run, [[the step that made it, or -1, the value], …],
//                 and now: which of those it has at this step
//                 inside: it changed where what is shown of it doesn't reach
//                 from: the title of the code it is in, if that isn't this cell's. back: what it gives back
//                 code: { title, source }, lines: its own of those, and done: the first step after it, or null
//     turn        { n, of } of the loop it is in, of being null if that isn't known, or null
//     between     how many calls there are between the cell and the tables after it, and not among them
//     error       the error that line met
//     test        how the test on an if or a while came out, or null
//     missing     why the steps before this one weren't kept, "long" or "clock"
//     printed, shown, drawn   how much there was by then: letters, things and frames
//
//   outputAt(outputs, step, before)   the part of a cell's outputs that was there by then
//
// All there is to know is worked out at once, and then any step can be looked
// at, in any order. The names of a table are one object until one of them
// changes, so twenty thousand steps take little room.

const CALLS = 3;   // the most calls to show the names of, or a function that calls itself fills the page

export function stepsOf(json) {
  const { codes, before, steps } = JSON.parse(json);
  const states = [];
  let state = { cell: { names: before }, call: null, printed: 0, shown: 0, drawn: 0, step: {} };
  let depth = 0;
  let calls = 0;                              // each has a number, and the cell's is 0
  const values = new Map([[0, {}]]);          // that number -> { name: [[step, value], …] }
  const done = new Map();                     // and -> the first step after it
  const loops = [[]];                         // those under way, for the cell and each call not yet done
  const turns = [];

  for (const [name, value] of Object.entries(before)) values.get(0)[name] = [[-1, value]];
  function had(call, name, value) {
    const all = values.get(call);
    if (!Object.hasOwn(all, name)) all[name] = [];
    if (all[name].at(-1)?.[1] !== value) all[name].push([states.length, value]);
  }

  // A turn begins at the loop's own line, when what comes next is inside it.
  // The last time that line runs, nothing does.
  function round(which, code, line) {
    const mine = loops[which];
    while (mine.length && (line < mine.at(-1).first || line > mine.at(-1).last)) mine.pop();
    for (const loop of mine) {
      if (line === loop.first) loop.next = states.length;
      else if (loop.next !== null) {
        loop.began.push(loop.next);
        if (loop.outer) turns.push(loop.next);
        loop.next = null;
      }
    }
    const last = codes[code].loops?.[line];
    if (last && mine.at(-1)?.first !== line) {
      mine.push({ first: line, last, began: [], next: states.length, outer: !loops.some((some) => some.length), cut: false });
    }
  }

  // A call's table, and under it the one that called it, up to the cell.
  // which: counted from the cell, whose is 0.
  function changed(call, which, name, value, at = depth) {
    if (which !== at) return { ...call, under: changed(call.under, which, name, value, at - 1) };
    const names = { ...call.names, [name]: value };
    if (value === null) delete names[name];
    return { ...call, names };
  }

  for (const step of steps) {
    if (step.after) for (const loop of loops.flat()) loop.cut = true;   // there may have been more turns
    let { cell, call } = state;
    if ("into" in step) {
      if (step.from) round(depth, call?.code || 0, step.from);
      call = { id: ++calls, title: step.into, code: step.code, from: step.from, def: step.def, names: step.kept || {}, under: call };
      depth++;
      loops.push([]);
      values.set(calls, {});
      for (const [name, value] of Object.entries(call.names)) had(calls, name, value);
    }
    if (step.line) round(depth, call?.code || 0, step.line);
    for (const [which, name, value] of step.names || []) {
      let its = which ? call : null;
      for (let at = depth; its && at > which; at--) its = its.under;
      had(its?.id || 0, name, value);
      if (which) call = changed(call, which, name, value);
      else {
        cell = { names: { ...cell.names, [name]: value } };
        if (value === null) delete cell.names[name];
      }
    }
    const { out = state.printed, shown = state.shown, drawn = state.drawn } = step;
    const loop = loops.findLast((some) => some.length)?.at(-1);
    states.push(state = { cell, call, printed: out, shown, drawn, step, loop });
    let left = (step.left || 0) + ("back" in step ? 1 : 0);
    if (!left) continue;
    for (; left && call; left--, depth--) {
      done.set(call.id, states.length);
      loops.pop();
      call = call.under;
    }
    state = { ...state, call };
  }

  const first = { cell: { names: before }, call: null, printed: 0, shown: 0, drawn: 0 };
  const linesOf = (code, line) => [line, codes[code].last[line] || line];
  const titleOf = (code) => (code ? codes[code].title : null);

  function turnOf(n, loop) {
    const turn = loop ? loop.began.findLastIndex((step) => step <= n) + 1 : 0;
    if (!turn || (loop.next !== null && n >= loop.next)) return null;
    return { n: turn, of: loop.cut ? null : loop.began.length };
  }

  function at(n) {
    const { cell, call, step, loop, ...counts } = states[n];
    const was = n ? states[n - 1] : first;
    const lit = (which) => new Set((step.names || []).filter(([where]) => where === which).map(([, name]) => name));
    const rows = (names, which, old, id) => {
      const now = lit(which);
      return Object.entries(names).map(([name, value]) => {
        const before = old?.[name];
        const all = values.get(id)[name];
        return {
          name, value, changed: now.has(name), was: now.has(name) && before !== undefined && before !== value ? before : null, inside: now.has(name) && before === value,
          values: all, now: all.findLastIndex(([made]) => made <= n),
        };
      });
    };
    const calls = [];
    const waiting = [];
    let deep = 0;
    for (let one = call; one; one = one.under) deep++;
    // The table a call had one step ago: at the same depth, unless it has just begun.
    let past = was.call;
    let pastDeep = 0;
    for (let one = past; one; one = one.under) pastDeep++;
    for (; pastDeep > deep; pastDeep--) past = past.under;
    for (let one = call, which = deep; one; one = one.under, which--) {
      const inCell = !(one.under?.code);
      if (one.from && inCell && !waiting.some(([first]) => first === one.from)) waiting.push(linesOf(0, one.from));
      const old = which === pastDeep ? past : null;
      if (which === pastDeep) { past = past.under; pastDeep--; }
      if (calls.length === CALLS) continue;
      const began = "into" in step && one === call;
      const { functions = {} } = codes[one.code];
      const after = done.get(one.id);
      calls.unshift({
        title: one.title, from: titleOf(one.code), code: codes[one.code], lines: [one.def, functions[one.def] || one.def], done: after < states.length ? after : null,
        rows: rows(one.names, which, began ? step.kept : old?.names, one.id), back: one === call && "back" in step ? step.back : null,
      });
    }
    const code = call?.code || 0;
    const last = n === states.length - 1;
    return {
      lines: step.line ? linesOf(code, step.line) : null,
      elsewhere: code ? codes[code] : null,
      waiting,
      tables: [{ title: null, from: null, rows: rows(cell.names, 0, was.cell.names, 0), back: null }, ...calls],
      turn: turnOf(n, loop),
      between: deep - calls.length,
      error: step.bad || null,
      test: step.test ?? null,
      missing: step.after || null,
      printed: last ? Infinity : counts.printed,   // and what is shown once the code has run, as its last value is
      shown: last ? Infinity : counts.shown,
      drawn: last ? Infinity : counts.drawn,
    };
  }

  return {
    count: states.length,
    lastError: states.findLastIndex(({ step }) => step.bad),
    turns,
    draws: states.at(-1).drawn > 0,
    source: codes[0].source,
    at,
  };
}

// The outputs a cell has kept (outputs.js), as they were by a step: for printing
// { output, old, new, later }, the letters that were there before this step,
// those it added, and those still to come; and for anything else { output,
// isNew, isLater }. The error that ended the run is not among them, since the
// step has it.
export function outputAt(outputs, step, before = { printed: 0, shown: 0 }) {
  const parts = [];
  let [letters, things] = [step.printed, step.shown];
  let [had, hadThings] = [before.printed, before.shown];
  for (const output of outputs) {
    if (output.type === "error" || output.long) continue;
    if (output.type === "stream") {
      const text = output.text.slice(0, Math.max(0, letters));
      const old = text.slice(0, Math.max(0, had));
      parts.push({ output, old, new: text.slice(old.length), later: output.text.slice(text.length) });
      letters -= output.text.length;
      had -= output.text.length;
    } else {
      parts.push({ output, isNew: things > 0 && hadThings <= 0, isLater: things <= 0 });
      things--;
      hadThings--;
    }
  }
  return parts;
}
