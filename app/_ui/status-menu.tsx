import { type RefObject, useState } from "react";
import { type Status, STATUSES } from "../../src/person.ts";
import { saveStatus } from "../_lib/api.ts";
import { findPerson } from "../_lib/people.ts";
import { FloatingMenu } from "./floating-menu.tsx";
import { Icon } from "./icon.tsx";
import { usePeople } from "./people.tsx";
import { STATUS_LABELS, StatusMark } from "./status.tsx";

type Props = { anchor: RefObject<HTMLButtonElement | null>; viewer: string; close: () => void };

/** Lets a member choose their own status. */
export function StatusMenu({ anchor, viewer, close }: Props) {
  const { people, update } = usePeople();
  const [isSaving, setIsSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const current = findPerson(people, viewer)?.status ?? null;

  async function choose(status: Status | null) {
    if (isSaving) return;
    setIsSaving(true);
    setHasFailed(false);
    try {
      update(viewer, await saveStatus(status));
      close();
    } catch {
      setHasFailed(true);
      setIsSaving(false);
    }
  }

  return (
    <FloatingMenu anchor={anchor} label="Your status" className="status-menu" close={close}>
      {[...STATUSES, null].map((status) => (
        <button
          key={status}
          className="menu-item"
          role="menuitemradio"
          aria-checked={status === current}
          aria-disabled={isSaving || undefined}
          tabIndex={-1}
          data-starts-group={status === null || undefined}
          onClick={() => void choose(status)}
          onPointerMove={(event) => event.currentTarget.focus({ preventScroll: true })}
        >
          <StatusMark status={status} />
          {status === null ? "No status" : STATUS_LABELS[status]}
          {status === current && <Icon name="check" />}
        </button>
      ))}
      <p className={hasFailed ? "problem" : "visually-hidden"} role="status">
        {hasFailed && "That didn’t save. Try again."}
      </p>
    </FloatingMenu>
  );
}
