import { type Notice, PING, PONG, type Signal, type Topic, type Typing } from "../../src/signal.ts";

const PING_MS = 60_000;
const FIRST_RETRY_MS = 1_000;
const LONGEST_RETRY_MS = 5 * 60 * 1000;

/** Hears what changed, or "connection" when it opened or was lost. News may have been missed before it opened. */
type Listener = (change: Topic | "connection") => void;
type TypingListener = (typing: Typing & { name: string }) => void;

/** How long to wait before connecting again. `random` is from 0 to 1, so that pages do not all come back at once. */
export function retryDelay(failures: number, random: number): number {
  return Math.min(FIRST_RETRY_MS * 2 ** failures, LONGEST_RETRY_MS) * (0.5 + random / 2);
}

/** Keeps one connection open between `start` and `stop`, and opens it again when it is lost. */
export function createLive(openSocket: () => WebSocket) {
  const listeners = new Set<Listener>();
  const typingListeners = new Set<TypingListener>();
  let socket: WebSocket | null = null;
  let isConnected = false;
  let isAnswered = true;
  let failures = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  function tell(change: Topic | "connection") {
    for (const listener of listeners) listener(change);
  }

  function receive(signal: Signal) {
    if ("changed" in signal) return tell(signal.changed);
    for (const listener of typingListeners) listener(signal.typing);
  }

  function connect() {
    const opening = openSocket();
    socket = opening;
    opening.onopen = () => {
      isConnected = true;
      isAnswered = true;
      ping();
      heartbeat = setInterval(ping, PING_MS);
      tell("connection");
    };
    opening.onmessage = ({ data }) => {
      isAnswered = true;
      // Opening is not enough to count as working, or one that closes at once would be tried every second.
      failures = 0;
      if (data !== PONG) receive(JSON.parse(data));
    };
    opening.onclose = lose;
  }

  /** A connection can be dead without closing, for example after the computer slept. */
  function ping() {
    if (!isAnswered) return lose();
    isAnswered = false;
    socket!.send(PING);
  }

  function lose() {
    const wasConnected = isConnected;
    drop();
    retry = setTimeout(connect, retryDelay(failures++, Math.random()));
    if (wasConnected) tell("connection");
  }

  function drop() {
    clearTimeout(retry);
    clearInterval(heartbeat);
    isConnected = false;
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
    socket = null;
  }

  return {
    isConnected: () => isConnected,
    start: connect,
    stop: drop,
    /** Tells this page alone, after a change of its own that no signal may bring back. */
    tell,
    /** Does nothing without a connection: a notice is worth nothing later. */
    send(notice: Notice) {
      if (isConnected) socket!.send(JSON.stringify(notice));
    },
    listenToTyping(listener: TypingListener) {
      typingListeners.add(listener);
      return () => void typingListeners.delete(listener);
    },
    /** Returns how to stop listening. */
    listen(listener: Listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
