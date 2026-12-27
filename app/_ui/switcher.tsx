import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Channel } from "../../src/message.ts";
import { loadHandoffs } from "../_lib/load-handoff.ts";
import { findPlaces, listPlaces, type Place } from "../_lib/places.ts";
import { useApi } from "../_lib/use-api.ts";

/** Finds a channel or a handoff by name. It opens as soon as it is rendered. */
export function Switcher({ channels, close }: { channels: Channel[]; close: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const listId = useId();

  const handoffs = useApi(loadHandoffs);
  const places = useMemo(() => {
    const { drafts, current } = handoffs.status === "ready" ? handoffs.data : { drafts: [], current: [] };
    return listPlaces(channels, [...drafts, ...current]);
  }, [channels, handoffs]);
  const found = findPlaces(places, typed);
  const chosen = Math.min(at, found.length - 1);

  useLayoutEffect(() => dialog.current!.showModal(), []);
  useEffect(() => {
    document.getElementById(`${listId}-${chosen}`)?.scrollIntoView({ block: "nearest" });
  }, [listId, chosen]);

  function go({ href }: Place) {
    dialog.current!.close();
    router.push(href);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || found.length === 0) return;
    if (event.key === "Enter") go(found[chosen]!);
    else if (event.key === "ArrowDown") setAt((chosen + 1) % found.length);
    else if (event.key === "ArrowUp") setAt((chosen - 1 + found.length) % found.length);
    else return;
    event.preventDefault();
  }

  return (
    <dialog
      ref={dialog}
      className="switcher"
      aria-label="Go to a channel or handoff"
      onClose={close}
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
    >
      <div className="switcher-body">
        <input
          autoFocus
          role="combobox"
          aria-expanded={found.length > 0}
          aria-controls={listId}
          aria-activedescendant={found.length > 0 ? `${listId}-${chosen}` : undefined}
          aria-label="Channel or handoff"
          placeholder="Go to a channel or handoff"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
        />
        <ul id={listId} role="listbox" aria-label="Places">
          {found.map((place, index) => (
            <li
              key={place.href}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === chosen}
              onPointerMove={() => setAt(index)}
              onClick={() => go(place)}
            >
              {place.kind === "channel" ? (
                <span className="hash" aria-hidden="true">
                  #
                </span>
              ) : (
                <svg className="sidebar-icon" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M5 3h7l3 3v11H5zM8 9h4M8 12.5h4" />
                </svg>
              )}
              <span className="clipped">{place.label}</span>
              <span className="quiet clipped">{place.detail}</span>
            </li>
          ))}
        </ul>
        <p className="switcher-note quiet" role="status">
          {handoffs.status === "loading" && "Loading handoffs"}
          {handoffs.status === "failed" && "The handoffs didn’t load, so only channels are listed."}
          {handoffs.status === "ready" && found.length === 0 && "Nothing matches. Try fewer letters."}
        </p>
      </div>
    </dialog>
  );
}
