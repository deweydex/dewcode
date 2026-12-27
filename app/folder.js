// Keeping My work in a folder on the computer, in Chrome and Edge on a laptop
// or desktop, whose pages can be given one. app/disk.js keeps the two the
// same; this file holds the folder the student chose, says how it stands, and
// decides when to look at it: when dewcode opens, when the folder changes
// (where the browser says so), and when the student comes back to the page.
// What changes in My work goes out as soon as it is saved.
//
// How it stands, state().kind:
//   none     no folder: My work is kept in the browser alone
//   ask      chosen on an earlier visit; the browser wants a click before it
//            may be used again. My work goes on in the browser and catches up.
//   on       in use
//   missing  the folder isn't where it was
//   trouble  it can't be written just now; tried again every few seconds
//
// Two tabs share one folder: they take turns, and tell each other.

import * as store from "./store.js";
import { look, pull, push, Changed, FOLDER, SETTINGS } from "./disk.js";
import { here } from "./offline.js";
import * as work from "./work.js";
import { isWaiting, anyWaiting, flushAll } from "./saver.js";
import { tellStudent } from "./telling.js";

let handle = null;
let now = { kind: "none", name: "", left: [], held: [], error: "" };
let pending = false;       // My work has something the folder doesn't yet, and no pass has begun on it
let busy = () => false;    // whether a notebook's code is running, lent by main.js
let timer = null;
let again = null;          // the next try, after something couldn't be written
let queued = null;         // "push" or "look": the pass to make next
let passing = null;
let sending = false;       // the pass being made began with something to send
let observer = null;
const wrote = new Map();   // paths dewcode wrote itself, and when
const listeners = new Set();
const channel = new BroadcastChannel("dewcode-folder");

export const canUseFolder = () => typeof window.showDirectoryPicker === "function";
export const state = () => now;
export const inUse = () => now.kind !== "none";
export function onFolderChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function lendBusy(fn) { busy = fn; }

// The settings are kept in the folder too, lent by main.js: { changed(), when
// they last were; write(), as the text of a file; read(text); take(settings,
// changed) }.
let settings = null;
export function lendSettings(their) { settings = their; }
export function settingsChanged() { if (now.kind === "on") soon("push", 400); }

const tell = () => { for (const fn of listeners) fn(now); };
function set(change) { now = { ...now, ...change }; tell(); }

// Where a notebook or a file is saved, under its title; null while it is on its way.
export function savedWords(id) {
  if (now.kind === "none") return `Saved ${here()}`;
  if (now.kind === "on" && !now.held.some((h) => h.what === "save" && h.id === id)) return pending || passing ? null : `Saved in your ${now.name} folder`;
  return `Saved ${here()}, not yet in your ${now.name} folder`;
}

// And as part of a sentence: "saves itself in your dewcode folder".
export const whereKept = () => (now.kind === "on" ? `in your ${now.name} folder` : here());

// ------------------------------------------------------------------ choosing one

const allowed = async (h, ask = false) => (await (ask ? h.requestPermission({ mode: "readwrite" }) : h.queryPermission({ mode: "readwrite" }))) === "granted";

// The browser's own window. null when the student closed it, or said no to
// what the browser asked next: it gives the same answer for both.
export async function pick() {
  try {
    return await window.showDirectoryPicker({ id: "dewcode", mode: "readwrite", startIn: "documents" });
  } catch (err) {
    if (err.name === "AbortError") return null;
    throw err;
  }
}

// What a folder holds, before it is used: { notebooks, files, left }.
export async function inspect(chosen) {
  const { entries, left } = await look(chosen);
  const files = [...entries.values()].filter((e) => !e.dir);
  const notebooks = files.filter((e) => /\.ipynb$/i.test(e.path)).length;
  return { notebooks, files: files.length - notebooks, left: left.length };
}

export const isCurrent = async (chosen) => !!handle && now.kind === "on" && handle.isSameEntry(chosen);

