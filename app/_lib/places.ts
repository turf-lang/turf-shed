import type { Handoff } from "../../src/handoff.ts";
import type { Channel } from "../../src/message.ts";
import { plainText } from "./notes.ts";

export type Place = { kind: "channel" | "handoff"; href: string; label: string; detail: string };

/** Everywhere the switcher can go. Channels with something unread come first. */
export function listPlaces(channels: Channel[], handoffs: Handoff[]): Place[] {
  const unreadFirst = [...channels].sort((a, b) => Number(b.unread) - Number(a.unread));
  return [
    ...unreadFirst.map(({ name, unread }): Place => {
      return { kind: "channel", href: `/channels/${name}`, label: name, detail: unread ? "Unread" : "" };
    }),
    ...handoffs.map(({ id, next, repo, branch, author, state }): Place => {
      const detail = `${repo} on ${branch}, ${state === "draft" ? "your draft" : author}`;
      return { kind: "handoff", href: `/handoffs/${id}`, label: plainText(next).split("\n")[0]!, detail };
    }),
  ];
}

/** Keeps the places that contain every word typed. A leading # leaves only channels. */
export function findPlaces(places: Place[], typed: string): Place[] {
  const query = typed.trim().toLowerCase();
  const words = query.replace(/^#/, "").split(/\s+/).filter(Boolean);
  const rank = ({ label }: Place) => {
    const text = label.toLowerCase();
    if (words.length === 0 || text.startsWith(words[0]!)) return 0;
    return text.split(/[\s-]+/).some((word) => word.startsWith(words[0]!)) ? 1 : 2;
  };
  return places
    .filter(({ kind, label, detail }) => {
      const text = `${label} ${detail}`.toLowerCase();
      return (kind === "channel" || !query.startsWith("#")) && words.every((word) => text.includes(word));
    })
    .sort((a, b) => rank(a) - rank(b));
}
