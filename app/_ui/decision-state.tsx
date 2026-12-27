import type { DecisionState as State, ThreadDecision } from "../../src/decision.ts";
import { Icon, type IconName } from "./icon.tsx";

const LOOKS: Record<State, { label: string; icon: IconName }> = {
  proposed: { label: "Proposed", icon: "state-proposed" },
  decided: { label: "Decided", icon: "state-done" },
  replaced: { label: "Replaced", icon: "state-replaced" },
  dropped: { label: "Dropped", icon: "state-dropped" },
};

export function DecisionState({ state, label = LOOKS[state].label }: { state: State; label?: string }) {
  return (
    <span className="decision-state" data-state={state}>
      <Icon name={LOOKS[state].icon} />
      {label}
    </span>
  );
}

/** For a thread or a channel, where nothing around it says that this is a decision. */
export function ThreadDecisionState({ decision: { id, state } }: { decision: ThreadDecision }) {
  return <DecisionState state={state} label={`Decision ${id}, ${state}`} />;
}