// My work goes into the folder, and what the folder holds comes into My work.
// Nothing is deleted from either. Gives { notebooks, files, met }.
export async function connect(chosen, { onStep } = {}) {
  await passing?.catch(() => {});
  await navigator.locks.request("dewcode-folder", () => store.writeDisk({ clear: true, put: [{ id: FOLDER, handle: chosen, name: chosen.name }] }));
  handle = chosen;
  set({ kind: "on", name: chosen.name, left: [], error: "" });
  const result = await run("look", { onStep, first: true });
  channel.postMessage({ type: "folder" });
  watch();
  if (now.kind !== "on") throw new Error(now.error || "the folder can't be written");
  const all = work.tree.inside(null);
  return { notebooks: all.filter((i) => i.kind === "notebook").length, files: all.filter((i) => i.kind === "file").length, met: result?.met || [] };
}

// From a click: the browser asks whether the folder may be used again.
export async function reconnect() {
  if (!handle) return false;
  try { if (!(await allowed(handle, true))) return false; } catch { return false; }
  set({ kind: "on", error: "" });
  watch();
  channel.postMessage({ type: "folder" });
  await run("look");
  return now.kind === "on";
}

// Back to the browser alone. The folder keeps its files, and My work its own.
export async function leave() {
  await passing?.catch(() => {});
  await navigator.locks.request("dewcode-folder", () => store.writeDisk({ clear: true }));
  stop();
  channel.postMessage({ type: "folder" });
}

function stop() {
  handle = null;
  pending = false;
  clearTimeout(timer);
  observer?.disconnect();
  observer = null;
  clearTimeout(again);
  set({ kind: "none", name: "", left: [], held: [], error: "" });
}

// ------------------------------------------------------------------ when

// Read what is known of the folder: as dewcode opens, and when another tab
// chose one or let it go.
async function recall() {
  const known = await store.diskRecord(FOLDER).catch(() => null);
  if (!known) { if (inUse()) stop(); return; }
  handle = known.handle;
  if (!(await allowed(handle).catch(() => false))) { set({ kind: "ask", name: known.name }); return; }
  set({ kind: "on", name: known.name, error: "" });
  watch();
  await run("look");
}

export async function startFolder() {
  if (!canUseFolder()) return;
  store.onWrite(() => {
    if (!inUse()) return;
    pending = true;
    if (now.kind === "on" || now.kind === "trouble") soon("push", 200);
  });
  channel.addEventListener("message", (e) => {
    if (e.data?.type === "folder") recall();
    if (e.data?.type === "left" && inUse()) set({ left: e.data.left });
  });
  document.addEventListener("visibilitychange", () => {
    if (now.kind !== "on" && now.kind !== "trouble" && now.kind !== "missing") return;
    if (document.visibilityState === "hidden") { flushAll(); if (pending) soon("push", 0); } else soon("look", 0);
  });
  window.addEventListener("focus", () => { if (["on", "trouble", "missing"].includes(now.kind)) soon("look", 100); });
  // Closed a moment after typing, the last change would be in the browser
  // and not in the folder, which on a shared computer may be the only copy
  // the student sees again: the browser asks them to wait.
  window.addEventListener("beforeunload", (e) => { if (now.kind === "on" && (pending || sending || anyWaiting())) e.preventDefault(); });
  await recall();
}

function soon(kind, wait) {
  if (kind === "look" || !queued) queued = kind;
  clearTimeout(timer);
  timer = setTimeout(() => run(), wait);
}

// The browser says when something in the folder changes (Chrome and Edge from
// version 133); what dewcode wrote itself is passed over.
async function watch() {
  observer?.disconnect();
  observer = null;
  if (typeof window.FileSystemObserver !== "function" || !handle) return;
  const watching = new window.FileSystemObserver((changes) => {
    const cutoff = Date.now() - 4000;
    for (const [path, when] of wrote) if (when < cutoff) wrote.delete(path);
    const own = (parts) => { const path = (parts || []).join("/"); return /\.(crswap|moving|tmp)$/i.test(path) || [...wrote.keys()].some((p) => path === p || path.startsWith(`${p}/`)); };
    if (changes.every((c) => c.type !== "errored" && c.relativePathComponents?.length && own(c.relativePathComponents))) return;
    soon("look", 400);
  });
  observer = watching;
  try { await watching.observe(handle, { recursive: true }); } catch { /* it is looked at when the student comes back to the page */ }
}

// ------------------------------------------------------------------ a pass

