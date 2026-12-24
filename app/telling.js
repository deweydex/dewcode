// Telling the student something from the parts of dewcode that draw nothing: a
// save that fails, something changed in two places. app/main.js lends them the
// notice (toast, in app/ui.js), so they run, and are tested, without a page.

let show = () => () => {};

export function lendNotice(fn) { show = fn; }

// Says it in a notice that stays until it is closed. Gives a way to take it
// down again.
export const tellStudent = (words) => show(words);
