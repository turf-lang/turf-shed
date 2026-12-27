import { beforeEach, expect, test } from "vitest";
import { createFollower } from "../app/_lib/follow.ts";

let isReady: boolean;
let loads: { signal: AbortSignal; finish: () => void; fail: () => void }[];
let follower: ReturnType<typeof createFollower>;

beforeEach(() => {
  isReady = true;
  loads = [];
  follower = createFollower(
    (signal) =>
      new Promise((resolve, reject) => {
        loads.push({ signal, finish: resolve, fail: () => reject(new Error("offline")) });
      }),
    () => isReady,
  );
});

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test("nothing is loaded without news", async () => {
  await follower.catchUp();
  expect(loads).toHaveLength(0);
});

test("news that comes while loading leads to one more load, not one each", async () => {
  void follower.hear();
  for (let i = 0; i < 5; i++) void follower.hear();
  expect(loads).toHaveLength(1);
  loads[0]!.finish();
  await settled();
  expect(loads).toHaveLength(2);
  loads[1]!.finish();
  await settled();
  expect(loads).toHaveLength(2);
});

test("a hidden or paused page loads once when it is back", async () => {
  isReady = false;
  void follower.hear();
  void follower.hear();
  expect(loads).toHaveLength(0);
  isReady = true;
  void follower.catchUp();
  expect(loads).toHaveLength(1);
});

test("an interrupted load is dropped and done again later", async () => {
  void follower.hear();
  isReady = false;
  follower.interrupt();
  expect(loads[0]!.signal.aborted).toBe(true);
  loads[0]!.finish();
  await settled();
  expect(loads).toHaveLength(1);

  isReady = true;
  void follower.catchUp();
  expect(loads).toHaveLength(2);
  expect(loads[1]!.signal.aborted).toBe(false);
});

test("a failed load is not repeated until there is a reason to", async () => {
  void follower.hear();
  loads[0]!.fail();
  await settled();
  expect(loads).toHaveLength(1);
  void follower.catchUp();
  expect(loads).toHaveLength(2);
});
