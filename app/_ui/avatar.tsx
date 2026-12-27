import type { CSSProperties } from "react";
import { picturePath } from "../_lib/api.ts";
import { agentHueOf, findPerson, hueOf, shownName } from "../_lib/people.ts";
import { usePeople } from "./people.tsx";
import { StatusMark } from "./status.tsx";

type Props = { name: string; agent?: string | null; showsStatus?: boolean };

/** A member's picture, or their first letter in a pale circle, or the sign of their agent on a strong square. */
export function Avatar({ name, agent = null, showsStatus = false }: Props) {
  const { people, isLoaded } = usePeople();
  const hue = agent === null ? hueOf(people, name) : agentHueOf(people, name, agent);
  const person = agent === null ? findPerson(people, name) : undefined;
  const status = showsStatus ? person?.status : null;
  const kind = agent !== null ? "agent" : isLoaded ? "person" : undefined;
  return (
    <span className="avatar" data-kind={kind} style={{ "--person-hue": hue } as CSSProperties} aria-hidden="true">
      {agent !== null && /^claude/i.test(agent) ? (
        <svg viewBox="0 0 20 20">
          <path d="m4.5 6 4 4-4 4M11 14.5h5" />
        </svg>
      ) : (
        Array.from(agent ?? shownName(people, name))[0]?.toUpperCase()
      )}
      {person?.picture && <img src={picturePath(person.picture)} alt="" />}
      {status && <StatusMark status={status} />}
    </span>
  );
}
