import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, discard, publish } from "../../_lib/api.ts";
import { branchHistory } from "../../_lib/history.ts";
import { type LoadedHandoff, loadHandoff } from "../../_lib/load-handoff.ts";
import { listenFor } from "../../_lib/live.ts";
import { useViewer } from "../../_ui/viewer.tsx";

const PAUSE_AFTER_CHANGE_MS = 1500;

export type Problem = "refused" | "failed" | "unknown" | "signed-out";
export type Phase = "reading" | "publishing" | "discarding" | "published" | "gone";

export function useDraftReview(loaded: LoadedHandoff) {
  const { id } = loaded.handoff;
  const router = useRouter();
  const { refresh } = useViewer();
  const [shown, setShown] = useState(loaded);
  const [seen, setSeen] = useState(loaded);
  const [waiting, setWaiting] = useState<LoadedHandoff | null>(null);
  const [phase, setPhase] = useState<Phase>("reading");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const isBusy = useRef(false);
  const recheck = useRef<AbortController | null>(null);

  // A second click meant for the old text must not publish the new one.
  useEffect(() => {
    if (!isPaused) return;
    const timer = setTimeout(() => setIsPaused(false), PAUSE_AFTER_CHANGE_MS);
    return () => clearTimeout(timer);
  }, [isPaused]);

  const show = useCallback((latest: LoadedHandoff, previous: LoadedHandoff) => {
    setWaiting(null);
    if (isSameVersion(latest, previous)) return;
    setIsPaused(true);
    setSeen(previous);
    setShown(latest);
  }, []);

  useEffect(() => {
    if (shown.handoff.state !== "draft") return;
    async function checkForChanges() {
      if (document.visibilityState !== "visible" || isBusy.current) return;
      recheck.current?.abort();
      const { signal } = (recheck.current = new AbortController());
      try {
        const latest = await loadHandoff(id, signal);
        if (!signal.aborted) setWaiting(isSameVersion(latest, shown) ? null : latest);
      } catch (error) {
        if (!signal.aborted && error instanceof ApiError && error.status === 404) setPhase("gone");
      }
    }
    // Only a newer handoff on the branch is announced. A change to the draft is private, so this looks for it on return.
    const stopListening = listenFor("handoffs", checkForChanges);
    window.addEventListener("focus", checkForChanges);
    document.addEventListener("visibilitychange", checkForChanges);
    return () => {
      stopListening();
      window.removeEventListener("focus", checkForChanges);
      document.removeEventListener("visibilitychange", checkForChanges);
      recheck.current?.abort();
    };
  }, [id, shown]);

  async function attempt(busyPhase: Phase, change: () => Promise<void>, onDone: () => void) {
    if (isBusy.current) return;
    isBusy.current = true;
    recheck.current?.abort();
    setPhase(busyPhase);
    setProblem(null);
    try {
      await change();
      refresh();
      onDone();
    } catch (error) {
      await explain(error);
      isBusy.current = false;
    }
  }

  async function explain(error: unknown) {
    const status = error instanceof ApiError ? error.status : null;
    let nextPhase: Phase = "reading";
    if (status === 401) {
      setProblem("signed-out");
    } else {
      try {
        show(await loadHandoff(id), shown);
        setProblem(status === 409 ? "refused" : "failed");
      } catch (reloadError) {
        if (reloadError instanceof ApiError && reloadError.status === 404) nextPhase = "gone";
        else setProblem(status !== null && status < 500 ? "failed" : "unknown");
      }
    }
    setPhase(nextPhase);
  }

  return {
    shown,
    seen,
    phase,
    problem,
    isPaused,
    hasNewerVersion: waiting !== null,
    showNewerVersion() {
      if (!waiting) return;
      setProblem(null);
      show(waiting, shown);
    },
    publishDraft() {
      const { handoff, sameBranch } = shown;
      const replaces = branchHistory(handoff, sameBranch).current?.id ?? null;
      return attempt(
        "publishing",
        () => publish(id, { replaces, revision: handoff.revision }),
        () => setPhase("published"),
      );
    },
    discardDraft() {
      return attempt(
        "discarding",
        () => discard(id),
        () => router.replace("/handoffs"),
      );
    },
  };
}

function isSameVersion(a: LoadedHandoff, b: LoadedHandoff): boolean {
  const currentId = ({ handoff, sameBranch }: LoadedHandoff) => branchHistory(handoff, sameBranch).current?.id;
  return a.handoff.revision === b.handoff.revision && a.handoff.state === b.handoff.state && currentId(a) === currentId(b);
}
