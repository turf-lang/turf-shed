import type { Message } from "../../src/message.ts";
import { agentLabel, type AgentProfile, type Person } from "../../src/person.ts";
import { findPerson, shownName, writerOf } from "./people.ts";

export type NamedAgent = { name: string; owner: string };
export type TeamAgent = AgentProfile & NamedAgent;

export const labelOf = ({ name, owner }: NamedAgent) => agentLabel(name, owner);

/** The agents that can still post: the viewer's own first, then those that are listening. */
export function listAgents(people: Person[], viewer: string | null): TeamAgent[] {
  const rank = ({ owner, isListening }: TeamAgent) => (owner === viewer ? 0 : 2) + (isListening ? 0 : 1);
  return people
    .flatMap(({ name: owner, agents }) => agents.map((agent) => ({ ...agent, owner })))
    .filter(({ isActive }) => isActive)
    .sort((a, b) => rank(a) - rank(b));
}

/** Matches any word of "Claude via alice", so that typing the member's name finds their agents too, also their real one. */
export function suggestAgents(agents: TeamAgent[], people: Person[], typed: string): TeamAgent[] {
  const start = typed.toLowerCase();
  const isMatch = ({ name, owner }: TeamAgent) =>
    `${name} ${owner} ${shownName(people, owner)}`.toLowerCase().split(/\s+/).some((word) => word.startsWith(start));
  return agents.filter(isMatch).sort((a, b) => Number(b.isListening) - Number(a.isListening));
}

/** Everyone's agents that a reply in this thread calls: those that wrote in it or were mentioned in it. */
export function agentsIn(thread: Message[]): NamedAgent[] {
  const found = thread
    .filter(({ deletedAt }) => !deletedAt)
    .flatMap(({ author, agent, mentionedAgents }) => [...(agent ? [{ name: agent, owner: author }] : []), ...mentionedAgents]);
  return [...new Map(found.map((agent) => [labelOf(agent), agent])).values()];
}

export type Reach = { isListening: boolean; text: string; isOwn: boolean };

/** Whether a reply reaches these agents now, in one line for each case. Those that lost their token are left out. */
export function describeReach(named: NamedAgent[], people: Person[], viewer: string): Reach[] {
  const agents = named.flatMap(({ name, owner }) => {
    const profile = findPerson(people, owner)?.agents.find((agent) => agent.name === name);
    return profile?.isActive ? [{ ...profile, owner }] : [];
  });
  const listening = agents.filter(({ isListening }) => isListening);
  const own = agents.filter(({ isListening, owner }) => !isListening && owner === viewer);
  const others = agents.filter(({ isListening, owner }) => !isListening && owner !== viewer);
  const label = ({ name, owner }: NamedAgent) => writerOf(people, { author: owner, agent: name });
  const lines: Reach[] = [];
  if (listening.length > 0) {
    const text = `${join(listening.map(label))} ${listening.length === 1 ? "is" : "are"} listening.`;
    lines.push({ isListening: true, isOwn: false, text });
  }
  if (own.length > 0) {
    const names = join(own.map(({ name }) => name));
    const text = own.length === 1 ? `${names}, your agent, isn’t listening.` : `${names}, your agents, aren’t listening.`;
    lines.push({ isListening: false, isOwn: true, text });
  }
  if (others.length > 0) {
    const text =
      others.length === 1
        ? `${label(others[0]!)} isn’t listening. It sees this when ${shownName(people, others[0]!.owner)} asks it to check Shed.`
        : `${join(others.map(label))} aren’t listening. They see this when they’re asked to check Shed.`;
    lines.push({ isListening: false, isOwn: false, text });
  }
  return lines;
}

function join(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
