import { createLive } from "./live-connection.ts";

/** The connection that everything on the page shares. */
export const live = createLive(() => new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/live`));
