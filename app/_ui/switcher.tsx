import { useRouter } from "next/navigation";
import type { KeyboardEvent, ReactNode } from "react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Decision } from "../../src/decision.ts";
import type { Handoff } from "../../src/handoff.ts";
import type { Channel, Message } from "../../src/message.ts";
import { SEARCH_LIMIT } from "../../src/search.ts";
import { getJson } from "../_lib/api.ts";
import { closestMatch, excerpt } from "../_lib/excerpt.ts";
import { plainText } from "../_lib/notes.ts";
import { findPlaces, listPlaces } from "../_lib/places.ts";
import { formatAge } from "../_lib/time.ts";
import { Loading } from "./loading.tsx";
import { type FailureReason, failureReason, useApi } from "../_lib/use-api.ts";

const loadNames = (signal: AbortSignal) => getJson<{ handoffs: Handoff[]; decisions: Decision[] }>("/places", signal);

type Found = { messages: Message[]; handoffs: Handoff[]; decisions: Decision[] };
type Search = { status: "loading" } | { status: "failed"; reason: FailureReason } | { status: "ready"; found: Found };

type Option = { key: string; icon: "channel" | "handoff" | "decision" | "search"; content: ReactNode; choose: () => void };

/** Goes to a channel, a handoff or a decision by name, or searches what was written. It opens as soon as it is rendered. */
export function Switcher({ channels, close }: { channels: Channel[]; close: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const [search, setSearch] = useState<Search | null>(null);
  const request = useRef<AbortController>(null);
  const listId = useId();

  const names = useApi(loadNames);
  const places = useMemo(() => {
    const { handoffs, decisions } = names.status === "ready" ? names.data : { handoffs: [], decisions: [] };
    return listPlaces(channels, handoffs, decisions);
  }, [channels, names]);

  const query = typed.trim();
  const options = listOptions();
  const chosen = Math.min(at, options.length - 1);

  useLayoutEffect(() => dialog.current!.showModal(), []);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    document.getElementById(`${listId}-${chosen}`)?.scrollIntoView({ block: "nearest" });
  }, [listId, chosen]);

  function listOptions(): Option[] {
    if (!search) return listDestinations();
    if (search.status === "ready") return listFound(search.found);
    return search.status === "failed" ? [searchOption()] : [];
  }

  function searchOption(): Option {
    const content = <span className="clipped found-query">Search messages, handoffs and decisions for “{query}”</span>;
    return { key: "search", icon: "search", content, choose: () => void runSearch() };
  }

  function listDestinations(): Option[] {
    const found = findPlaces(places, typed).map(
      ({ kind, href, label, detail }): Option => ({
        key: href,
        icon: kind,
        content: (
          <>
            <span className="clipped">{label}</span>
            <span className="quiet clipped">{detail}</span>
          </>
        ),
        choose: () => go(href),
      }),
    );
    if (query.replace(/\s/g, "").length < 2 || query.startsWith("#")) return found;
    return [...found, searchOption()];
  }

  function listFound(found: Found): Option[] {
    const words = query.split(/\s+/);
    const result = (href: string, icon: Option["icon"], source: string, text: string, title = ""): Option => ({
      key: href + source + text,
      icon,
      content: (
        <span className="found">
          <span className="quiet">{source}</span>
          <span className="found-text">
            {title}
            {excerpt(text, words).map(({ text, isMatch }, index) => (isMatch ? <mark key={index}>{text}</mark> : text))}
          </span>
        </span>
      ),
      choose: () => go(href),
    });
    return [
      ...found.decisions.map(({ id, outcome, reason, owner, state }) => {
        const [title, text] = closestMatch([["", outcome], ["Why: ", plainText(reason)]] as const, words);
        const source = `Decision ${id}, ${owner}${state === "decided" ? "" : `, ${state}`}`;
        return result(`/decisions/${id}`, "decision", source, text, title);
      }),
      ...found.messages.map(({ id, threadId, channel, author, agent, createdAt, body }) => {
        const source = `${channel}, ${agent ? `${agent} via ${author}` : author}, ${formatAge(createdAt)}`;
        return { ...result(`/channels/${channel}/${threadId ?? id}`, "channel", source, plainText(body)), key: `message-${id}` };
      }),
      ...found.handoffs.map((handoff) => {
        const { id, repo, branch, author, state, next, inProgress, blockers, gotchas, done } = handoff;
        const kind = { draft: "your draft", current: author, replaced: `${author}, replaced` }[state];
        const notes = Object.entries({ Next: next, Blocked: blockers, "In progress": inProgress, Gotchas: gotchas, Done: done });
        const [title, text] = closestMatch(notes.map(([title, text]) => [title, plainText(text)] as const), words);
        return { ...result(`/handoffs/${id}`, "handoff", `${repo} on ${branch}, ${kind}`, text, `${title}: `), key: id };
      }),
    ];
  }

  async function runSearch() {
    request.current?.abort();
    const { signal } = (request.current = new AbortController());
    setSearch({ status: "loading" });
    setAt(0);
    try {
      const found = await getJson<Found>(`/search?${new URLSearchParams({ q: query })}`, signal);
      if (!signal.aborted) setSearch({ status: "ready", found });
    } catch (error) {
      if (!signal.aborted) setSearch({ status: "failed", reason: failureReason(error) });
    }
  }

  function go(href: string) {
    dialog.current!.close();
    router.push(href);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || options.length === 0) return;
    if (event.key === "Enter") options[chosen]!.choose();
    else if (event.key === "ArrowDown") setAt((chosen + 1) % options.length);
    else if (event.key === "ArrowUp") setAt((chosen - 1 + options.length) % options.length);
    else return;
    event.preventDefault();
  }

  function describe(): string {
    if (search) {
      if (search.status === "loading") return "Searching";
      if (search.status === "failed") {
        return search.reason === "signed-out"
          ? "You’re signed out. Reload the page to sign in again."
          : "The search didn’t work. Try it again.";
      }
      const isCut = Object.values(search.found).some((results) => results.length === SEARCH_LIMIT);
      if (options.length === 0) return `Nothing written contains “${query}”.`;
      return isCut ? `Showing at most ${SEARCH_LIMIT} of each. Add a word to narrow it down.` : "";
    }
    if (names.status === "loading") return "Loading handoffs and decisions";
    if (names.status === "failed") return "Handoffs and decisions didn’t load, so only channels are listed by name.";
    return options.length === 0 ? "Nothing matches. Try fewer letters." : "";
  }

  const isWaiting = search ? search.status === "loading" : names.status === "loading";
  return (
    <dialog
      ref={dialog}
      className="switcher"
      aria-label="Find"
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
          aria-label="Find a channel, a handoff, a decision or words in them"
          placeholder="Find a channel, handoff or decision"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          maxLength={200}
          value={typed}
          onChange={(event) => {
            request.current?.abort();
            setSearch(null);
            setTyped(event.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
        />
        <ul
          id={listId}
          role="listbox"
          aria-label="Results"
          // A click would take the focus, and the arrow keys with it, out of the text field.
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((option, index) => (
            <li
              key={option.key}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === chosen}
              onPointerMove={() => setAt(index)}
              onClick={option.choose}
            >
              <Icon name={option.icon} />
              {option.content}
            </li>
          ))}
        </ul>
        <p className="switcher-note quiet" role="status">
          {isWaiting ? <Loading>{describe()}</Loading> : describe()}
        </p>
      </div>
    </dialog>
  );
}

const ICONS = {
  handoff: "M5 3h7l3 3v11H5zM8 9h4M8 12.5h4",
  decision: "M4 4h12v12H4zM7 10.2l2.2 2.2L13.2 8",
  search: "M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M13 13l4 4",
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
