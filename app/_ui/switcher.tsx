import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { Channel } from "../../src/message.ts";
import { SEARCH_LIMIT } from "../../src/search.ts";
import { getJson } from "../_lib/api.ts";
import { closestMatch } from "../_lib/excerpt.ts";
import { withoutOwner } from "../_lib/known-issues.ts";
import { plainText } from "../_lib/notes.ts";
import { shownName, writerOf } from "../_lib/people.ts";
import { findPlaces, listPlaces, type Names } from "../_lib/places.ts";
import { formatAge } from "../_lib/time.ts";
import { KIND_LABELS } from "../_lib/updates.ts";
import { useApi } from "../_lib/use-api.ts";
import { explainFailure, useSearch } from "../_lib/use-search.ts";
import { Finder, FoundText, type Option } from "./finder.tsx";
import { usePeople } from "./people.tsx";

const loadNames = (signal: AbortSignal) => getJson<Names>("/places", signal);

const NO_NAMES: Names = { handoffs: [], decisions: [], knownIssues: [] };

/** Goes to a channel, a handoff, a decision or a known issue by name, and lists what was written below the names. */
export function Switcher({ channels, close }: { channels: Channel[]; close: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const names = useApi(loadNames);
  const { people } = usePeople();
  const places = useMemo(
    () => listPlaces(channels, names.status === "ready" ? names.data : NO_NAMES, people),
    [channels, names, people],
  );

  const isOnlyChannels = typed.trim().startsWith("#");
  const { words, found, failure, isSearching } = useSearch("/search", isOnlyChannels ? "" : typed);
  const named = findPlaces(places, typed);

  function listFound(): Option[] {
    const isNew = ({ key }: Option) => !named.some(({ href }) => href === key);
    const decisions = found.decisions.map(({ id, outcome, reason, owner, state }): Option => {
      const [title, text] = closestMatch([["", outcome], ["Why: ", plainText(reason)]] as const, words);
      const source = `Decision ${id}, ${shownName(people, owner)}${state === "decided" ? "" : `, ${state}`}`;
      const href = `/decisions/${id}`;
      const content = <FoundText source={source} title={title} text={text} words={words} />;
      return { key: href, icon: "decision", content, choose: () => router.push(href) };
    });
    const knownIssues = found.knownIssues.map((knownIssue): Option => {
      const { id, repo, problem, symptoms, workaround, ending, state } = knownIssue;
      const notes = Object.entries({ "Recognise it": symptoms, Workaround: workaround, "How it ended": ending ?? "" });
      const texts = notes.map(([title, text]) => [`${title}: `, plainText(text)] as const);
      const [title, text] = closestMatch([["", problem], ...texts], words);
      const source = `Known issue ${id}, ${withoutOwner(repo)}${state === "closed" ? ", closed" : ""}`;
      const href = `/known-issues/${id}`;
      const content = <FoundText source={source} title={title} text={text} words={words} />;
      return { key: href, icon: "known-issue", content, choose: () => router.push(href) };
    });
    const updates = found.updates.map(({ id, kind, repo, title, summary, createdAt }): Option => {
      const source = `${KIND_LABELS[kind]} in ${withoutOwner(repo)}, ${formatAge(createdAt)}`;
      const href = `/updates/${id}`;
      const content = <FoundText source={source} title={`${title}: `} text={plainText(summary)} words={words} />;
      return { key: href, icon: "update", content, choose: () => router.push(href) };
    });
    const messages = found.messages.map((message): Option => {
      const { id, threadId, channel, createdAt, body } = message;
      const source = `${channel}, ${writerOf(people, message)}, ${formatAge(createdAt)}`;
      const content = <FoundText source={source} text={plainText(body)} words={words} />;
      const choose = () => router.push(`/channels/${channel}/${threadId ?? id}`);
      return { key: `message-${id}`, icon: "channel", content, choose };
    });
    const handoffs = found.handoffs.map((handoff): Option => {
      const { id, repo, branch, author, state, next, blockers, inProgress, gotchas, done } = handoff;
      const writer = shownName(people, author);
      const kind = state === "draft" ? "your draft" : state === "replaced" ? `${writer}, replaced` : writer;
      const notes = Object.entries({ Next: next, Blocked: blockers, "In progress": inProgress, Gotchas: gotchas, Done: done });
      const [title, text] = closestMatch(notes.map(([title, text]) => [title, plainText(text)] as const), words);
      const href = `/handoffs/${id}`;
      const content = <FoundText source={`${repo} on ${branch}, ${kind}`} title={`${title}: `} text={text} words={words} />;
      return { key: href, icon: "handoff", content, choose: () => router.push(href) };
    });
    return [...decisions, ...knownIssues, ...updates, ...messages, ...handoffs].filter(isNew);
  }

  const options: Option[] = [
    ...named.map(
      ({ kind, href, label, detail }): Option => ({
        key: href,
        icon: kind,
        content: (
          <>
            <span className="clipped">{label}</span>
            <span className="quiet clipped">{detail}</span>
          </>
        ),
        choose: () => router.push(href),
      }),
    ),
    ...listFound(),
  ];

  function describe(): string {
    if (names.status === "loading") return "Loading names";
    if (isSearching) return "Searching";
    if (failure) return explainFailure(failure);
    if (names.status === "failed") return "Some names didn’t load, so only channels are listed by name.";
    if (options.length === 0) return `Nothing matches “${typed.trim()}”.`;
    const isCut = Object.values(found).some((results) => results.length === SEARCH_LIMIT);
    return isCut ? `Showing at most ${SEARCH_LIMIT} of each. Add a word to narrow it down.` : "";
  }

  return (
    <Finder
      label="Find a channel, a handoff, a decision, a known issue or words in them"
      placeholder="Find anything"
      typed={typed}
      setTyped={setTyped}
      options={options}
      note={describe()}
      isWaiting={names.status === "loading" || isSearching}
      close={close}
    />
  );
}
