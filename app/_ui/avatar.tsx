import type { CSSProperties } from "react";
import { agentHueOf, hueOf } from "../_lib/people.ts";
import { usePeople } from "./people.tsx";

/** A member's first letter in a pale circle, or the sign of their agent on a strong square. */
export function Avatar({ name, agent = null }: { name: string; agent?: string | null }) {
  const { people, isLoaded } = usePeople();
  const hue = agent === null ? hueOf(people, name) : agentHueOf(people, name);
  const kind = agent !== null ? "agent" : isLoaded ? "person" : undefined;
  return (
    <span className="avatar" data-kind={kind} style={{ "--person-hue": hue } as CSSProperties} aria-hidden="true">
      {agent !== null && /^claude/i.test(agent) ? (
        <svg viewBox="0 0 20 20">
          <path d="m4.5 6 4 4-4 4M11 14.5h5" />
        </svg>
      ) : (
        Array.from(agent ?? name)[0]?.toUpperCase()
      )}
    </span>
  );
}
