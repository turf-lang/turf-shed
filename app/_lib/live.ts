import type { Topic } from "../../src/signal.ts";
import { createLive } from "./live-connection.ts";

/** The connection that everything on the page shares. */
export const live = createLive(() => new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/live`));

/** Hears when something of this kind changed, or may have changed before the page connected. Returns how to stop. */
export function listenFor(topic: Topic, onNews: () => void): () => void {
  return live.listen((change) => {
    if (change === topic || (change === "connection" && live.isConnected())) onNews();
  });
}
