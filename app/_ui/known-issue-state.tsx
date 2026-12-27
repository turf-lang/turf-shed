import type { KnownIssueState as State, ThreadKnownIssue } from "../../src/known-issue.ts";
import { Icon, type IconName } from "./icon.tsx";

const LOOKS: Record<State | "workaround" | "no-workaround", { label: string; icon: IconName }> = {
  open: { label: "Open", icon: "state-open" },
  closed: { label: "Closed", icon: "state-done" },
  workaround: { label: "Workaround", icon: "state-workaround" },
  "no-workaround": { label: "No workaround", icon: "state-no-workaround" },
};

export function KnownIssueState({ state, label = LOOKS[state].label }: { state: keyof typeof LOOKS; label?: string }) {
  return (
    <span className="decision-state" data-state={state}>
      <Icon name={LOOKS[state].icon} />
      {label}
    </span>
  );
}

/** For a thread or a channel, where nothing around it says that this is a known issue. */
export function ThreadKnownIssueState({ knownIssue: { id, state, hasWorkaround } }: { knownIssue: ThreadKnownIssue }) {
  const detail = state === "closed" ? "closed" : hasWorkaround ? "workaround" : "no workaround";
  return <KnownIssueState state={state} label={`Known issue ${id}, ${detail}`} />;
}
