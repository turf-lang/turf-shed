import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { type Message, type Reaction, REACTIONS, type ReactionKind } from "../../src/message.ts";
import { nameThem, REACTION_LOOKS, reactionOf, withReaction } from "../_lib/reactions.ts";
import { Floating } from "../_ui/floating.tsx";
import { canHover, useHint } from "../_ui/hint.tsx";
import { usePeople } from "../_ui/people.tsx";

export type Reacting = {
  /** What to show, with a choice that is still being saved. */
  reactions: Reaction[];
  mine: ReactionKind | null;
  hasFailed: boolean;
  /** Choosing the same one again takes it away. */
  choose: (kind: ReactionKind) => void;
};

/** Shows a choice at once and saves it. Of several quick ones, only the last has to arrive. */
export function useReacting(
  message: Message,
  viewer: string,
  save: (message: Message, kind: ReactionKind | null) => Promise<void>,
): Reacting {
  const [wanted, setWanted] = useState<ReactionKind | null | undefined>();
  const [hasFailed, setHasFailed] = useState(false);
  const latest = useRef<ReactionKind | null>(null);
  const isSaving = useRef(false);
  const reactions = wanted === undefined ? message.reactions : withReaction(message.reactions, viewer, wanted);
  const mine = reactionOf(reactions, viewer);

  async function choose(kind: ReactionKind) {
    latest.current = kind === mine ? null : kind;
    setWanted(latest.current);
    setHasFailed(false);
    if (isSaving.current) return;
    isSaving.current = true;
    try {
      let saved: ReactionKind | null;
      do {
        saved = latest.current;
        await save(message, saved);
      } while (saved !== latest.current);
    } catch {
      setHasFailed(true);
    }
    isSaving.current = false;
    setWanted(undefined);
  }

  return { reactions, mine, hasFailed, choose: (kind) => void choose(kind) };
}

type ReactionsProps = { reacting: Reacting; viewer: string; openPanel: () => void };

/** What a message has so far, below its text. */
export function Reactions({ reacting, viewer, openPanel }: ReactionsProps) {
  const { reactions, mine, hasFailed, choose } = reacting;
  const { people } = usePeople();
  return (
    <>
      {reactions.length > 0 && (
        <div className="reactions">
          {reactions.map(({ kind, by }) => (
            <Count
              key={kind}
              kind={kind}
              count={by.length}
              names={nameThem(by, viewer, people)}
              isMine={kind === mine}
              choose={() => (canHover() ? choose(kind) : openPanel())}
            />
          ))}
        </div>
      )}
      {hasFailed && (
        <p className="problem reaction-problem" role="alert">
          Your reaction wasn’t saved. Try again.
        </p>
      )}
    </>
  );
}

type CountProps = { kind: ReactionKind; count: number; names: string; isMine: boolean; choose: () => void };

function Count({ kind, count, names, isMine, choose }: CountProps) {
  const { label, emoji } = REACTION_LOOKS[kind];
  const { target, hint } = useHint(
    <>
      <strong>{label}</strong>
      {names}
    </>,
    { className: "reaction-names", isBelow: true },
  );
  return (
    <>
      <button
        className="reaction"
        data-menu-area
        aria-pressed={isMine}
        aria-label={`${label}: ${names}`}
        onClick={choose}
        {...target}
      >
        <span>{emoji}</span>
        {count}
      </button>
      {hint}
    </>
  );
}

type ChoicesProps = { mine: ReactionKind | null; choose: (kind: ReactionKind) => void; hasFocus?: boolean };

/** One stop for the Tab key, with the arrow keys between the four. */
export function ReactionChoices({ mine, choose, hasFocus = false }: ChoicesProps) {
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (hasFocus) row.current!.querySelector<HTMLElement>("[tabindex='0']")!.focus({ preventScroll: true });
  }, [hasFocus]);

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const buttons = [...row.current!.querySelectorAll("button")];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(at + step + buttons.length) % buttons.length]!.focus();
  }

  return (
    <div ref={row} className="reaction-choices" role="toolbar" aria-label="React" onKeyDown={onKeyDown}>
      {REACTIONS.map((kind) => (
        <Choice
          key={kind}
          kind={kind}
          isMine={kind === mine}
          isTabStop={kind === (mine ?? REACTIONS[0])}
          choose={() => choose(kind)}
        />
      ))}
    </div>
  );
}

type ChoiceProps = { kind: ReactionKind; isMine: boolean; isTabStop: boolean; choose: () => void };

function Choice({ kind, isMine, isTabStop, choose }: ChoiceProps) {
  const { label, emoji } = REACTION_LOOKS[kind];
  const { target, hint, hide } = useHint(label);
  return (
    <>
      <button
        className="reaction-choice"
        aria-label={label}
        aria-pressed={isMine}
        tabIndex={isTabStop ? 0 : -1}
        onClick={(event) => {
          hide();
          // With the focus left inside, the actions would stay after the mouse has gone.
          if (event.detail > 0) event.currentTarget.blur();
          choose();
        }}
        {...target}
      >
        <span>{emoji}</span>
      </button>
      {hint}
    </>
  );
}

type PanelProps = { anchor: RefObject<HTMLElement | null>; prefersBelow: boolean; reacting: Reacting; viewer: string; close: () => void };

/** For touch screens: the four choices, and who reacted. */
export function ReactionPanel({ anchor, prefersBelow, reacting, viewer, close }: PanelProps) {
  const { people } = usePeople();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const element = panel.current!;
    function dismissOutside(event: Event) {
      if (!element.contains(event.target as Node)) closeRef.current();
    }
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      // In a thread, Escape would also close the thread.
      event.stopPropagation();
      event.preventDefault();
      closeRef.current();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("keydown", onKeyDown, true);
      if (element.contains(document.activeElement) || document.activeElement === document.body) {
        before?.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <Floating anchor={anchor} prefersBelow={prefersBelow}>
      <div ref={panel} className="reaction-panel" role="dialog" aria-label="Reactions">
        <ReactionChoices
          mine={reacting.mine}
          hasFocus
          choose={(kind) => {
            reacting.choose(kind);
            close();
          }}
        />
        {reacting.reactions.length > 0 && (
          <ul>
            {reacting.reactions.map(({ kind, by }) => (
              <li key={kind}>
                <span role="img" aria-label={REACTION_LOOKS[kind].label}>
                  {REACTION_LOOKS[kind].emoji}
                </span>
                {nameThem(by, viewer, people)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Floating>
  );
}
