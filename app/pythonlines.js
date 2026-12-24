// Whether Python typed at a prompt is whole, or its last line leads on to
// another: what Enter does in the shell (app/shell.js) hangs on that.

const WORDS = /("""|''')[\s\S]*?(\1|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#.*/g;

// As at Python's own prompt, a block goes on until a blank line. What is only
// wrong, a bracket too many or a word unfinished, is whole: running it says so.
export function goesOn(code) {
  let open = false;   // a string in three quotes, not closed
  const bare = code.replace(WORDS, (all, quotes, end) => { if (quotes && !end) open = true; return all[0] === "#" ? "" : "''"; });
  if (open) return true;
  if (/["']/.test(bare.replaceAll("''", ""))) return false;   // a quote mark missing
  let depth = 0;
  for (const c of bare) depth += "([{".includes(c) ? 1 : ")]}".includes(c) ? -1 : 0;
  if (depth > 0) return true;
  const lines = bare.split("\n").map((line) => line.trimEnd());
  const last = lines.at(-1);
  if (/[:\\]$/.test(last)) return true;
  const block = lines.some((line) => line.endsWith(":") || line.startsWith("@"));
  return block && last !== "";
}
