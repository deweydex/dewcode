// Saving what is typed on a page, the same way for a notebook and a file: half
// a second after the last change, one save at a time, and again until it works.
//
// A page makes one saver and calls changed() at each change. The page can be
// left at any time: its saver carries on until what it holds is in the store,
// and whoever opens the same thing before then is given it (left, below).

import { getContents } from "./store.js";
import { tellStudent } from "./telling.js";

const PAUSE = 500;    // after the last change
const AGAIN = 5000;   // after a save that failed
const NEWS = 60000;   // how long the line under the title says it was changed elsewhere

const waiting = new Map();   // id -> the saver of something typed and not yet in the store

// id, name(): what is being saved.
// body(): what the page holds, as the store keeps it: a notebook's { cells },
// a file's bytes.
// write(body): puts it in the store; the promise fails if it couldn't.
// atOnce(body): the same as the window closes, in this task, with no time to wait.
// holds(): what a page that opens the same thing again needs to go on with it.
// say(words): the line under the title, and saved(): what it says once saved,
// or null while that is still on its way to the folder on the computer.
// done(): it is all in the store.
export function saver({ id, name, body, write, atOnce, holds, say, saved, done }) {
  let timer = null;
  let typed = false;       // something was, since the last save began
  let writing = null;      // the save that is on its way
  let closeNotice = null;  // while saves are failing: closes the notice that says so
  let news = null;         // while the line under the title is about a change from elsewhere: its timer
  let over = false;

  const self = {
    body, holds, changed, flush, stop,
    pending: () => !over && (typed || !!writing),
    failing: () => !!closeNotice,
    closing, saySaved,
    // Changed somewhere else, and shown: the line says so for a while, or
    // until something is typed.
    sayNews(words) {
      say(words);
      clearTimeout(news);
      news = setTimeout(() => { news = null; saySaved(); }, NEWS);
    },
  };

  function saySaved() { if (!news && !self.pending() && saved()) say(saved()); }

  function changed() {
    if (over) return;
    typed = true;
    if (waiting.get(id) !== self) waiting.get(id)?.stop();   // a page left behind: this one goes on from it
    waiting.set(id, self);
    clearTimeout(news);
    news = null;
    if (closeNotice) return;   // it is being tried again as it is
    say("Saving…");
    clearTimeout(timer);
    timer = setTimeout(flush, PAUSE);
  }

  // Saves now. Once it settles, all that was typed is in the store, or saves are failing.
  async function flush() {
    clearTimeout(timer);
    while (!over && (writing || typed)) {
      writing ||= attempt();
      if (!(await writing)) return;
    }
  }

  async function attempt() {
    typed = false;
    let failed = null;
    try { await write(body()); } catch (err) { failed = err; }
    writing = null;
    if (over) return false;
    if (failed) {
      typed = true;
      say("Not saved");
      closeNotice ||= tellStudent(`${name()} couldn't be saved: ${why(failed)}. dewcode tries again every few seconds. To be safe, download ${name()}: the download has what you typed.`, { still: true });
      timer = setTimeout(flush, AGAIN);
      return false;
    }
    if (closeNotice) say("Saving…");
    closeNotice?.();
    closeNotice = null;
    if (!typed) settled();
    return true;
  }

  function closing() {
    if (!typed && !writing) return;
    typed = false;
    // The student may have stayed, so what follows a save follows this too.
    atOnce(body()).then(() => { if (!typed && !writing && !over) settled(); }, () => { typed = true; });
  }

  function settled() {
    forget();
    saySaved();
    done();
  }

  function forget() { if (waiting.get(id) === self) waiting.delete(id); }

  // Nothing more is saved: it was deleted, or another page has taken it on.
  function stop() {
    over = true;
    clearTimeout(timer);
    closeNotice?.();
    forget();
  }

  return self;
}

const why = (err) => (err.name === "QuotaExceededError" ? "there is no room left" : err.message || "the browser gave no reason");

export const isWaiting = (id) => waiting.has(id);
export const anyWaiting = () => waiting.size > 0;
export async function flushAll() { for (const one of [...waiting.values()]) await one.flush(); }

// The one still holding what couldn't be saved of this, or null when the store
// has it all.
async function stuck(id) {
  const one = waiting.get(id);
  await one?.flush();
  return one?.pending() ? one : null;
}

// What a page that was left couldn't save, for the page that opens the same
// thing now, or null.
export const left = async (id) => (await stuck(id))?.holds() ?? null;

// What notebooks and files hold as the student last saw them, by id: what the
// store has, and what is still to be saved.
export async function contentsOf(ids) {
  const kept = await Promise.all(ids.map(stuck));
  const out = await getContents(ids);
  kept.forEach((one, i) => { if (one) out.set(ids[i], one.body()); });
  return out;
}
export const contentOf = async (id) => (await contentsOf([id])).get(id);

// The window is closing or loading again. What is waiting is written at once,
// since a save that waits its turn may not start before the page has gone.
// While saves are failing the browser asks first.
export function startSaving() {
  window.addEventListener("beforeunload", (e) => {
    if ([...waiting.values()].some((one) => one.failing())) e.preventDefault();
    for (const one of waiting.values()) one.closing();
  });
  window.addEventListener("pagehide", () => { for (const one of waiting.values()) one.closing(); });
}
