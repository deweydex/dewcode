// Numbers as a reader meets them: how many, how big, how long ago.

export const number = (n) => n.toLocaleString("en");

// 1 file, 2 files, 1,204 rows. many: for a word whose plural isn't in s.
export const count = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;

export function sizeWords(bytes) {
  if (bytes < 1024) return count(bytes, "byte");
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const DAY = 24 * 60 * 60 * 1000;
export function ago(time) {
  if (!time) return "never";
  const days = Math.floor((Date.now() - time) / DAY);
  return days < 1 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}
