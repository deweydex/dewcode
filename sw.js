/* dewcode's service worker: two jobs, because a site gets only one worker.
 *
 * 1. Isolation. GitHub Pages cannot send the Cross-Origin-Opener-Policy and
 *    Cross-Origin-Embedder-Policy headers, and without them a browser gives no
 *    shared memory, so input() cannot wait and Stop cannot interrupt. This
 *    worker adds them to every response. That part is adapted from
 *    coi-serviceworker 0.1.7 by Guido Zuidhof and contributors, whose licence
 *    is LICENSES/MIT-coi-serviceworker.txt.
 *
 * 2. Keeping dewcode, so it opens without the internet, and quickly with it.
 *    - dewcode's own files are kept a whole release at a time, each release in
 *      a cache of its own. offline-files.json lists a release's files, each
 *      with a fingerprint of its contents. As a page opens, the worker asks
 *      the site for that one list. If it is new, the files that changed are
 *      fetched and the page opens with the new release; if that takes longer
 *      than PATIENCE, or there is no internet, the page opens with the release
 *      already kept. Never with some files of each, which might not fit
 *      together.
 *    - Python (anything under a /pyodide/ path) is kept the first time it is
 *      fetched and served from the cache after that. Its address names its
 *      version, so a kept copy never goes out of date. "keep" also fetches
 *      Pyodide's core and the commonest libraries, so Python works offline even
 *      before a cell has run. A package a cell imports later is kept as it
 *      loads.
 *
 * Nothing is fetched while the worker installs, because a browser holds back
 * the page's requests until it has: a first visit would wait for it all. The
 * page asks for things to be kept ("keep") once it has loaded.
 */

const SITE = "dewcode-site";       // and the fingerprint of the release's list
const LIST = "offline-files.json"; // put in a release's cache last, so a cache that has it is whole
const PYTHON = "dewcode-python-";
const PATIENCE = 4000;
// Whoever is changing dewcode on their own computer sees each change at once.
const WRITING = self.location.hostname === "localhost";

let coepCredentialless = false;
const inFlight = new Map(); // one download per Python file, however many ask

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("message", (event) => {
  const msg = event.data || {};
  if (msg.type === "coepCredentialless") coepCredentialless = Boolean(msg.value);
  else if (msg.type === "keep") {
    const reply = (m) => event.source?.postMessage(m);
    event.waitUntil(newest()
      .then(() => (msg.python ? keepPython(msg.base, msg.packages || []) : 0))
      .then(() => reply({ type: "kept", base: msg.base, python: Boolean(msg.python) }), (error) => reply({ type: "not-kept", error: String(error) })));
  }
});

self.addEventListener("fetch", (event) => {
  const r = event.request;
  if (r.method !== "GET") return;
  if (r.cache === "only-if-cached" && r.mode !== "same-origin") return;
  const url = new URL(r.url);
  let answer;
  if (url.pathname.includes("/pyodide/")) answer = fromPython(r);
  // The clips on the features page come straight from the site and aren't
  // kept: a video is asked for in pieces, and a piece can't be.
  else if (/\/clips\/[^/]+\.(webm|mp4)$/.test(url.pathname)) answer = fetch(r);
  else if (url.origin === self.location.origin) answer = fromSite(r, url, event);
  else answer = fetch(coepCredentialless && r.mode === "no-cors" ? new Request(r, { credentials: "omit" }) : r);
  event.respondWith(answer.then(isolate));
});

