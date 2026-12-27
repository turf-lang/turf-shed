import { useEffect } from "react";
import { listenForActivity } from "./activity.ts";
import { createInUse } from "./in-use.ts";
import { live } from "./live.ts";

/** Keeps telling the server whether someone is using this page. */
export function useInUse() {
  useEffect(() => {
    const use = createInUse(live, () => document.visibilityState === "visible");
    const stopActivity = listenForActivity(use.touch);
    const stopLive = live.listen((change) => change === "connection" && use.reconnect());
    use.reconnect();
    document.addEventListener("visibilitychange", use.changeVisibility);
    return () => {
      stopActivity();
      stopLive();
      document.removeEventListener("visibilitychange", use.changeVisibility);
    };
  }, []);
}
