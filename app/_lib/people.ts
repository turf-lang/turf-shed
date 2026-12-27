import { agentLabel, type Person } from "../../src/person.ts";

const GOLDEN_ANGLE = 137.508;
/** Gives the first member a blue. */
const FIRST_HUE = 262;
/** Lands between the colours of the members who joined near the owner, the owner included. */
const AGENT_TURN = 111;
/** Keeps the agents of one member apart from each other and from those of a small team. */
const AGENT_STEP = 67;

export function findPerson(people: Person[], name: string): Person | undefined {
  return people.find((person) => person.name.toLowerCase() === name.toLowerCase());
}

/** What a member is called on every page. To mention them, others type `name`. */
export function shownName(people: Person[], name: string): string {
  return findPerson(people, name)?.realName ?? name;
}

/** An agent together with its member, as "Claude via alice". */
export function writerOf(people: Person[], { author, agent }: { author: string; agent: string | null }): string {
  const name = shownName(people, author);
  return agent ? agentLabel(agent, name) : name;
}

/** Whom a mention names: a member, or an agent as "Claude via alice". */
export function whoIs(people: Person[], mentioned: string): { name: string; agent: string | null } {
  const isMentioned = (name: string) => name.toLowerCase() === mentioned.toLowerCase();
  for (const { name, agents } of people) {
    if (isMentioned(name)) return { name, agent: null };
    const agent = agents.find((agent) => isMentioned(agentLabel(agent.name, name)));
    if (agent) return { name, agent: agent.name };
  }
  return { name: mentioned, agent: null };
}

/** The colour a member chose, or else one that belongs to them alone. */
export function hueOf(people: Person[], name: string): number {
  return findPerson(people, name)?.hue ?? placeHueOf(people, name);
}

/** The colour that follows from when someone joined. Steps of the golden angle never land on a hue twice and keep
 * members who joined near each other far apart. A name that is not in the list gets a hue from its letters. */
export function placeHueOf(people: Person[], name: string): number {
  const place = people.findIndex((person) => person.name.toLowerCase() === name.toLowerCase());
  const letters = Array.from(name.toLowerCase());
  const step = place >= 0 ? place : letters.reduce((hash, letter) => (hash * 31 + letter.codePointAt(0)!) % 9973, 0);
  return Math.round((FIRST_HUE + step * GOLDEN_ANGLE) % 360);
}

/** An agent's own colour, which stays the same when its member chooses another one for themselves. */
export function agentHueOf(people: Person[], owner: string, agent: string): number {
  const place = findPerson(people, owner)?.agents.findIndex(({ name }) => name === agent) ?? 0;
  return (placeHueOf(people, owner) + AGENT_TURN + Math.max(place, 0) * AGENT_STEP) % 360;
}
