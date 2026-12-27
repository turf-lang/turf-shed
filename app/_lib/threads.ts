import type { Message } from "../../src/message.ts";
import { agentLabel } from "../../src/person.ts";
import { plainText } from "./notes.ts";

export function writerOf({ author, agent }: { author: string; agent: string | null }): string {
  return agent ? agentLabel(agent, author) : author;
}

/** The first line of the message that started a thread, or null when it says nothing about the subject. */
export function threadSubject({ body, decisionId, knownIssueId }: Message): string | null {
  if (decisionId !== null || knownIssueId !== null) return null;
  return plainText(body).split("\n").find((line) => line.trim()) || null;
}
