import type { Point } from "./placing.ts";

/** How far a message has to be pulled aside before letting go of it replies. */
export const REPLY_AT = 64;

const EDGE_PX = 24;
const DECIDED_PX = 10;
const RESISTANCE = 0.2;

const FLICK_PX_PER_MS = 0.4;
const FAR_ENOUGH = 0.4;
const SPEED_WINDOW_MS = 80;
const SHORTEST_MS = 150;
const LONGEST_MS = 300;

/** Slows down towards the end. It starts `EASING_START` times as fast as a steady movement would. */
export const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASING_START = 1 / 0.22;

export type Direction = "left" | "right" | "up-or-down";
export type Sample = { x: number; at: number };

/** Phones go back or forward when a finger comes in from the side of the screen. */
export function startsAtEdge(x: number, screenWidth: number): boolean {
  return x < EDGE_PX || x > screenWidth - EDGE_PX;
}

/** Where a finger that moved this far is going, or null while it is too early to say. */
export function directionOf({ x, y }: Point): Direction | null {
  if (Math.hypot(x, y) < DECIDED_PX) return null;
  if (Math.abs(x) <= Math.abs(y)) return "up-or-down";
  return x < 0 ? "left" : "right";
}

/** How far the message goes with the finger. Past the point where it replies, it resists. */
export function pulled(distance: number): number {
  if (distance <= REPLY_AT) return Math.max(0, distance);
  return REPLY_AT + (distance - REPLY_AT) * RESISTANCE;
}

/** Pixels per millisecond at `now`, and negative to the left. A finger that rested before it let go has no speed. */
export function speedOf(samples: Sample[], now: number): number {
  const recent = samples.filter(({ at }) => now - at <= SPEED_WINDOW_MS);
  const [first, last] = [recent[0], recent.at(-1)];
  return first && last && last.at > first.at ? (last.x - first.x) / (last.at - first.at) : 0;
}

/** Whether a screen goes all the way once it is let go. `moved` and `speed` count towards where it would go. */
export function goesThrough(moved: number, speed: number, width: number): boolean {
  if (Math.abs(speed) >= FLICK_PX_PER_MS) return speed > 0;
  return moved > width * FAR_ENOUGH;
}

/** How long a screen glides over what is left, so that it leaves the finger at about the finger's speed. */
export function glideTime(left: number, speed: number): number {
  const matching = (EASING_START * left) / Math.max(Math.abs(speed), 0.01);
  return Math.min(Math.max(matching, SHORTEST_MS), LONGEST_MS);
}
