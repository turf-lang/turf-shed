import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Person } from "../../src/person.ts";
import { getJson } from "../_lib/api.ts";
import { shownName, writerOf } from "../_lib/people.ts";
import { useNews } from "../_lib/use-news.ts";
import { ProfileCard, type Who } from "./profile-card.tsx";

const OPEN_MS = 400;
/** Long enough to move the pointer from the name to the card. */
const CLOSE_MS = 200;
const STALE_MS = 5 * 60 * 1000;
/** An agent starts and stops listening at any time. */
const FRESH_MS = 60 * 1000;
/** For someone who comes back from another window, perhaps after telling their agent to listen. */
const RETURN_MS = 5 * 1000;

type People = {
  people: Person[];
  /** False only until the first answer, so that nobody changes colour while being read. */
  isLoaded: boolean;
  /** Loads everyone again if that was longer ago than `maxAgeMs`. */
  refresh: (maxAgeMs?: number) => void;
  /** Shows what the viewer just saved, before everyone is loaded again. */
  update: (name: string, saved: Partial<Person>) => void;
  open: (anchor: HTMLElement, who: Who) => void;
  hover: (anchor: HTMLElement, who: Who) => void;
  leave: () => void;
};

const PeopleContext = createContext<People>({
  people: [],
  isLoaded: false,
  refresh: () => {},
  update: () => {},
  open: () => {},
  hover: () => {},
  leave: () => {},
});

export const usePeople = () => useContext(PeopleContext);

/** For a part of the page that shows which agents are listening now. */
export function useFreshPeople(): People {
  const people = useContext(PeopleContext);
  const { refresh } = people;
  useEffect(() => {
    const refreshIfVisible = (maxAgeMs: number) => document.visibilityState === "visible" && refresh(maxAgeMs);
    const onReturn = () => refreshIfVisible(RETURN_MS);
    onReturn();
    const timer = setInterval(() => refreshIfVisible(FRESH_MS), FRESH_MS);
    window.addEventListener("focus", onReturn);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onReturn);
    };
  }, [refresh]);
  return people;
}

/** Loads everyone's profile once, and shows one card at a time. */
export function PeopleProvider({ children }: { children: ReactNode }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [card, setCard] = useState<{ anchor: HTMLElement; who: Who; isPinned: boolean } | null>(null);
  const loadedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const refresh = useCallback((maxAgeMs = STALE_MS) => {
    if (Date.now() - loadedAt.current < maxAgeMs) return;
    loadedAt.current = Date.now();
    getJson<{ people: Person[] }>("/people").then(
      (found) => setPeople(found.people),
      () => {
        loadedAt.current = 0;
        setPeople((known) => known ?? []);
      },
    );
  }, []);

  useEffect(() => {
    refresh();
    return () => clearTimeout(timer.current);
  }, [refresh]);

  useNews(
    "people",
    useCallback(async (signal) => {
      const found = await getJson<{ people: Person[] }>("/people", signal);
      if (signal.aborted) return;
      loadedAt.current = Date.now();
      setPeople(found.people);
    }, []),
  );

  const actions = useMemo(() => {
    function show(anchor: HTMLElement, who: Who, isPinned: boolean) {
      refresh();
      setCard({ anchor, who, isPinned });
    }
    return {
      update: (name: string, saved: Partial<Person>) =>
        setPeople((known) => known && known.map((person) => (person.name === name ? { ...person, ...saved } : person))),
      open(anchor: HTMLElement, who: Who) {
        clearTimeout(timer.current);
        show(anchor, who, true);
      },
      hover(anchor: HTMLElement, who: Who) {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => show(anchor, who, false), OPEN_MS);
      },
      leave() {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCard((open) => (open?.isPinned ? open : null)), CLOSE_MS);
      },
    };
  }, [refresh]);

  const value = useMemo(() => ({ people: people ?? [], isLoaded: people !== null, refresh, ...actions }), [people, refresh, actions]);
  return (
    <PeopleContext value={value}>
      {children}
      {card && (
        <ProfileCard
          {...card}
          people={value.people}
          stay={() => clearTimeout(timer.current)}
          leave={actions.leave}
          close={() => setCard(null)}
        />
      )}
    </PeopleContext>
  );
}

type ProfileProps = { who: Who; className?: string; isRepeated?: boolean; isMarked?: boolean; children: ReactNode };

/** Opens a profile when it is pointed at or chosen. `isRepeated` leaves it out of the Tab order, beside another one. */
export function Profile({ who, className = "", isRepeated = false, isMarked = false, children }: ProfileProps) {
  const { people, open, hover, leave } = usePeople();
  return (
    <button
      type="button"
      className={`profile-link ${className}`}
      data-menu-area
      data-viewer={isMarked || undefined}
      aria-haspopup="dialog"
      aria-label={isRepeated ? `Profile of ${who.agent ?? shownName(people, who.name)}` : undefined}
      tabIndex={isRepeated ? -1 : undefined}
      onClick={(event) => open(event.currentTarget, who)}
      onPointerEnter={(event) => event.pointerType === "mouse" && hover(event.currentTarget, who)}
      onPointerLeave={leave}
    >
      {children}
    </button>
  );
}

/** What a member is called. */
export function Name({ of }: { of: string }) {
  return shownName(usePeople().people, of);
}

/** Who wrote something, with the member behind an agent. */
export function Writer({ of }: { of: { author: string; agent: string | null } }) {
  return writerOf(usePeople().people, of);
}

/** Who wrote something, as a name that opens their profile. */
export function Author({ author, agent }: { author: string; agent: string | null }) {
  return (
    <>
      <Profile who={{ name: author, agent }}>
        <strong>{agent ?? <Name of={author} />}</strong>
      </Profile>
      {agent !== null && (
        <>
          {" "}
          <span className="bot">BOT</span>
          <span className="quiet">
            {" "}
            via <Name of={author} />
          </span>
        </>
      )}
    </>
  );
}
