import type { Decision } from "../../src/decision.ts";

/** Keeps the order it is given, so the latest month comes first in a list from the API. */
export function groupByMonth(decisions: Decision[], locale?: string): { month: string; decisions: Decision[] }[] {
  const format = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" });
  const groups = Map.groupBy(decisions, ({ settledAt, createdAt }) => format.format(new Date(settledAt ?? createdAt)));
  return [...groups].map(([month, decisions]) => ({ month, decisions }));
}
