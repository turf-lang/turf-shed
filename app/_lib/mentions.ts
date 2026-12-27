import type { Person } from "../../src/person.ts";
import { shownName } from "./people.ts";

/** The mention being typed just before the caret, if there is one. */
export function mentionBefore(text: string, caret: number): { start: number; typed: string } | null {
  const match = /(?:^|[\s(])@([^\s@]*)$/.exec(text.slice(0, caret));
  return match ? { start: caret - match[1]!.length - 1, typed: match[1]! } : null;
}

/** Finds a member by their real name too, which is the one that others see. */
export function suggestNames(names: string[], people: Person[], typed: string): string[] {
  const start = typed.toLowerCase();
  return names.filter((name) => `${name} ${shownName(people, name)}`.toLowerCase().split(/\s+/).some((word) => word.startsWith(start)));
}
