import { useSyncExternalStore } from "react";
import { DEFAULTS, KEY, parsePreferences, type Preferences } from "./preferences.ts";

let current: Preferences | null = null;
const listeners = new Set<() => void>();

export function readPreferences(): Preferences {
  if (current) return current;
  try {
    current = parsePreferences(localStorage.getItem(KEY));
  } catch {
    current = DEFAULTS;
  }
  return current;
}

export function savePreferences(change: Partial<Preferences>) {
  update({ ...readPreferences(), ...change });
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {}
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribe, readPreferences, () => DEFAULTS);
}

function update(next: Preferences) {
  current = next;
  document.documentElement.dataset.palette = next.palette;
  document.documentElement.dataset.appearance = next.appearance;
  document.documentElement.dataset.sidebar = next.sidebar;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  function followOtherTabs(event: StorageEvent) {
    if (event.key === KEY) update(parsePreferences(event.newValue));
  }
  listeners.add(listener);
  window.addEventListener("storage", followOtherTabs);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", followOtherTabs);
  };
}
