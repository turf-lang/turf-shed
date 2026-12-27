import { useEffect, useRef } from "react";

/** The message that a link or a search led to. `reached` is called once it is in view, or cannot be. */
export type Target = {
  id: number;
  /** The thread to show it in, or null for the channel itself. */
  thread: number | null;
  reached: () => void;
};

/** Enough for some weeks of a busy channel, and few enough requests that nobody waits long. */
const MAX_PAGES = 10;

/** Loads earlier messages until the target is among them. `giveUp` is called when it is too far back or loading fails. */
export function useTarget(
  target: Target | null,
  oldestId: number | null,
  loadEarlier: (before: number) => Promise<void>,
  giveUp: (target: Target) => void,
) {
  const search = useRef({ target, pages: 0 });
  const latest = useRef({ loadEarlier, giveUp });
  latest.current = { loadEarlier, giveUp };
  useEffect(() => {
    if (search.current.target !== target) search.current = { target, pages: 0 };
    if (target === null || oldestId === null || target.id >= oldestId) return;
    if (search.current.pages === MAX_PAGES) return latest.current.giveUp(target);
    search.current.pages += 1;
    latest.current.loadEarlier(oldestId).catch(() => latest.current.giveUp(target));
  }, [target, oldestId]);
}
