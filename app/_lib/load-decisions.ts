import type { Decision } from "../../src/decision.ts";
import type { Message } from "../../src/message.ts";
import { getJson } from "./api.ts";

export type LoadedDecision = { decision: Decision; thread: Message };

export function loadDecision(id: string | number, signal?: AbortSignal): Promise<LoadedDecision> {
  return getJson(`/decisions/${encodeURIComponent(id)}`, signal);
}

export async function loadDecisions(signal: AbortSignal): Promise<Decision[]> {
  return (await getJson<{ decisions: Decision[] }>("/decisions", signal)).decisions;
}

export async function loadPastDecisions(signal: AbortSignal): Promise<Decision[]> {
  return (await getJson<{ decisions: Decision[] }>("/decisions?state=dropped,replaced", signal)).decisions;
}
