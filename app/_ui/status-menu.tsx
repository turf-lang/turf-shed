import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { type Status, STATUSES } from "../../src/person.ts";
import { saveStatus } from "../_lib/api.ts";
import { findPerson } from "../_lib/people.ts";
import { Floating } from "./floating.tsx";
import { Icon } from "./icon.tsx";
import { usePeople } from "./people.tsx";
import { STATUS_LABELS, StatusMark } from "./status.tsx";

type Props = { anchor: RefObject<HTMLButtonElement | null>; viewer: string; close: () => void };

/** Lets a member choose their own status. */
export function StatusMenu({ anchor, viewer, close }: Props) {
  const { people, update } = usePeople();
  const menu = useRef<HTMLDivElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const current = findPerson(people, viewer)?.status ?? null;
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const button = anchor.current;
    const element = menu.current!;
    element.querySelector<HTMLElement>("[aria-checked=true]")?.focus({ preventScroll: true });
    function dismissOutside(event: Event) {
      const target = event.target as Node;
      if (!element.contains(target) && !button?.contains(target)) closeRef.current();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      if (element.contains(document.activeElement) || document.activeElement === document.body) {
        button?.focus({ preventScroll: true });
      }
    };
  }, [anchor]);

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

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      return close();
    }
    const items = [...menu.current!.querySelectorAll<HTMLElement>("[role=menuitemradio]")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: (at + 1) % items.length,
      ArrowUp: at <= 0 ? items.length - 1 : at - 1,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[next]!.focus();
  }

  return (
    <Floating anchor={anchor}>
      <div ref={menu} className="menu status-menu" role="menu" aria-label="Your status" onKeyDown={onKeyDown}>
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
      </div>
    </Floating>
  );
}
