/** What a browser returns when someone subscribes, and what a push service needs to reach it. */
export type Device = { endpoint: string; p256dh: string; auth: string };

export type DeviceState = {
  /** Whether the member turned notifications on in the browser that asks. */
  isOn: boolean;
  /** How many of the member's other browsers have them on. */
  others: number;
};

/** "gone" is a device that will never accept a notification again. */
export type PushResult = "sent" | "gone" | "failed";
