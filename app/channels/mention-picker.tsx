import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useId, useState } from "react";
import { flushSync } from "react-dom";
import { labelOf, listAgents, suggestAgents } from "../_lib/agents.ts";
import { getJson } from "../_lib/api.ts";
import { loadChoices } from "../_lib/load-choices.ts";
import { findPerson, shownName } from "../_lib/people.ts";
import { mentionBefore, suggestNames } from "../_lib/mentions.ts";
import { type Choice, narrowChoices, referenceTyped } from "../_lib/references.ts";
import { Avatar } from "../_ui/avatar.tsx";
import { Icon, type IconName } from "../_ui/icon.tsx";
import { Listening } from "../_ui/listening.tsx";
import { usePeople } from "../_ui/people.tsx";
import { STATUS_LABELS, StatusMark } from "../_ui/status.tsx";
import type { Person, Status } from "../../src/person.ts";

const MOST_SHOWN = 5;
const MOST_AGENTS_SHOWN = 4;
const AGENTS_FRESH_MS = 30_000;

const KINDS: { word: string; icon: IconName; about: string }[] = [
  { word: "decision:", icon: "decision", about: "Mention a decision" },
  { word: "issue:", icon: "known-issue", about: "Mention a known issue" },
  { word: "handoff:", icon: "handoff", about: "Mention a handoff" },
];

/** `text` goes after the @. An unfinished one leads to a second list. */
type Option = { text: string; isFinished: boolean; row: ReactNode };

let members: Promise<string[]> | null = null;

function loadMembers(): Promise<string[]> {
  members ??= getJson<{ members: string[] }>("/members").then((result) => result.members);
  members.catch(() => {
    members = null;
  });
  return members;
}

/** Suggests teammates, agents, decisions, known issues and handoffs while an @ is being typed. Spread `field` on the text field, and offer it each key first. */
export function useMentionPicker(
  textarea: RefObject<HTMLTextAreaElement | null>,
  text: string,
  change: (text: string) => void,
) {
  const { people, refresh } = usePeople();
  const [names, setNames] = useState<string[]>([]);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [caret, setCaret] = useState<number | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [at, setAt] = useState(0);
  const listId = useId();

  const mention = caret === null ? null : mentionBefore(text, caret);
  const isWanted = mention !== null && mention.start !== dismissedAt;
  const reference = isWanted ? referenceTyped(mention.typed) : null;
  const kind = reference?.kind ?? null;
  const found = !isWanted ? [] : reference ? offerChoices(choices, kind!, reference.rest) : offerNames(names, people, mention.typed);
  const chosen = Math.min(at, found.length - 1);

  useEffect(() => {
    if (!isWanted) return;
    loadMembers().then(setNames, () => {});
    refresh(AGENTS_FRESH_MS);
  }, [isWanted, refresh]);

  useEffect(() => {
    document.getElementById(`${listId}-${chosen}`)?.scrollIntoView({ block: "nearest" });
  }, [listId, chosen]);

  useEffect(() => {
    if (kind === null) return;
    let isCurrent = true;
    loadChoices(kind).then((loaded) => isCurrent && setChoices(loaded), () => {});
    return () => {
      isCurrent = false;
    };
  }, [kind]);

  function track(field: HTMLTextAreaElement) {
    setAt(0);
    setCaret(field.selectionStart === field.selectionEnd ? field.selectionStart : null);
    if (!mentionBefore(field.value, field.selectionStart)) setDismissedAt(null);
  }

  function choose({ text: chosenText, isFinished }: Option) {
    const written = `@${chosenText}${isFinished ? " " : ""}`;
    const end = mention!.start + written.length;
    const after = text.slice(caret!);
    const rest = isFinished ? after.replace(/^ /, "") : after;
    flushSync(() => {
      change(`${text.slice(0, mention!.start)}${written}${rest}`);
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
    <ul id={listId} className="mention-list" role="listbox" aria-label="Suggestions">
      {found.map((option, index) => (
        <li
          key={option.text}
          id={`${listId}-${index}`}
          role="option"
          aria-selected={index === chosen}
          onPointerMove={() => setAt(index)}
          // The text field has to keep the focus.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose(option)}
        >
          {option.row}
        </li>
      ))}
    </ul>
  );
  return { field, list, takeKey, track };
}

function offerNames(names: string[], people: Person[], typed: string): Option[] {
  const members = suggestNames(names, people, typed).slice(0, MOST_SHOWN);
  const kinds = KINDS.filter(({ word }) => word.startsWith(typed.toLowerCase()));
  return [
    ...members.map((name) => ({
      text: name,
      isFinished: true,
      row: (
        <>
          <Avatar name={name} />
          <span className="clipped">
            {shownName(people, name)}
            {shownName(people, name) !== name && <span className="quiet"> @{name}</span>}
          </span>
          <PersonStatus status={findPerson(people, name)?.status ?? null} />
        </>
      ),
    })),
    ...suggestAgents(listAgents(people, null), people, typed).slice(0, MOST_AGENTS_SHOWN).map((agent) => ({
      text: labelOf(agent),
      isFinished: true,
      row: (
        <>
          <Avatar name={agent.owner} agent={agent.name} />
          <span className="clipped">
            {agent.name} <span className="quiet">via {shownName(people, agent.owner)}</span>
          </span>
          <Listening isOn={agent.isListening} />
        </>
      ),
    })),
    ...kinds.map(({ word, icon, about }) => ({
      text: word,
      isFinished: false,
      row: <ReferenceRow icon={icon} title={word} note={about} />,
    })),
  ];
}

function PersonStatus({ status }: { status: Status | null }) {
  if (status === null) return null;
  return (
    <span className="status quiet">
      <StatusMark status={status} />
      {STATUS_LABELS[status]}
    </span>
  );
}

function offerChoices(choices: Choice[], kind: Choice["kind"], typed: string): Option[] {
  const ofKind = choices.filter((choice) => choice.kind === kind);
  return narrowChoices(ofKind, typed).map(({ id, title, note }) => ({
    text: `${kind}:${id}`,
    isFinished: true,
    row: (
      <ReferenceRow
        icon={note === "closed" ? "check" : kind === "issue" ? "known-issue" : kind}
        title={title}
        note={note ? `${id}, ${note}` : `${id}`}
      />
    ),
  }));
}

function ReferenceRow({ icon, title, note }: { icon: IconName; title: string; note: string }) {
  return (
    <>
      <Icon name={icon} className="sidebar-icon" />
      <span className="clipped">{title}</span>
      <span className="quiet mention-note">{note}</span>
    </>
  );
}
