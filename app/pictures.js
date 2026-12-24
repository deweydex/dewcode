// Pictures pasted or dropped into a text cell, which are kept in the notebook.
// One larger than a megabyte is drawn again, at most 1600 pixels across, so
// the notebook stays quick to save and to send; past five it is refused.

import { bytesToBase64 } from "./formats.js";
import { toast } from "./ui.js";

const BIG = 1024 * 1024;
const MOST = 5 * 1024 * 1024;
const ENDINGS = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/svg+xml": "svg" };

// Keeps a picture on the cell, under a name of its own. Gives that name, or
// null for one too large.
export async function keepPicture(cell, file) {
  let blob = file;
  if (file.size > BIG && /^image\/(png|jpeg|webp)$/.test(file.type)) blob = (await smaller(file)) || file;
  if (blob.size > MOST) {
    toast(`That picture is too large to keep in a notebook (${(blob.size / 1048576).toFixed(1)} MB). A screenshot of the part that matters will fit.`, { timeout: 0 });
    return null;
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const name = nameFor(cell, file.name, blob.type);
  cell.attachments = { ...cell.attachments, [name]: { [blob.type]: bytesToBase64(bytes) } };
  if (blob !== file) toast("The picture was made smaller, to keep the notebook light.");
  return name;
}

// The picture as a JPEG on white, or null if that isn't smaller.
async function smaller(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    const g = canvas.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? blob : null;
  } catch {
    return null;
  }
}

// A name no other picture in the cell has: from the file's own, or "picture"
// for a pasted one, which browsers all call image.png.
function nameFor(cell, fileName, type) {
  const ending = ENDINGS[type] || "png";
  let base = (fileName || "").replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!base || base === "image") base = "picture";
  let name = `${base}.${ending}`;
  for (let n = 2; name in (cell.attachments || {}); n++) name = `${base}-${n}.${ending}`;
  return name;
}
