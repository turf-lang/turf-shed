import { type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { excerpt } from "../_lib/excerpt.ts";
import { Loading } from "./loading.tsx";

export type Option = {
  key: string;
  icon: "channel" | "handoff" | "decision";
  content: ReactNode;
  choose: () => void;
};

type Props = {
  label: string;
  placeholder: string;
  typed: string;
  setTyped: (typed: string) => void;
  options: Option[];
  note: string;
  isWaiting: boolean;
  close: () => void;
};

/** A text field over a list of results. It opens as soon as it is rendered, and choosing a result closes it. */
export function Finder({ label, placeholder, typed, setTyped, options, note, isWaiting, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(0);
  const listId = useId();
  const chosen = Math.min(at, options.length - 1);

  useLayoutEffect(() => dialog.current!.showModal(), []);
  useEffect(() => {
    document.getElementById(`${listId}-${chosen}`)?.scrollIntoView({ block: "nearest" });
  }, [listId, chosen]);

  function choose(option: Option) {
    dialog.current!.close();
    option.choose();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || options.length === 0) return;
    if (event.key === "Enter") choose(options[chosen]!);
    else if (event.key === "ArrowDown") setAt((chosen + 1) % options.length);
    else if (event.key === "ArrowUp") setAt((chosen - 1 + options.length) % options.length);
    else return;
    event.preventDefault();
  }

  return (
    <dialog
      ref={dialog}
      className="switcher"
      aria-label={label}
      onClose={close}
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
    >
      <div className="switcher-body">
        <input
          autoFocus
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-activedescendant={options.length > 0 ? `${listId}-${chosen}` : undefined}
          aria-label={label}
          placeholder={placeholder}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          maxLength={200}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
        />
        <ul id={listId} role="listbox" aria-label="Results">
          {options.map((option, index) => (
            <li
              key={option.key}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === chosen}
              onPointerMove={() => setAt(index)}
              onClick={() => choose(option)}
            >
              <Icon name={option.icon} />
              {option.content}
            </li>
          ))}
        </ul>
        <p className="switcher-note quiet" role="status">
          {isWaiting ? <Loading>{note}</Loading> : note}
        </p>
      </div>
    </dialog>
  );
}

type FoundTextProps = { source: string; text: string; words: string[]; title?: string };

export function FoundText({ source, text, words, title = "" }: FoundTextProps) {
  return (
    <span className="found">
      <span className="quiet">{source}</span>
      <span className="found-text">
        {title}
        {excerpt(text, words).map(({ text, isMatch }, index) => (isMatch ? <mark key={index}>{text}</mark> : text))}
      </span>
    </span>
  );
}

const ICONS = {
  handoff: "M5 3h7l3 3v11H5zM8 9h4M8 12.5h4",
  decision: "M4 4h12v12H4zM7 10.2l2.2 2.2L13.2 8",
};

function Icon({ name }: { name: Option["icon"] }) {
  if (name === "channel") {
    return (
      <span className="hash" aria-hidden="true">
        #
      </span>
    );
  }
  return (
    <svg className="sidebar-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}
