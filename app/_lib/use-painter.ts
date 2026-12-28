import { useEffect, useSyncExternalStore } from "react";
import type { Painter } from "./code-colours.ts";

/** What each name in a message led to. Null means that Shed does not know the language. */
const painters = new Map<string, Painter | null>();
const listeners = new Set<() => void>();

/** What colours code in this language. Null until its grammar has arrived, which the first code in that language asks for. */
export function usePainter(language: string | null): Painter | null {
  useEffect(() => {
    if (language) void load(language);
  }, [language]);
  const read = () => (language ? (painters.get(language) ?? null) : null);
  return useSyncExternalStore(subscribe, read, () => null);
}

async function load(language: string) {
  // The check on `window` keeps the grammars out of the Worker, whose size is limited.
  if (painters.has(language) || typeof window === "undefined") return;
  try {
    const { loadPainter } = await import("./code-colours.ts");
    painters.set(language, await loadPainter(language));
  } catch {
    // The code stays readable in one colour, and the next message with this language asks again.
    return;
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
