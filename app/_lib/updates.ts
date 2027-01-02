import { LINK_LIMIT, readGithubLink, type Update, type UpdateKind } from "../../src/update.ts";
import { formatDay } from "./time.ts";

export const KIND_LABELS: Record<UpdateKind, string> = { added: "Added", fixed: "Fixed", changed: "Changed" };

/** Takes them newest first, as the API lists them. */
export function groupByDay(updates: Update[], now = new Date(), locale?: string): { day: string; updates: Update[] }[] {
  const groups: { day: string; updates: Update[] }[] = [];
  for (const update of updates) {
    const day = formatDay(update.createdAt, now, locale);
    if (groups.at(-1)?.day === day) groups.at(-1)!.updates.push(update);
    else groups.push({ day, updates: [update] });
  }
  return groups;
}

/** Adds the links in a text to those already there. Returns what is wrong when the text holds anything else. */
export function addLinks(links: string[], text: string): { links: string[] } | { problem: string } {
  const found = text.trim().split(/\s+/).map(readGithubLink);
  if (found.some((link) => link === null)) return { problem: "That isn’t a link to a GitHub issue or pull request." };
  const all = [...new Set([...links, ...found.map((link) => link!.url)])];
  return all.length > LINK_LIMIT ? { problem: `An update can have up to ${LINK_LIMIT} links.` } : { links: all };
}
