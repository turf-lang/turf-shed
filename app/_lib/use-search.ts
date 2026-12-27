import { useEffect, useMemo, useState } from "react";
import { getJson } from "./api.ts";
import { type Answer, type Found, isAnswered, isSearchable, narrow, wordsIn } from "./search.ts";
import { type FailureReason, failureReason } from "./use-api.ts";

/** Longer than most pauses between two letters. Each search is a request and reads every message it covers. */
const PAUSE_MS = 300;

/** Searches once the typing pauses. Pass an empty text to search for nothing. */
export function useSearch(path: string, typed: string) {
  const query = wordsIn(typed).join(" ");
  const words = useMemo(() => wordsIn(query), [query]);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [failure, setFailure] = useState<{ query: string; reason: FailureReason } | null>(null);
  const isNeeded = isSearchable(words) && !isAnswered(answer, path, words);

  useEffect(() => {
    if (!isNeeded) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => {
      getJson<Partial<Found>>(`${path}?${new URLSearchParams({ q: query })}`, signal).then(
        (found) => {
          if (!signal.aborted) setAnswer({ path, words, found });
        },
        (error) => {
          if (!signal.aborted) setFailure({ query, reason: failureReason(error) });
        },
      );
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, query, words, isNeeded]);

  const found = useMemo(
    () => narrow(isSearchable(words) && answer?.path === path ? answer.found : {}, words),
    [answer, path, words],
  );
  const reason = isNeeded && failure?.query === query ? failure.reason : null;
  return { words, found, failure: reason, isSearching: isNeeded && reason === null };
}

export function explainFailure(reason: FailureReason): string {
  return reason === "signed-out"
    ? "You’re signed out. Reload the page to sign in again."
    : "The search didn’t work. Change a letter to try again.";
}