function isolate(response) {
  if (!response || response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Embedder-Policy", coepCredentialless ? "credentialless" : "require-corp");
  if (!coepCredentialless) headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  // GitHub Pages lets a browser use a file for ten minutes without asking, and
  // on a reload it would then not ask this worker either.
  headers.set("Cache-Control", "no-cache");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// ------------------------------------------------------------ dewcode's files

const at = (file) => new URL(file, self.registration.scope).href;
const releases = async () => (await caches.keys()).filter((name) => name.startsWith(SITE));

async function fingerprint(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The release in use: the first that is whole. One fetched while a page is
// open waits behind it.
async function inUse() {
  for (const name of await releases()) {
    const cache = await caches.open(name);
    if (await cache.match(at(LIST))) return cache;
  }
  return null;
}

// The site's own release, kept whole. Gives the name of its cache; fails if
// the site can't be reached, or not all of it came.
let fetching = null;
const newest = () => (fetching ||= fetchNewest().finally(() => { fetching = null; }));

async function fetchNewest() {
  const list = await (await ask(at(LIST))).arrayBuffer();
  const name = `${SITE}-${await fingerprint(list)}`;
  const cache = await caches.open(name);
  if (await cache.match(at(LIST))) return name;
  const had = await inUse();
  const before = had ? await (await had.match(at(LIST))).json() : {};
  await Promise.all(Object.entries(JSON.parse(new TextDecoder().decode(list))).map(async ([file, print]) => {
    if (await cache.match(at(file))) return;   // kept by a try that was cut short
    const same = before[file] === print && await had.match(at(file));
    const response = same || await ask(at(file));
    // Just after a release the site can give the new list and still an old file.
    if (!same && await fingerprint(await response.clone().arrayBuffer()) !== print) throw new Error(`${file} is not the one listed`);
    await cache.put(at(file), response);
  }));
  await cache.put(at(LIST), new Response(list, { headers: { "Content-Type": "application/json" } }));
  return name;
}

// "no-cache" asks the site every time, whatever the browser has; a file that
// hasn't changed costs a short 304.
async function ask(url) {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}

async function fromSite(request, url, event) {
  const root = url.origin + url.pathname === at("");
  if (!WRITING) {
    if (request.mode === "navigate" && await inUse()) {
      const coming = newest().catch(() => null);
      event.waitUntil(coming);
      const name = await Promise.race([coming, new Promise((late) => setTimeout(late, PATIENCE))]);
      // The page now opening is the moment to change releases.
      if (name) for (const other of await releases()) if (other !== name) await caches.delete(other);
    }
    const kept = await (await inUse())?.match(root ? at("index.html") : request, { ignoreSearch: true });
    if (kept) return kept;
  }
  // A page keeps "manual" redirects, as a navigation must.
  return fetch(request.mode === "navigate"
    ? new Request(request.url, { cache: "no-cache", redirect: "manual", credentials: "same-origin" })
    : new Request(request, { cache: "no-cache" }));
}

// ------------------------------------------------------------ Python

function pythonCache(url) {
  const version = new URL(url).pathname.match(/\/pyodide\/(v[^/]+)\//);
  return PYTHON + (version ? version[1] : "local");
}

async function fromPython(request) {
  const url = request.url.split("?")[0];
  const kept = await caches.match(url, { ignoreVary: true });
  if (kept) return kept;
  if (!inFlight.has(url)) {
    inFlight.set(url, (async () => {
      // Kept as a CORS response, so the copy can answer any later request for
      // it, including fetch() with an integrity check.
      let response;
      try { response = await fetch(new Request(url, { mode: "cors", credentials: "omit" })); } catch { response = await fetch(request); }
      if (response.ok && response.type !== "opaque") await (await caches.open(pythonCache(url))).put(url, response.clone());
      return response;
    })().finally(() => inFlight.delete(url)));
  }
  return (await inFlight.get(url)).clone();
}

async function keepPython(base, packages) {
  // A new Pyodide version leaves the old one's files behind: clear them.
  const current = pythonCache(base);
  for (const name of await caches.keys()) {
    if (name.startsWith(PYTHON) && name !== current) await caches.delete(name);
  }
  const lock = await (await fromPython(new Request(base + "pyodide-lock.json"))).json();
  const wanted = new Set();
  const visit = (name) => {
    const entry = lock.packages[name.toLowerCase()];
    if (!entry || wanted.has(entry.file_name)) return;
    wanted.add(entry.file_name);
    for (const dep of entry.depends || []) visit(dep);
  };
  packages.forEach(visit);
  const files = ["pyodide.js", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", ...wanted];
  // Three at a time, so the page's own requests are not starved.
  const queue = [...files];
  const workers = Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const response = await fromPython(new Request(base + queue.shift()));
      if (!response.ok) throw new Error(`${response.url}: ${response.status}`);
    }
  });
  await Promise.all(workers);
  return files.length;
}
