import { agentLabel, type Person } from "../../src/person.ts";

const GOLDEN_ANGLE = 137.508;
/** Gives the first member a blue. */
const FIRST_HUE = 262;
/** Lands between the colours of the members who joined near the owner, the owner included. */
const AGENT_TURN = 111;

export function findPerson(people: Person[], name: string): Person | undefined {
  return people.find((person) => person.name.toLowerCase() === name.toLowerCase());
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

/** A colour that belongs to one member. Steps of the golden angle never land on a hue twice and keep members who joined
 * near each other far apart. A name that is not in the list gets a hue from its letters. */
export function hueOf(people: Person[], name: string): number {
  const place = people.findIndex((person) => person.name.toLowerCase() === name.toLowerCase());
  const letters = Array.from(name.toLowerCase());
  const step = place >= 0 ? place : letters.reduce((hash, letter) => (hash * 31 + letter.codePointAt(0)!) % 9973, 0);
  return Math.round((FIRST_HUE + step * GOLDEN_ANGLE) % 360);
}

/** All agents of one member share a colour that is not the member's own, so two agents called Claude can be told apart. */
export function agentHueOf(people: Person[], owner: string): number {
  return (hueOf(people, owner) + AGENT_TURN) % 360;
}
