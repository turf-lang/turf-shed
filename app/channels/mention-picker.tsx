import { type KeyboardEvent, type RefObject, useEffect, useId, useState } from "react";
import { flushSync } from "react-dom";
import { getJson } from "../_lib/api.ts";
import { mentionBefore, suggestNames } from "../_lib/mentions.ts";
import { Avatar } from "../_ui/avatar.tsx";

const MOST_SHOWN = 6;

let members: Promise<string[]> | null = null;

function loadMembers(): Promise<string[]> {
  members ??= getJson<{ members: string[] }>("/members").then((result) => result.members);
  members.catch(() => {
    members = null;
  });
  return members;
}

/** Suggests teammates while an @ is being typed. Spread `field` on the text field, and offer it each key first. */
export function useMentionPicker(
  textarea: RefObject<HTMLTextAreaElement | null>,
  text: string,
  change: (text: string) => void,
) {
  const [names, setNames] = useState<string[]>([]);
  const [caret, setCaret] = useState<number | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [at, setAt] = useState(0);
  const listId = useId();

  const mention = caret === null ? null : mentionBefore(text, caret);
  const isWanted = mention !== null && mention.start !== dismissedAt;
  const found = isWanted ? suggestNames(names, mention.typed).slice(0, MOST_SHOWN) : [];
  const chosen = Math.min(at, found.length - 1);

  useEffect(() => {
    if (isWanted) loadMembers().then(setNames, () => {});
  }, [isWanted]);

  function track(field: HTMLTextAreaElement) {
    setCaret(field.selectionStart === field.selectionEnd ? field.selectionStart : null);
    if (!mentionBefore(field.value, field.selectionStart)) setDismissedAt(null);
  }

  function choose(name: string) {
    const end = mention!.start + name.length + 2;
    const rest = text.slice(caret!).replace(/^ /, "");
    flushSync(() => {
      change(`${text.slice(0, mention!.start)}@${name} ${rest}`);
      setCaret(end);
      setAt(0);
    });
    textarea.current!.setSelectionRange(end, end);
  }

  function takeKey(event: KeyboardEvent): boolean {
    if (found.length === 0 || event.nativeEvent.isComposing || event.shiftKey || event.ctrlKey || event.metaKey) return false;
    if (event.key === "Enter" || event.key === "Tab") choose(found[chosen]!);
    else if (event.key === "ArrowDown") setAt((chosen + 1) % found.length);
    else if (event.key === "ArrowUp") setAt((chosen - 1 + found.length) % found.length);
    else if (event.key === "Escape") setDismissedAt(mention!.start);
    else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  const isOpen = found.length > 0;
  const field = {
    onSelect: (event: { currentTarget: HTMLTextAreaElement }) => track(event.currentTarget),
    onBlur: () => setCaret(null),
    "aria-autocomplete": "list" as const,
    "aria-controls": isOpen ? listId : undefined,
    "aria-activedescendant": isOpen ? `${listId}-${chosen}` : undefined,
  };
  const list = isOpen && (
    <ul id={listId} className="mention-list" role="listbox" aria-label="Teammates">
      {found.map((name, index) => (
        <li
          key={name}
          id={`${listId}-${index}`}
          role="option"
          aria-selected={index === chosen}
          onPointerMove={() => setAt(index)}
          // The text field has to keep the focus.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose(name)}
        >
          <Avatar name={name} />
          <span className="clipped">{name}</span>
        </li>
      ))}
    </ul>
  );
  return { field, list, takeKey, track };
}
