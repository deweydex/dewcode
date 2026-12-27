// A cell's run, to step through: what python/dewcode_steps.py kept of it, as
// what there is to see at each step. A step is a line that has run, so all of
// this is as it was just after that line.
//
//   const run = stepsOf(json);
//   run.count             how many steps there are
//   run.lastError         the step the last error came at, or -1
//   run.draws             whether it drew anything
//   run.at(n)             the step n, counted from 0:
//     lines       [first, last], the line that has run, or null
//     elsewhere   the code those lines are in, { title, source }, or null for the cell's own
//     waiting     the lines of the cell that wait for a function they called: [[first, last], …]
//     tables      the cell's names, then those of each function called and not yet done, the newest last:
//                 { title, from, back, rows: [{ name, value, was, changed, inside }] }
//                 inside: it changed where what is shown of it doesn't reach
//                 from: the title of the code it is in, if that isn't this cell's. back: what it gives back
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

  // A call's table, and under it the one that called it, up to the cell.
  // which: counted from the cell, whose is 0.
  function changed(call, which, name, value, at = depth) {
    if (which !== at) return { ...call, under: changed(call.under, which, name, value, at - 1) };
    const names = { ...call.names, [name]: value };
    if (value === null) delete names[name];
    return { ...call, names };
  }

  for (const step of steps) {
    let { cell, call } = state;
    if ("into" in step) {
      call = { title: step.into, code: step.code, from: step.from, names: step.kept || {}, under: call };
      depth++;
    }
    for (const [which, name, value] of step.names || []) {
      if (which) call = changed(call, which, name, value);
      else {
        cell = { names: { ...cell.names, [name]: value } };
        if (value === null) delete cell.names[name];
      }
    }
    const { out = state.printed, shown = state.shown, drawn = state.drawn } = step;
    states.push(state = { cell, call, printed: out, shown, drawn, step });
    let left = (step.left || 0) + ("back" in step ? 1 : 0);
    if (!left) continue;
    for (; left && call; left--, depth--) call = call.under;
    state = { ...state, call };
  }

  const first = { cell: { names: before }, call: null, printed: 0, shown: 0, drawn: 0 };
  const linesOf = (code, line) => [line, codes[code].last[line] || line];
  const titleOf = (code) => (code ? codes[code].title : null);

  function at(n) {
    const { cell, call, step, ...counts } = states[n];
    const was = n ? states[n - 1] : first;
    const lit = (which) => new Set((step.names || []).filter(([where]) => where === which).map(([, name]) => name));
    const rows = (names, which, old) => {
      const now = lit(which);
      return Object.entries(names).map(([name, value]) => {
        const before = old?.[name];
        return { name, value, changed: now.has(name), was: now.has(name) && before !== undefined && before !== value ? before : null, inside: now.has(name) && before === value };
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
      calls.unshift({ title: one.title, from: titleOf(one.code), rows: rows(one.names, which, began ? step.kept : old?.names), back: one === call && "back" in step ? step.back : null });
    }
    const code = call?.code || 0;
    const last = n === states.length - 1;
    return {
      lines: step.line ? linesOf(code, step.line) : null,
      elsewhere: code ? codes[code] : null,
      waiting,
      tables: [{ title: null, from: null, rows: rows(cell.names, 0, was.cell.names), back: null }, ...calls],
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
    draws: states.at(-1).drawn > 0,
    source: codes[0].source,
    at,
  };
}

// What a cell showed by a step, of the outputs that are kept (outputs.js): for
// printing { output, old, new }, the letters that were there before this step
// and those that weren't, and for anything else { output, isNew }. The error
// that ended the run is not among them, since the step has it.
export function outputAt(outputs, step, before = { printed: 0, shown: 0 }) {
  const parts = [];
  let [letters, things] = [step.printed, step.shown];
  let [had, hadThings] = [before.printed, before.shown];
  for (const output of outputs) {
    if (output.type === "error" || output.long) continue;
    if (output.type === "stream") {
      if (letters <= 0) break;
      const text = output.text.slice(0, letters);
      const old = text.slice(0, Math.max(0, had));
      parts.push({ output, old, new: text.slice(old.length) });
      if (output.text.length > letters) break;
      letters -= output.text.length;
      had -= output.text.length;
    } else {
      if (things <= 0) break;
      parts.push({ output, isNew: hadThings <= 0 });
      things--;
      hadThings--;
    }
  }
  return parts;
}
