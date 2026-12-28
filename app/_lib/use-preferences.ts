import { useSyncExternalStore } from "react";
import { DEFAULTS, holdPreferences, KEY, parsePreferences, type Preferences, readPreferences, showPreferences } from "./preferences.ts";

const listeners = new Set<() => void>();

export function savePreferences(change: Partial<Preferences>) {
  update({ ...readPreferences(), ...change });
  try {
    localStorage.setItem(KEY, JSON.stringify(readPreferences()));
  } catch {}
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribe, readPreferences, () => DEFAULTS);
}

/** For a component on a page that shows a time of day, so that it changes as soon as the member picks another clock. */
export function useClock() {
  usePreferences();
}

function update(next: Preferences) {
  holdPreferences(next);
  showPreferences(document.documentElement, next);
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
