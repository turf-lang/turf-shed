import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createInUse, RENEW_MS } from "../app/_lib/in-use.ts";
import { IN_USE_MS } from "../src/signal.ts";

let isVisible: boolean;
let isConnected: boolean;
let sent: boolean[];
let use: ReturnType<typeof createInUse>;

beforeEach(() => {
  vi.useFakeTimers();
  [isVisible, isConnected, sent] = [true, true, []];
  const send = (notice: object) => void sent.push((notice as { isInUse: boolean }).isInUse);
  use = createInUse({ isConnected: () => isConnected, send }, () => isVisible);
});
afterEach(() => void vi.useRealTimers());

test("use is told at once, then once a minute however much happens", () => {
  use.reconnect();
  for (let second = 0; second < 59; second++) {
    vi.advanceTimersByTime(1_000);
    use.touch();
  }
  expect(sent).toEqual([true]);
  vi.advanceTimersByTime(1_000);
  use.touch();
  expect(sent).toEqual([true, true]);
  expect(RENEW_MS).toBeLessThan(IN_USE_MS);
});

test("a hidden page says so once, and a page that comes back is in use again", () => {
  use.touch();
  isVisible = false;
  use.changeVisibility();
  use.changeVisibility();
  use.touch();
  expect(sent).toEqual([true, false]);
  isVisible = true;
  use.changeVisibility();
  expect(sent).toEqual([true, false, true]);
});

test("a new connection hears it again, unless nobody has touched the page for a while", () => {
  isConnected = false;
  use.touch();
  expect(sent).toEqual([]);
  isConnected = true;
  use.reconnect();
  use.reconnect();
  expect(sent).toEqual([true, true]);
  vi.advanceTimersByTime(RENEW_MS);
  use.reconnect();
  expect(sent).toEqual([true, true]);
});
