import { expect, test } from "vitest";
import { isPull, pulled, REPLY_AT, startsAtEdge } from "../app/_lib/swipe.ts";

test("a finger that barely moved has not decided yet", () => {
  expect(isPull({ x: 0, y: 0 })).toBeNull();
  expect(isPull({ x: -6, y: 5 })).toBeNull();
});

test("only a movement that is mostly to the left pulls a message", () => {
  expect(isPull({ x: -12, y: 0 })).toBe(true);
  expect(isPull({ x: -12, y: 9 })).toBe(true);
  expect(isPull({ x: -9, y: 12 })).toBe(false);
  expect(isPull({ x: -9, y: -12 })).toBe(false);
  expect(isPull({ x: 0, y: 30 })).toBe(false);
  expect(isPull({ x: 30, y: 0 })).toBe(false);
});

test("a message stays under the finger until it would reply, and then resists", () => {
  expect(pulled(1)).toBe(1);
  expect(pulled(REPLY_AT)).toBe(REPLY_AT);
  expect(pulled(REPLY_AT + 100)).toBeGreaterThan(REPLY_AT);
  expect(pulled(REPLY_AT + 100)).toBeLessThan(REPLY_AT + 30);
});

test("a message cannot be pushed to the right", () => {
  expect(pulled(-40)).toBe(0);
});

test("both sides of the screen are left to the phone", () => {
  expect(startsAtEdge(5, 390)).toBe(true);
  expect(startsAtEdge(385, 390)).toBe(true);
  expect(startsAtEdge(40, 390)).toBe(false);
  expect(startsAtEdge(350, 390)).toBe(false);
});
