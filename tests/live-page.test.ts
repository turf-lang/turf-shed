import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createLive, retryDelay } from "../app/_lib/live-connection.ts";

type FakeSocket = Pick<WebSocket, "close" | "send"> & {
  onopen: () => void;
  onclose: () => void;
  onmessage: (event: { data: string }) => void;
};

let sockets: FakeSocket[];
let live: ReturnType<typeof createLive>;
let heard: string[];

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(1);
  sockets = [];
  heard = [];
  live = createLive(() => {
    const socket = { close: vi.fn(), send: vi.fn() } as unknown as FakeSocket;
    sockets.push(socket);
    return socket as unknown as WebSocket;
  });
  live.listen((change) => heard.push(change));
  live.start();
});

afterEach(() => {
  live.stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const last = () => sockets.at(-1)!;

test("a page hears that it connected, what changed, and that it lost the connection", () => {
  expect(live.isConnected()).toBe(false);
  last().onopen();
  expect(live.isConnected()).toBe(true);
  last().onmessage({ data: "pong" });
  last().onmessage({ data: JSON.stringify({ changed: "decisions" }) });
  last().onclose();
  expect(live.isConnected()).toBe(false);
  expect(heard).toEqual(["connection", "decisions", "connection"]);
});

test("a lost connection is opened again, later each time until one works", () => {
  for (const wait of [1_000, 2_000, 4_000]) {
    const before = sockets.length;
    last().onclose();
    vi.advanceTimersByTime(wait - 1);
    expect(sockets).toHaveLength(before);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(before + 1);
  }
  expect(heard).toEqual([]);

  last().onopen();
  last().onmessage({ data: "pong" });
  last().onclose();
  vi.advanceTimersByTime(1_000);
  expect(sockets).toHaveLength(5);
});

test("a connection that opens and closes at once does not reset the wait", () => {
  last().onclose();
  vi.advanceTimersByTime(1_000);
  last().onopen();
  last().onclose();
  vi.advanceTimersByTime(1_999);
  expect(sockets).toHaveLength(2);
});

test("a connection that stops answering is replaced", () => {
  last().onopen();
  last().onmessage({ data: "pong" });
  vi.advanceTimersByTime(60_000);
  expect(last().send).toHaveBeenCalledTimes(2);
  expect(live.isConnected()).toBe(true);

  vi.advanceTimersByTime(60_000);
  expect(live.isConnected()).toBe(false);
  expect(last().close).toHaveBeenCalled();
  vi.advanceTimersByTime(1_000);
  expect(sockets).toHaveLength(2);
});

test("nothing is opened again after stopping", () => {
  last().onopen();
  live.stop();
  expect(live.isConnected()).toBe(false);
  vi.advanceTimersByTime(3_600_000);
  expect(sockets).toHaveLength(1);
});

test("the wait stays between half a second and five minutes", () => {
  expect(retryDelay(0, 0)).toBe(500);
  expect([retryDelay(50, 0), retryDelay(50, 1)]).toEqual([150_000, 300_000]);
});

test("typing is told apart from a change, and is not sent without a connection", () => {
  const typing = { channel: "general", thread: null, isTyping: true };
  const typists: string[] = [];
  const stop = live.listenToTyping(({ name }) => typists.push(name));
  live.send({ typing });
  expect(last().send).not.toHaveBeenCalled();

  last().onopen();
  live.send({ typing });
  expect(last().send).toHaveBeenLastCalledWith(JSON.stringify({ typing }));
  last().onmessage({ data: JSON.stringify({ typing: { ...typing, name: "Bob" } }) });
  stop();
  last().onmessage({ data: JSON.stringify({ typing: { ...typing, name: "Carol" } }) });
  expect(typists).toEqual(["Bob"]);
  expect(heard).toEqual(["connection"]);
});
