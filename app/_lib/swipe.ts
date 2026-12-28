import type { Point } from "./placing.ts";

/** How far a message has to be pulled aside before letting go of it replies. */
export const REPLY_AT = 64;

const EDGE_PX = 24;
const DECIDED_PX = 10;
const RESISTANCE = 0.2;

/** Phones go back or forward when a finger comes in from the side of the screen. */
export function startsAtEdge(x: number, screenWidth: number): boolean {
  return x < EDGE_PX || x > screenWidth - EDGE_PX;
}

/** Whether a finger that moved this far pulls a message to the left, or null while it is too early to say. */
export function isPull({ x, y }: Point): boolean | null {
  if (Math.hypot(x, y) < DECIDED_PX) return null;
  return -x > Math.abs(y);
}

/** How far the message goes with the finger. Past the point where it replies, it resists. */
export function pulled(distance: number): number {
  if (distance <= REPLY_AT) return Math.max(0, distance);
  return REPLY_AT + (distance - REPLY_AT) * RESISTANCE;
}
