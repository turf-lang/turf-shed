import { expect, test } from "vitest";
import { directionOf, glideTime, goesThrough, pulled, REPLY_AT, speedOf, startsAtEdge } from "../app/_lib/swipe.ts";

test("a finger that barely moved has not decided yet", () => {
  expect(directionOf({ x: 0, y: 0 })).toBeNull();
  expect(directionOf({ x: -6, y: 5 })).toBeNull();
});

test("only a movement that is mostly sideways is a swipe", () => {
  expect(directionOf({ x: -12, y: 9 })).toBe("left");
  expect(directionOf({ x: 12, y: -9 })).toBe("right");
  expect(directionOf({ x: -9, y: 12 })).toBe("up-or-down");
  expect(directionOf({ x: 9, y: -12 })).toBe("up-or-down");
  expect(directionOf({ x: 20, y: 20 })).toBe("up-or-down");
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

test("the speed is that of the last moment", () => {
  const samples = [{ x: 0, at: 0 }, { x: 10, at: 500 }, { x: 50, at: 540 }];
  expect(speedOf(samples, 545)).toBe(1);
  expect(speedOf(samples.map(({ x, at }) => ({ x: -x, at })), 545)).toBe(-1);
});

test("a finger that rested, or touched only once, has no speed", () => {
  expect(speedOf([{ x: 0, at: 0 }, { x: 90, at: 30 }], 400)).toBe(0);
  expect(speedOf([{ x: 90, at: 30 }], 30)).toBe(0);
  expect(speedOf([], 30)).toBe(0);
});

test("a screen goes through when it is far enough or flicked", () => {
  expect(goesThrough(200, 0, 390)).toBe(true);
  expect(goesThrough(100, 0, 390)).toBe(false);
  expect(goesThrough(40, 0.8, 390)).toBe(true);
});

test("a flick back brings the screen back, however far it was", () => {
  expect(goesThrough(350, -0.8, 390)).toBe(false);
});

test("a faster finger makes a shorter glide, within limits", () => {
  expect(glideTime(300, 0)).toBe(300);
  expect(glideTime(300, 50)).toBe(150);
  expect(glideTime(100, 2)).toBeLessThan(glideTime(100, 1.6));
});
