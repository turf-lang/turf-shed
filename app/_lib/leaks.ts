import type { LeakPlace, Redaction } from "../../src/leak.ts";
import type { Person } from "../../src/person.ts";
import { writerOf } from "./people.ts";

export type LeakRow = { key: string; kind: LeakPlace["kind"]; name: string; about: string; where: string };

/** As the pages call them. */
const FIELD_NAMES: Record<string, string> = {
  next: "Next",
  blockers: "Blocked",
  inProgress: "In progress",
  gotchas: "Gotchas",
  done: "Done",
  outcome: "the outcome",
  reason: "Why",
  problem: "the problem",
  symptoms: "How to recognise it",
  workaround: "Workaround",
  ending: "How it ended",
  title: "the title",
  summary: "the summary",
};

/** Who made the latest change to an entry, whether they edited it or took a key out. */
export function lastChangedBy(entry: Redaction & { editedAt: string | null; editedBy: string | null }): string | null {
  const { editedAt, editedBy, redactedAt, redactedBy } = entry;
  return redactedAt !== null && redactedAt > (editedAt ?? "") ? redactedBy : editedBy;
}

const ENTRY_NAMES = { decision: "Decision", "known-issue": "Known issue", update: "Update" };
const NAMES_SHOWN = 3;
const list = new Intl.ListFormat("en-GB");

export const countPlaces = (count: number) => (count === 1 ? "1 place" : `${count} places`);

const timesIn = (count: number) => (count === 1 ? "Once" : count === 2 ? "Twice" : `${count} times`);

/** One row for each entry, and one for all messages, because there can be many. */
export function leakRows(places: LeakPlace[], people: Person[]): LeakRow[] {
  const rows: LeakRow[] = [];
  for (const place of places) {
    if (place.kind === "message") continue;
    const where = `${timesIn(place.count)}, in ${list.format(place.fields.map((field) => FIELD_NAMES[field] ?? field))}`;
    const key = `${place.kind} ${place.id}`;
    if (place.kind === "handoff") {
      const name = place.number === null ? "Your draft" : `Handoff ${place.number}`;
      rows.push({ key, kind: place.kind, name, about: `${place.repo} on ${place.branch}`, where });
    } else {
      const name = `${ENTRY_NAMES[place.kind]} ${place.id}`;
      rows.push({ key, kind: place.kind, name, about: place.title, where });
    }
  }
  const messages = places.filter((place) => place.kind === "message");
  if (messages.length > 0) {
    rows.push({
      key: "messages",
      kind: "message",
      name: messages.length === 1 ? "1 message" : `${messages.length} messages`,
      about: `in ${listSome(messages.map(({ channel }) => `#${channel}`))}`,
      where: `By ${listSome(messages.map((message) => writerOf(people, message)))}`,
    });
  }
  return rows;
}

function listSome(names: string[]): string {
  const all = [...new Set(names)];
  const isLong = all.length > NAMES_SHOWN + 1;
  return list.format(isLong ? [...all.slice(0, NAMES_SHOWN), `${all.length - NAMES_SHOWN} more`] : all);
}
