import { type Reaction, REACTIONS, type ReactionKind } from "../../src/message.ts";
import type { Person } from "../../src/person.ts";
import { shownName } from "./people.ts";

export const REACTION_LOOKS: Record<ReactionKind, { label: string; emoji: string }> = {
  like: { label: "Like", emoji: "👍" },
  dislike: { label: "Dislike", emoji: "👎" },
  love: { label: "Love", emoji: "❤️" },
  funny: { label: "Funny", emoji: "😂" },
};

const list = new Intl.ListFormat("en-GB");

export function reactionOf(reactions: Reaction[], name: string): ReactionKind | null {
  return reactions.find(({ by }) => by.includes(name))?.kind ?? null;
}

/** The reactions as they will be once `name` has only this one, or none. */
export function withReaction(reactions: Reaction[], name: string, kind: ReactionKind | null): Reaction[] {
  if (reactionOf(reactions, name) === kind) return reactions;
  return REACTIONS.map((one) => {
    const others = reactions.find((reaction) => reaction.kind === one)?.by.filter((person) => person !== name) ?? [];
    return { kind: one, by: one === kind ? [...others, name] : others };
  }).filter(({ by }) => by.length > 0);
}

/** Everyone who chose it, with the viewer last. */
export function nameThem(by: string[], viewer: string, people: Person[]): string {
  const others = by.filter((name) => name !== viewer).map((name) => shownName(people, name));
  return list.format(others.length < by.length ? [...others, "you"] : others);
}
