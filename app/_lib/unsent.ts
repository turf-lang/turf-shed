const PREFIX = "unsent:";

/** Keeps text across pages in a browser that refuses storage, though not across a reload. */
const kept = new Map<string, string>();

export function readUnsent(key: string): string {
  try {
    return kept.get(key) ?? sessionStorage.getItem(PREFIX + key) ?? "";
  } catch {
    return "";
  }
}

/** Lasts as long as the tab, so that a private thought does not stay on a shared computer. */
export function keepUnsent(key: string, text: string) {
  if (text) kept.set(key, text);
  else kept.delete(key);
  try {
    if (text) sessionStorage.setItem(PREFIX + key, text);
    else sessionStorage.removeItem(PREFIX + key);
  } catch {}
}

/** For a channel with a new name: takes along what waits in its box and in those of its threads. */
export function moveUnsent(from: string, to: string) {
  let stored: string[] = [];
  try {
    stored = Object.keys(sessionStorage).filter((key) => key.startsWith(PREFIX)).map((key) => key.slice(PREFIX.length));
  } catch {}
  for (const key of new Set([...kept.keys(), ...stored])) {
    if (key !== from && !key.startsWith(`${from}/`) && !key.startsWith(`${from}:`)) continue;
    const moved = to + key.slice(from.length);
    if (readUnsent(moved)) continue;
    keepUnsent(moved, readUnsent(key));
    keepUnsent(key, "");
  }
}
