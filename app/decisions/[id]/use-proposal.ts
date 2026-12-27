import { useCallback, useEffect, useRef, useState } from "react";
import type { Decision } from "../../../src/decision.ts";
import { ApiError, settleProposal } from "../../_lib/api.ts";
import { type LoadedDecision, loadDecision } from "../../_lib/load-decisions.ts";
import { useNews } from "../../_lib/use-news.ts";
import { useViewer } from "../../_ui/viewer.tsx";

const PAUSE_AFTER_CHANGE_MS = 1500;

export type Problem = "changed" | "already-replaced" | "failed" | "unknown" | "signed-out";

/** Keeps a decision current while it is read, and settles a proposal. A page that is being edited is left alone. */
export function useProposal(loaded: LoadedDecision, isEditing: boolean) {
  const { id } = loaded.decision;
  const { refresh } = useViewer();
  const [shown, setShown] = useState(loaded);
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [settledHere, setSettledHere] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const isOpen = shown.decision.state === "proposed";

  // A second click meant for the old wording must not decide the new one.
  useEffect(() => {
    if (!isPaused) return;
    const timer = setTimeout(() => setIsPaused(false), PAUSE_AFTER_CHANGE_MS);
    return () => clearTimeout(timer);
  }, [isPaused]);

  /** Returns whether anything had changed. */
  const reload = useCallback(
    async (signal?: AbortSignal): Promise<boolean> => {
      const latest = await loadDecision(id, signal);
      if (signal?.aborted || isSameVersion(latest.decision, shown.decision)) return false;
      setShown(latest);
      if (isOpen) {
        setIsPaused(true);
        setProblem("changed");
      } else {
        // Only being replaced is left to happen, and the page says that itself.
        setSettledHere(false);
      }
      return true;
    },
    [id, shown, isOpen],
  );
  useNews("decisions", async (signal) => void (await reload(signal)), isBusy || isEditing);

  const busy = useRef(false);
  async function settle(state: "decided" | "dropped") {
    if (busy.current) return;
    busy.current = true;
    setIsBusy(true);
    setProblem(null);
    try {
      const decision = await settleProposal(id, state, shown.decision.revision);
      setShown((before) => ({ ...before, decision }));
      setSettledHere(true);
      refresh();
    } catch (error) {
      await explain(error);
    }
    busy.current = false;
    setIsBusy(false);
  }

  async function explain(error: unknown) {
    const status = error instanceof ApiError ? error.status : null;
    if (status === 401) return setProblem("signed-out");
    try {
      if (await reload()) return;
      setProblem(status === 409 ? "already-replaced" : "failed");
    } catch {
      setProblem(status !== null && status < 500 ? "failed" : "unknown");
    }
  }

  return {
    ...shown,
    isBusy,
    isPaused,
    problem,
    settledHere,
    settle,
    reload,
    showSaved(decision: Decision) {
      setProblem(null);
      setShown((before) => ({ ...before, decision }));
      refresh();
    },
  };
}

function isSameVersion(a: Decision, b: Decision): boolean {
  return a.revision === b.revision && a.state === b.state;
}
