import type { CSSProperties } from "react";
import { hueOf } from "../_lib/people.ts";
import { usePeople } from "./people.tsx";

/** A member's first letter on their own colour, or an agent's sign on a dark square. */
export function Avatar({ name, isAgent = false }: { name: string; isAgent?: boolean }) {
  const { people, isLoaded } = usePeople();
  const style = isAgent || !isLoaded ? undefined : ({ "--person-hue": hueOf(people, name) } as CSSProperties);
  return (
    <span className="avatar" data-kind={isAgent ? "agent" : isLoaded ? "person" : undefined} style={style} aria-hidden="true">
      {isAgent && /^claude/i.test(name) ? (
        <svg viewBox="0 0 20 20">
          <path d="m4.5 6 4 4-4 4M11 14.5h5" />
        </svg>
      ) : (
        Array.from(name)[0]?.toUpperCase()
      )}
    </span>
  );
}
