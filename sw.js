/* dewcode's service worker: two jobs, because a site gets only one worker.
 *
 * 1. Isolation. GitHub Pages cannot send the Cross-Origin-Opener-Policy and
 *    Cross-Origin-Embedder-Policy headers, and without them a browser gives no
 *    shared memory, so input() cannot wait and Stop cannot interrupt. This
 *    worker adds them to every response. That part is adapted from
 *    coi-serviceworker 0.1.7 by Guido Zuidhof and contributors (MIT).
 *
 * 2. Working without the internet.
 *    - dewcode's own files are listed, each with a fingerprint of its
 *      contents, in offline-files.json. Once a page has loaded it asks for them
 *      to be kept ("keep"), and only a file that is missing or whose fingerprint
 *      changed is fetched again. When online every file is fetched fresh, so a
 *      new release arrives with no waiting; the kept copy is used when the
 *      network fails, or is slower than PATIENCE on a weak connection.
 *    - Python (anything under a /pyodide/ path) is kept the first time it is
 *      fetched and served from the cache after that. Its address names its
 *      version, so a kept copy never goes out of date. "keep" also fetches
 *      Pyodide's core and the preloaded packages, so Python works offline even
 *      before a cell has run.
 *
 * Nothing heavy happens while the worker installs, because a browser holds
 * back the page's requests until it has: a first visit would wait for it all.
 *      A package a cell imports later is kept as it loads.
 */

const SITE = "dewcode-site";
const PYTHON = "dewcode-python-";
const PATIENCE = 4000;

let coepCredentialless = false;
const inFlight = new Map(); // one download per Python file, however many ask

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("message", (event) => {
  const msg = event.data || {};
  if (msg.type === "coepCredentialless") coepCredentialless = Boolean(msg.value);
  else if (msg.type === "keep") {
    const reply = (m) => event.source?.postMessage(m);
    event.waitUntil(keepSite()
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
  else if (url.origin === self.location.origin) answer = fromSite(r, event);
  else answer = fetch(coepCredentialless && r.mode === "no-cors" ? new Request(r, { credentials: "omit" }) : r);
  event.respondWith(answer.then(isolate));
});

function isolate(response) {
  if (!response || response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Embedder-Policy", coepCredentialless ? "credentialless" : "require-corp");
  if (!coepCredentialless) headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// ------------------------------------------------------------ dewcode's files

// The list the worker last kept is kept too, under LIST, to compare against.
const LIST = "kept-files.json"; // never a real file, so nothing else lands on this key

async function keepSite() {
  const cache = await caches.open(SITE);
  // Offline there is nothing to refresh, and nothing wrong: keep what is kept.
  const listed = await fetch("offline-files.json", { cache: "no-store" }).catch(() => null);
  if (!listed) return;
  if (!listed.ok) throw new Error(`offline-files.json: ${listed.status}`);
  const files = await listed.json();
  const before = await (await cache.match(LIST))?.json().catch(() => ({})) || {};
  const failed = [];
  await Promise.all(Object.entries(files).map(async ([file, print]) => {
    const key = new URL(file, self.registration.scope).href;
    if (before[file] === print && await cache.match(key)) return;
    const response = await fetch(new Request(key, { cache: "no-store" })).catch(() => null);
    if (response?.ok) await cache.put(key, response);
    else { failed.push(file); delete files[file]; }
  }));
  await cache.put(LIST, new Response(JSON.stringify(files), { headers: { "Content-Type": "application/json" } }));
  if (failed.length) throw new Error(`not kept: ${failed.join(", ")}`);
}

// GitHub Pages lets a browser keep each file for ten minutes (max-age=600),
// and a plain fetch() takes that copy: for ten minutes after a release the
// page could have the old files, or old and new mixed. "no-cache" asks the
// server every time; a file that hasn't changed costs a short 304. A page
// keeps "manual" redirects, as a navigation must.
function fresh(request) {
  if (request.mode === "navigate") return new Request(request.url, { cache: "no-cache", redirect: "manual", credentials: "same-origin" });
  return new Request(request, { cache: "no-cache" });
}

async function fromSite(request, event) {
  const cache = await caches.open(SITE);
  const page = request.mode === "navigate";
  const kept = (await cache.match(request, { ignoreSearch: true }))
    || (page ? await cache.match(new URL("index.html", self.registration.scope).href) : undefined);
  const network = fetch(fresh(request)).then((response) => {
    if (response.ok && response.type === "basic") {
      const key = page ? new URL("index.html", self.registration.scope).href : request.url.split("?")[0];
      event.waitUntil(cache.put(key, response.clone()));
    }
    return response;
  });
  if (!kept) return network;
  event.waitUntil(network.catch(() => {}));
  return Promise.race([
    network.catch(() => kept),
    new Promise((resolve) => setTimeout(() => resolve(kept), PATIENCE)),
  ]);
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
