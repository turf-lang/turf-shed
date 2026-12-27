import type { DecisionState as State } from "../../src/decision.ts";
import { Icon, type IconName } from "./icon.tsx";

const LOOKS: Record<State, { label: string; icon: IconName }> = {
  proposed: { label: "Proposed", icon: "state-proposed" },
  decided: { label: "Decided", icon: "state-done" },
  replaced: { label: "Replaced", icon: "state-replaced" },
  dropped: { label: "Dropped", icon: "state-dropped" },
};

export function DecisionState({ state }: { state: State }) {
  const { label, icon } = LOOKS[state];
  return (
    <span className="decision-state" data-state={state}>
      <Icon name={icon} />
      {label}
    </span>
  );
}
