import { useCallback, useEffect, useState } from "react";
import type { Handoff } from "../../src/handoff.ts";
import { getJson } from "./api.ts";

/** How many drafts wait for the viewer's approval. `reload` asks again, after one was published or discarded. */
export function useDraftCount() {
  const [count, setCount] = useState(0);
  const reload = useCallback(() => {
    getJson<{ handoffs: Handoff[] }>("/handoffs?state=draft").then(
      ({ handoffs }) => setCount(handoffs.length),
      () => {},
    );
  }, []);
  useEffect(() => {
    const reloadIfVisible = () => document.visibilityState === "visible" && reload();
    reloadIfVisible();
    document.addEventListener("visibilitychange", reloadIfVisible);
    return () => document.removeEventListener("visibilitychange", reloadIfVisible);
  }, [reload]);
  return { count, reload };
}
