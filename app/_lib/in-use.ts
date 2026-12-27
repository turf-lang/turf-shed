import type { createLive } from "./live-connection.ts";

/** Often enough that the server, which forgets it after `IN_USE_MS`, never does so while someone is busy here. */
export const RENEW_MS = 60_000;

type Connection = Pick<ReturnType<typeof createLive>, "isConnected" | "send">;

/** Tells the server while someone is using this page, so that their devices stay quiet about what they can read here. */
export function createInUse({ isConnected, send }: Connection, isVisible: () => boolean) {
  let touchedAt = Date.now();
  let saidAt: number | null = null;

  function report() {
    const now = Date.now();
    const isInUse = isVisible() && now - touchedAt < RENEW_MS;
    if (!isInUse || !isConnected() || (saidAt !== null && now - saidAt < RENEW_MS)) return;
    send({ isInUse: true });
    saidAt = now;
  }

  function touch() {
    touchedAt = Date.now();
    report();
  }

  return {
    touch,
    /** The server knows nothing about a connection that has just opened. */
    reconnect() {
      saidAt = null;
      report();
    },
    changeVisibility() {
      if (isVisible()) return touch();
      if (saidAt !== null) send({ isInUse: false });
      saidAt = null;
    },
  };
}
