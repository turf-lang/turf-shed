import { encode64 } from "../../src/base64.ts";
import type { DeviceState } from "../../src/device.ts";
import { findDevice, removeDevice, removeOtherDevices, saveDevice, testDevice } from "./api.ts";

/** Signing out does not wait longer than this for the server, or a bad connection would keep someone signed in. */
const SIGN_OUT_MS = 3_000;
const SIGN_OUT_PATH = "/cdn-cgi/access/logout";

const BLOCKED = "Your browser blocks notifications from Shed. Allow them in its settings for this site, then try again.";
const GONE = "This device stopped accepting notifications. Turn them on again.";
const NOT_ON = "That didn’t work. Try again, or use another browser.";
const NOT_SAVED = "That didn’t work. Try again.";

type Ready = DeviceState & {
  status: "ready";
  isBusy: boolean;
  /** How the last test went since the settings were opened. */
  test: "sent" | "failed" | null;
  problem: string | null;
};

export type DeviceView =
  | Ready
  | { status: "loading" | "failed" | "not-set-up" | "unsupported" }
  /** Apple allows notifications only to a site that was added to the home screen. */
  | { status: "home-screen"; model: "iPhone" | "iPad" };

export const LOADING: DeviceView = { status: "loading" };

/** Notifications in this browser: whether they are on, and turning them on and off. */
export function createDevice() {
  const listeners = new Set<() => void>();
  let view: DeviceView = LOADING;
  let key = "";
  let turn = 0;

  function show(next: DeviceView) {
    view = next;
    for (const listener of listeners) listener();
  }

  async function load() {
    if (view.status === "ready" && view.isBusy) return;
    const started = ++turn;
    const next = await look().catch((): DeviceView => ({ status: "failed" }));
    if (started === turn) show(next);
  }

  async function look(): Promise<DeviceView> {
    const subscription = await findSubscription();
    const { key: found, isOn, others } = await findDevice(subscription?.endpoint ?? null);
    if (found === null) return { status: "not-set-up" };
    key = found;
    if (!("PushManager" in window && "serviceWorker" in navigator && "Notification" in window)) {
      const model = appleModel();
      return model ? { status: "home-screen", model } : { status: "unsupported" };
    }
    const isAllowed = Notification.permission === "granted";
    return { status: "ready", isOn: isOn && isAllowed, others, isBusy: false, test: null, problem: null };
  }

  /** Shows `expected` while `work` runs, and what it returns when it is done. Does one thing at a time. */
  async function run(expected: Partial<Ready>, work: () => Promise<Partial<Ready>>, problem: string) {
    if (view.status !== "ready" || view.isBusy) return;
    turn++;
    const before = view;
    show({ ...before, problem: null, ...expected, isBusy: true });
    const result = await work().catch((): Partial<Ready> => ({ ...before, problem }));
    show({ ...(view as Ready), ...result, isBusy: false });
  }

  async function turnOn() {
    if (view.status !== "ready" || view.isBusy) return;
    // Safari asks only straight after a tap, so nothing may be waited for before this.
    const answer = Notification.requestPermission();
    const work = async (): Promise<Partial<Ready>> => {
      const permission = await answer;
      if (permission !== "granted") return { isOn: false, problem: permission === "denied" ? BLOCKED : null };
      return saveDevice(await subscribe(key));
    };
    await run({ isOn: true, test: null }, work, NOT_ON);
    if ((view as Ready).isOn) await sendTest();
  }

  function sendTest() {
    return run({ test: "sent" }, async () => {
      const subscription = await findSubscription();
      const test = subscription ? await testDevice(subscription.endpoint) : "gone";
      if (test !== "gone") return { test };
      await subscription?.unsubscribe();
      return { isOn: false, test: null, problem: GONE };
    }, NOT_SAVED);
  }

  function turnOff() {
    return run({ isOn: false, test: null }, async () => {
      const subscription = await findSubscription();
      if (subscription) {
        await removeDevice(subscription.endpoint);
        await subscription.unsubscribe();
      }
      return {};
    }, NOT_SAVED);
  }

  function turnOthersOff() {
    return run({}, async () => {
      await removeOtherDevices((await findSubscription())?.endpoint ?? null);
      return { others: 0 };
    }, NOT_SAVED);
  }

  return {
    read: () => view,
    listen(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    load,
    turnOn,
    turnOff,
    turnOthersOff,
    sendTest,
  };
}

async function findSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

async function subscribe(key: string) {
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  let subscription = await pushManager.getSubscription();
  // A browser refuses a second key, which it meets after Shed got a new one.
  if (subscription && !isFor(key, subscription)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = subscription.toJSON();
  return { endpoint: endpoint!, p256dh: keys!.p256dh!, auth: keys!.auth! };
}

function isFor(key: string, { options }: PushSubscription): boolean {
  return options.applicationServerKey !== null && encode64(new Uint8Array(options.applicationServerKey)) === key;
}

/** An iPad says that it is a Mac, but no Mac has a touch screen. */
function appleModel(): "iPhone" | "iPad" | null {
  if (/iPhone|iPod/.test(navigator.userAgent)) return "iPhone";
  return /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "iPad" : null;
}

/** Turns this device off first, because whoever uses it next must not see the notifications of someone who left. */
export async function signOut() {
  const forget = async () => {
    const subscription = await findSubscription();
    // Either one is enough, because the server forgets a device that accepts nothing.
    if (subscription) await Promise.allSettled([subscription.unsubscribe(), removeDevice(subscription.endpoint)]);
  };
  await Promise.race([forget().catch(() => {}), new Promise((resolve) => setTimeout(resolve, SIGN_OUT_MS))]);
  location.assign(SIGN_OUT_PATH);
}
