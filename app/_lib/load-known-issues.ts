import type { KnownIssue } from "../../src/known-issue.ts";
import type { Message } from "../../src/message.ts";
import { getJson } from "./api.ts";

export type LoadedKnownIssue = { knownIssue: KnownIssue; thread: Message };

export function loadKnownIssue(id: string | number, signal?: AbortSignal): Promise<LoadedKnownIssue> {
  return getJson(`/known-issues/${encodeURIComponent(id)}`, signal);
}

export async function loadOpenIssues(signal: AbortSignal): Promise<KnownIssue[]> {
  return (await getJson<{ knownIssues: KnownIssue[] }>("/known-issues", signal)).knownIssues;
}

export async function loadClosedIssues(signal: AbortSignal): Promise<KnownIssue[]> {
  return (await getJson<{ knownIssues: KnownIssue[] }>("/known-issues?state=closed", signal)).knownIssues;
}
