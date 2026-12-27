import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTypingNotice, createTypists, describeTypists, SEND_EVERY_MS, SHOWN_MS } from "../app/_lib/typing.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test("typing is told at once, then only now and then, and its end once", () => {
  const sent: boolean[] = [];
  const notice = createTypingNotice((isTyping) => sent.push(isTyping));
  notice.typed("   ");
  notice.stop();
  expect(sent).toEqual([]);
  for (const text of ["H", "He", "Hel"]) notice.typed(text);
  expect(sent).toEqual([true]);
  vi.advanceTimersByTime(SEND_EVERY_MS);
  notice.typed("Hell");
  expect(sent).toEqual([true, true]);
  notice.typed("");
  notice.stop();
  expect(sent).toEqual([true, true, false]);
  notice.typed("A");
  expect(sent).toEqual([true, true, false, true]);
});

test("someone is shown while they type, and dropped when they stop or go quiet", () => {
  let shown: string[] = [];
  const typists = createTypists((names) => (shown = names));
  typists.hear("Bob", true);
  vi.advanceTimersByTime(SEND_EVERY_MS);
  typists.hear("Carol", true);
  typists.hear("Bob", true);
  expect(shown).toEqual(["Bob", "Carol"]);
  typists.hear("Carol", false);
  typists.hear("Dave", false);
  expect(shown).toEqual(["Bob"]);
  vi.advanceTimersByTime(SHOWN_MS - 1);
  expect(shown).toEqual(["Bob"]);
  vi.advanceTimersByTime(1);
  expect(shown).toEqual([]);
});

test("the line names up to three people", () => {
  const line = (...names: string[]) => describeTypists(names).map(({ text }) => text).join("");
  expect(line()).toBe("");
  expect(line("Bob")).toBe("Bob is typing…");
  expect(line("Bob", "Carol")).toBe("Bob and Carol are typing…");
  expect(line("Bob", "Carol", "Dave")).toBe("Bob, Carol and Dave are typing…");
  expect(line("Bob", "Carol", "Dave", "Erin")).toBe("Several people are typing…");
});
