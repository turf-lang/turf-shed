import { useCallback, useEffect, useRef, useState } from "react";
import type { Topic } from "../../src/signal.ts";
import { createFollower } from "./follow.ts";
import { listenFor, live } from "./live.ts";
import { type ApiState, useApi } from "./use-api.ts";

const isVisible = () => document.visibilityState === "visible";

/** Calls `load` when something of this kind changed. A hidden or paused page waits, and then loads once. */
export function useNews(topic: Topic | "any", load: (signal: AbortSignal) => Promise<void>, isPaused = false) {
  const latest = useRef({ load, isPaused });
  latest.current = { load, isPaused };
  const [follower] = useState(() =>
    createFollower(
      (signal) => latest.current.load(signal),
      () => isVisible() && !latest.current.isPaused,
    ),
  );

  useEffect(() => {
    if (isPaused) follower.interrupt();
    else void follower.catchUp();
  }, [isPaused, follower]);

  useEffect(() => {
    const stopListening = listenFor(topic, () => void follower.hear());
    function onVisibilityChange() {
      if (!isVisible()) return;
      // Without a connection, nobody said whether something changed.
      void (live.isConnected() ? follower.catchUp() : follower.hear());
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stopListening();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      follower.interrupt();
    };
  }, [topic, follower]);
}

/** Like `useApi`, and keeps what it shows current. The old data stays until the new has loaded. */
export function useLiveApi<T>(topic: Topic | "any", load: (signal: AbortSignal) => Promise<T>): ApiState<T> {
  const first = useApi(load);
  const [newer, setNewer] = useState<{ load: typeof load; data: T } | null>(null);
  useNews(
    topic,
    useCallback(
      async (signal) => {
        const data = await load(signal);
        if (!signal.aborted) setNewer({ load, data });
      },
      [load],
    ),
  );
  return newer?.load === load ? { status: "ready", data: newer.data } : first;
}
