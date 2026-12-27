import type { Channel } from "../../src/message.ts";

/** The mention being typed just before the caret, if there is one. */
export function mentionBefore(text: string, caret: number): { start: number; typed: string } | null {
  const match = /(?:^|[\s(])@([^\s@]*)$/.exec(text.slice(0, caret));
  return match ? { start: caret - match[1]!.length - 1, typed: match[1]! } : null;
}

export function suggestNames(names: string[], typed: string): string[] {
  const start = typed.toLowerCase();
  return names.filter((name) => name.toLowerCase().split(/\s+/).some((word) => word.startsWith(start)));
}

/** The channels with a mention that was not there before. */
export function newMentions(before: Channel[], now: Channel[]): Channel[] {
  const known = new Map(before.map(({ name, mentionId }) => [name, mentionId]));
  return now.filter(({ name, mentionId }) => mentionId > (known.get(name) ?? 0));
}
