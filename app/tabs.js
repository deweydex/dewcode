// The notebooks open in this browser tab, in the order they were opened. Kept
// in sessionStorage, so each browser tab has its own list and a new one starts
// empty. Each is its address (the part after #) and the name it last had.

const KEY = "dewcode:open";

export function openTabs() {
  try {
    const list = JSON.parse(sessionStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list.filter((t) => t && typeof t.route === "string") : [];
  } catch { return []; }
}

function store(list) {
  try { sessionStorage.setItem(KEY, JSON.stringify(list)); } catch { /* a full or refused store keeps the old list */ }
}

// Add a notebook to the list, or give it its new name if it is there already.
export function rememberTab(route, name) {
  const list = openTabs();
  const tab = list.find((t) => t.route === route);
  if (tab) tab.name = name;
  else list.push({ route, name });
  store(list);
}

// Take a notebook off the list. Returns the address of the one beside it
// (the next, or else the one before), or null when none is left.
export function forgetTab(route) {
  const list = openTabs();
  const at = list.findIndex((t) => t.route === route);
  if (at < 0) return list[0]?.route ?? null;
  list.splice(at, 1);
  store(list);
  return (list[at] || list[at - 1])?.route ?? null;
}
