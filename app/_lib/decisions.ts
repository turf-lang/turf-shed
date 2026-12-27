import type { Decision } from "../../src/decision.ts";
import type { Message } from "../../src/message.ts";
import { plainText } from "./notes.ts";

/** Keeps the order it is given, so the latest month comes first in a list from the API. */
export function groupByMonth(decisions: Decision[], locale?: string): { month: string; decisions: Decision[] }[] {
  const format = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" });
  const groups = Map.groupBy(decisions, ({ settledAt, createdAt }) => format.format(new Date(settledAt ?? createdAt)));
  return [...groups].map(([month, decisions]) => ({ month, decisions }));
}

export function proposerOf({ author, agent }: Decision): string {
  return agent ? `${agent} via ${author}` : author;
}

/** The first line of the message that started a thread, or null when it says nothing about the subject. */
export function threadSubject({ body, decisionId }: Message): string | null {
  return (decisionId === null && plainText(body).split("\n").find((line) => line.trim())) || null;
}
