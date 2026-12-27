import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createDevice, signOut } from "../app/_lib/device.ts";
import { decode64 } from "../src/base64.ts";

const KEY = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const OTHER_KEY = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const FIND = "/api/me/devices/find";
const SAVE = "/api/me/devices";
const TEST = "/api/me/devices/test";
const REMOVE = "/api/me/devices/remove";
const OTHERS = "/api/me/devices/remove-others";

let subscription: { endpoint: string; unsubscribe: () => Promise<boolean> } | null;
let subscriptions: number;
let server: { key: string | null; endpoint: string | null; others: number; test: string; isReachable: boolean };
let asked: [path: string, endpoint: string | null][];
let permission: NotificationPermission;

function subscribeWith(key: string) {
  const endpoint = `https://push.example.net/${++subscriptions}`;
  subscription = {
    endpoint,
    options: { applicationServerKey: decode64(key).buffer },
    toJSON: () => ({ endpoint, keys: { p256dh: "p256dh", auth: "auth" } }),
    unsubscribe: async () => {
      subscription = null;
      return true;
    },
  } as typeof subscription;
  return subscription;
}

beforeEach(() => {
  [subscription, subscriptions, asked, permission] = [null, 0, [], "default"];
  server = { key: KEY, endpoint: null, others: 0, test: "sent", isReachable: true };
  const pushManager = {
    getSubscription: async () => subscription,
    subscribe: async ({ applicationServerKey }: { applicationServerKey: string }) => subscribeWith(applicationServerKey),
  };
  const registration = { pushManager };
  const serviceWorker = { register: async () => registration, getRegistration: async () => registration, ready: Promise.resolve(registration) };
  vi.stubGlobal("navigator", { userAgent: "Linux", maxTouchPoints: 0, serviceWorker });
  const asks = { get permission() { return permission; }, requestPermission: async () => (permission = "granted") };
  vi.stubGlobal("Notification", asks);
  vi.stubGlobal("window", { PushManager: {}, serviceWorker, Notification: asks });
  vi.stubGlobal("location", { assign: vi.fn() });
  vi.stubGlobal("fetch", async (path: string, { body }: { body: string }) => {
    const { endpoint } = JSON.parse(body);
    asked.push([path, endpoint]);
    if (!server.isReachable) throw new TypeError("no connection");
    if (path === SAVE) server.endpoint = endpoint;
    if (path === REMOVE) server.endpoint = null;
    if (path === TEST) return Response.json({ result: server.test });
    const state = { isOn: server.endpoint !== null && server.endpoint === endpoint, others: server.others };
    return Response.json(path === FIND ? { key: server.key, ...state } : state);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open() {
  const device = createDevice();
  await device.load();
  return device;
}

test("turning them on asks the browser, saves the device and sends a test", async () => {
  const device = await open();
  expect(device.read()).toMatchObject({ status: "ready", isOn: false });
  await device.turnOn();
  expect(device.read()).toMatchObject({ isOn: true, isBusy: false, test: "sent", problem: null });
  const endpoint = "https://push.example.net/1";
  expect(asked).toEqual([[FIND, null], [SAVE, endpoint], [TEST, endpoint]]);
  expect((await open()).read()).toMatchObject({ isOn: true, test: null });
});

test("a browser that refuses says why, and a question that was closed changes nothing", async () => {
  const device = await open();
  Notification.requestPermission = async () => "denied";
  await device.turnOn();
  expect(device.read()).toMatchObject({ isOn: false, problem: expect.stringContaining("blocks notifications") });
  Notification.requestPermission = async () => "default";
  await device.turnOn();
  expect(device.read()).toMatchObject({ isOn: false, problem: null });
  expect(asked).toEqual([[FIND, null]]);
});

test("nothing is asked before the page knows that it can work", async () => {
  const ask = vi.spyOn(Notification, "requestPermission");
  await createDevice().turnOn();
  server.key = null;
  const device = await open();
  await device.turnOn();
  expect(device.read()).toEqual({ status: "not-set-up" });
  expect(ask).not.toHaveBeenCalled();
});

test("a subscription for an earlier key is replaced", async () => {
  await subscribeWith(OTHER_KEY);
  const device = await open();
  await device.turnOn();
  expect(device.read()).toMatchObject({ isOn: true });
  expect(asked[1]).toEqual([SAVE, "https://push.example.net/2"]);
});

test("a device that accepts nothing any more goes off, and can be turned on again", async () => {
  const device = await open();
  server.test = "gone";
  await device.turnOn();
  expect(device.read()).toMatchObject({ isOn: false, problem: expect.stringContaining("Turn them on again") });
  expect(subscription).toBeNull();
  server.test = "sent";
  await device.turnOn();
  expect(device.read()).toMatchObject({ isOn: true, problem: null });
});

test("a failure leaves everything as it was, and says so", async () => {
  const device = await open();
  await device.turnOn();
  server.isReachable = false;
  await device.turnOff();
  expect(device.read()).toMatchObject({ isOn: true, isBusy: false, problem: expect.stringContaining("Try again") });
  expect(subscription).not.toBeNull();
  await device.load();
  expect(device.read()).toEqual({ status: "failed" });
});

test("turning them off removes the device from the server and the browser", async () => {
  const device = await open();
  await device.turnOn();
  await device.turnOff();
  expect(device.read()).toMatchObject({ isOn: false, problem: null });
  expect([server.endpoint, subscription]).toEqual([null, null]);
});

test("other devices can be turned off from one that has them off", async () => {
  server.others = 2;
  const device = await open();
  await device.turnOthersOff();
  expect(device.read()).toMatchObject({ isOn: false, others: 0 });
  expect(asked.at(-1)).toEqual([OTHERS, null]);
});

test.each([
  ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)", 5, { status: "home-screen", model: "iPhone" }],
  ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5, { status: "home-screen", model: "iPad" }],
  ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0, { status: "unsupported" }],
])("a browser without push is told what to do: %s with %i touch points", async (userAgent, maxTouchPoints, view) => {
  vi.stubGlobal("navigator", { userAgent, maxTouchPoints });
  vi.stubGlobal("window", {});
  expect((await open()).read()).toEqual(view);
});

test("signing out turns the device off first, also when the server cannot be reached", async () => {
  await (await open()).turnOn();
  server.isReachable = false;
  await signOut();
  expect(asked.at(-1)![0]).toBe(REMOVE);
  expect(subscription).toBeNull();
  expect(location.assign).toHaveBeenCalledWith("/cdn-cgi/access/logout");
});

test("signing out does not wait for a server that never answers", async () => {
  subscribeWith(KEY);
  vi.useFakeTimers();
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  const leaving = signOut();
  await vi.advanceTimersByTimeAsync(2_900);
  expect(location.assign).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  await leaving;
  expect(location.assign).toHaveBeenCalled();
});