function run(kind = queued || "push", how = {}) {
  if (passing) { if (!queued || kind === "look") queued = kind; return passing.then(() => (how.first ? run(kind, how) : undefined)); }
  queued = null;
  passing = navigator.locks.request("dewcode-folder", () => pass(kind === "look", how))
    .catch((err) => stumble(err))
    .finally(() => { passing = null; sending = false; if (queued) soon(queued, 50); tell(); });
  return passing;
}

async function pass(looking, { onStep, first = false } = {}) {
  // Another tab may have let the folder go, or chosen another.
  const known = await store.diskRecord(FOLDER);
  if (!known || !handle || !(await handle.isSameEntry(known.handle))) { queued = null; setTimeout(recall, 0); return null; }
  const held = (id) => busy(id) || isWaiting(id);
  let seen = null;
  let kept = [];
  sending = pending;
  for (let tries = 0; tries < 6; tries++) {
    pending = false;
    if (looking) {
      await flushAll();
      pending = false;
      try { seen = await pull(handle, { store, work, held }); } catch (err) {
        if (!(err instanceof Changed)) throw err;
        await new Promise((done) => setTimeout(done, 300));
        continue;
      }
      report(seen, first);
    }
    const sent = await push(handle, { store, looked: looking, onStep, onWrote: (...paths) => { for (const p of paths) wrote.set(p, Date.now()); } });
    if (sent.again && !looking) { looking = true; continue; }
    if (sent.again || seen?.again) setTimeout(() => soon("look", 0), 3000);
    kept = sent.held;
    break;
  }
  await sameSettings(first).catch((err) => console.warn("dewcode could not keep the settings in the folder:", err));
  set({ kind: "on", error: "", held: kept, ...(seen ? { left: seen.left } : {}) });
  if (kept.length) tryAgain();
  return seen;
}

// Whichever settings were changed last are the settings, here and in the
// folder. In a folder just chosen it is the folder's: this may be another
// computer, where somebody else has been.
async function sameSettings(first) {
  if (!settings) return;
  let kept = null;
  try { kept = settings.read(await (await (await handle.getFileHandle(SETTINGS)).getFile()).text()); } catch (err) { if (err.name !== "NotFoundError") throw err; }
  const here = settings.changed();
  if (kept && (first || kept.changed > here)) {
    if (kept.changed !== here) settings.take(kept.settings, kept.changed);
  } else if (here > (kept?.changed ?? 0)) {
    wrote.set(SETTINGS, Date.now());
    const file = await (await handle.getFileHandle(SETTINGS, { create: true })).createWritable();
    await file.write(settings.write());
    await file.close();
  }
}

function report(seen, first) {
  channel.postMessage({ type: "left", left: seen.left });
  const more = (list) => (list.length > 1 ? ` The same was done for ${list.length - 1} more.` : "");
  if (seen.both.length) {
    const [{ kept, other }] = seen.both;
    tellStudent(`${kept} was changed here and in your ${now.name} folder. Both are kept: ${kept} is the one from here, and ${other} the one from the folder.${more(seen.both)}`);
  } else if (seen.met.length && !first) {
    const [{ kept, other }] = seen.met;
    tellStudent(`There were two called ${kept}. Both are kept: ${kept} is the one from your ${now.name} folder, and ${other} the one from here.${more(seen.met)}`);
  } else if (seen.removed) {
    tellStudent(`${seen.removed === 1 ? "Something was" : `${seen.removed} things were`} removed from your ${now.name} folder. ${seen.removed === 1 ? "It is" : "They are"} in Recently deleted.`);
  }
}

function tryAgain() {
  clearTimeout(again);
  again = setTimeout(() => { if (now.kind === "trouble" || now.held.length) soon("look", 0); }, 8000);
}

async function stumble(err) {
  pending = true;
  if (!handle) return null;
  if (!(await allowed(handle).catch(() => false))) { set({ kind: "ask" }); return null; }
  let there = true;
  try { for await (const name of handle.keys()) { void name; break; } } catch (e) { there = e.name !== "NotFoundError"; }
  console.warn("dewcode could not keep the folder up to date:", err);
  set({ kind: there ? "trouble" : "missing", held: [], error: err?.message || String(err) });
  if (there) tryAgain();
  return null;
}
