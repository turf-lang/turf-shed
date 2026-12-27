import type { DecisionState as State } from "../../src/decision.ts";

const LOOKS: Record<State, { label: string; icon: string }> = {
  proposed: {
    label: "Proposed",
    icon: "M10 3a7 7 0 0 1 7 7M17 10a7 7 0 0 1-3 5.7M10 17a7 7 0 0 1-6.5-4.3M3.3 8A7 7 0 0 1 6 4.3",
  },
  decided: { label: "Decided", icon: "m4 10.5 4 4 8-9" },
  replaced: { label: "Replaced", icon: "M4 10h11M11 6l4 4-4 4" },
  dropped: { label: "Dropped", icon: "M5 5l10 10M15 5 5 15" },
};

export function DecisionState({ state }: { state: State }) {
  const { label, icon } = LOOKS[state];
  return (
    <span className="decision-state" data-state={state}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d={icon} />
      </svg>
      {label}
    </span>
  );
}
