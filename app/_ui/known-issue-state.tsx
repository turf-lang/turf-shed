import type { KnownIssueState as State, ThreadKnownIssue } from "../../src/known-issue.ts";

const LOOKS: Record<State | "workaround" | "no-workaround", { label: string; icon: string }> = {
  open: { label: "Open", icon: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M10 6.5v4.3M10 13.4v.1" },
  closed: { label: "Closed", icon: "m4 10.5 4 4 8-9" },
  workaround: {
    label: "Workaround",
    icon: "M12.8 3.6a4 4 0 0 0-4.6 5.5L3.5 13.8a1.9 1.9 0 0 0 2.7 2.7l4.7-4.7a4 4 0 0 0 5.5-4.6L14 9.6 11 9l-.6-3z",
  },
  "no-workaround": { label: "No workaround", icon: "M5 10h10" },
};

export function KnownIssueState({ state, label = LOOKS[state].label }: { state: keyof typeof LOOKS; label?: string }) {
  return (
    <span className="decision-state" data-state={state}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d={LOOKS[state].icon} />
      </svg>
      {label}
    </span>
  );
}

/** For a thread or a channel, where nothing around it says that this is a known issue. */
export function ThreadKnownIssueState({ knownIssue: { state, hasWorkaround } }: { knownIssue: ThreadKnownIssue }) {
  const detail = state === "closed" ? "closed" : hasWorkaround ? "workaround" : "no workaround";
  return <KnownIssueState state={state} label={`Known issue, ${detail}`} />;
}
