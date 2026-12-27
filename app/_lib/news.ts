import type { News } from "../../src/message.ts";
import type { Person } from "../../src/person.ts";
import { writerOf } from "./people.ts";
import { threadSubject } from "./threads.ts";
import { formatAge } from "./time.ts";

const SUBJECT_LENGTH = 60;

/** Says why a line is in someone's news, for below what was written. */
export function describeNews({ message, subject: about, start, newCount }: News, viewer: string | null, people: Person[]): string {
  const writer = writerOf(people, message);
  const place = `in #${message.channel}, ${formatAge(message.createdAt)}`;
  if (about !== null && newCount < 2) {
    const event = message.body.split(":")[0]!;
    return `${writer} ${event[0]!.toLowerCase()}${event.slice(1)} ${place}`;
  }
  if (start === null) {
    const isAnswer = message.replyTo?.author === viewer && message.replyTo.agent === null;
    const isNamed = viewer !== null && message.mentions.includes(viewer);
    return `${writer} ${isAnswer && !isNamed ? "replied to you" : "mentioned you"} ${place}`;
  }
  const whose = start.author === viewer && start.agent === null ? "your thread" : "the thread";
  const subject = threadSubject(start);
  const thread = subject ? `${whose} “${shorten(subject)}”` : whose === "your thread" ? whose : "a thread of yours";
  return newCount > 1 ? `${newCount} new replies in ${thread} ${place}` : `${writer} replied in ${thread} ${place}`;
}

function shorten(text: string): string {
  const letters = Array.from(text);
  return letters.length > SUBJECT_LENGTH ? `${letters.slice(0, SUBJECT_LENGTH).join("").trimEnd()}…` : text;
}
