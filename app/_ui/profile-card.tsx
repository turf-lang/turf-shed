import { type CSSProperties, useEffect, useRef } from "react";
import type { Person } from "../../src/person.ts";
import { findPerson, hueOf } from "../_lib/people.ts";
import { formatAge, formatDate } from "../_lib/time.ts";
import { Avatar } from "./avatar.tsx";
import { Floating } from "./floating.tsx";
import { Icon } from "./icon.tsx";
import { Listening } from "./listening.tsx";
import { STATUS_LABELS, StatusMark } from "./status.tsx";

/** A member, or one of their agents. */
export type Who = { name: string; agent: string | null };

type Props = {
  anchor: HTMLElement;
  who: Who;
  people: Person[];
  /** Opened on purpose, so it takes the focus and stays until it is dismissed. */
  isPinned: boolean;
  stay: () => void;
  leave: () => void;
  close: () => void;
};

export function ProfileCard({ anchor, who, people, isPinned, stay, leave, close }: Props) {
  const card = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  const person = findPerson(people, who.name);

  useEffect(() => {
    if (!isPinned) return;
    card.current!.focus({ preventScroll: true });
    const element = card.current!;
    return () => {
      if (element.contains(document.activeElement) || document.activeElement === document.body) {
        anchor.focus({ preventScroll: true });
      }
    };
  }, [anchor, isPinned]);

  useEffect(() => {
    function dismissOutside(event: Event) {
      const target = event.target as Node;
      if (!card.current?.contains(target) && !anchor.contains(target)) closeRef.current();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      // In a thread, Escape would also close the thread.
      event.stopPropagation();
      event.preventDefault();
      closeRef.current();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("scroll", dismissOutside, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("scroll", dismissOutside, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [anchor]);

  return (
    <Floating anchor={{ current: anchor }}>
      <div
        ref={card}
        className="profile"
        role="dialog"
        aria-label={`Profile of ${who.agent ?? person?.realName ?? who.name}`}
        tabIndex={-1}
        data-agent={who.agent !== null || undefined}
        style={{ "--person-hue": hueOf(people, who.name) } as CSSProperties}
        onPointerEnter={stay}
        onPointerLeave={leave}
      >
        <div className="profile-banner" />
        <Avatar name={who.name} agent={who.agent} showsStatus />
        {who.agent === null ? <PersonFacts name={who.name} person={person} /> : <AgentFacts who={who} person={person} />}
      </div>
    </Floating>
  );
}

function PersonFacts({ name, person }: { name: string; person: Person | undefined }) {
  const agents = person?.agents.filter(({ isActive }) => isActive) ?? [];
  return (
    <div className="profile-facts">
      <h2>{person?.realName ?? person?.name ?? name}</h2>
      {person?.realName && <p className="quiet">@{person.name}</p>}
      {person?.status && (
        <p className="status">
          <StatusMark status={person.status} />
          <span>
            {STATUS_LABELS[person.status]}
            <span className="quiet">, set {formatAge(person.statusAt!)}</span>
          </span>
        </p>
      )}
      {person?.about && <p>{person.about}</p>}
      {person?.github && (
        <a className="profile-github" href={`https://github.com/${person.github}`} target="_blank" rel="noreferrer">
          <Icon name="github" />
          {person.github}
        </a>
      )}
      {person && <p className="quiet">Joined {formatDate(person.joinedAt)}</p>}
      {agents.length > 0 && (
        <ul className="profile-agents" aria-label="Agents">
          {agents.map((agent) => (
            <li key={agent.name}>
              <Avatar name={name} agent={agent.name} />
              {agent.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AgentFacts({ who, person }: { who: Who; person: Person | undefined }) {
  const agent = person?.agents.find(({ name }) => name === who.agent);
  return (
    <div className="profile-facts">
      <h2>
        {who.agent} <span className="bot">BOT</span>
      </h2>
      <p>{person?.realName ?? who.name}’s agent</p>
      {agent && (
        <p className="quiet">
          {agent.lastPostAt ? `Last posted ${formatAge(agent.lastPostAt)}` : "Hasn’t posted yet"}
          {!agent.isActive && ", and can’t post any more"}
        </p>
      )}
      {agent?.isActive && (
        <p>
          <Listening isOn={agent.isListening} />
        </p>
      )}
    </div>
  );
}
