import { useMemo, useState } from "react";
import type { Message } from "../../src/message.ts";
import { SEARCH_LIMIT } from "../../src/search.ts";
import { plainText } from "../_lib/notes.ts";
import { writerOf } from "../_lib/people.ts";
import { isSearchable, searchLoaded } from "../_lib/search.ts";
import { formatAge } from "../_lib/time.ts";
import { explainFailure, useSearch } from "../_lib/use-search.ts";
import { Finder, FoundText, type Option } from "../_ui/finder.tsx";
import { usePeople } from "../_ui/people.tsx";
import type { Conversation } from "./use-chat.ts";

type Props = { conversation: Conversation; go: (message: Message) => void; close: () => void };

/** Shows matches among the loaded messages at once, and the rest of the channel's when the search answers. */
export function ChannelFinder({ conversation: { channel, messages }, go, close }: Props) {
  const [typed, setTyped] = useState("");
  const { words, found, failure, isSearching } = useSearch(`/channels/${encodeURIComponent(channel)}/search`, typed);
  const { people } = usePeople();
  const canSearch = isSearchable(words);

  const results = useMemo(() => {
    const loaded = canSearch ? searchLoaded(messages.values(), words) : [];
    // An answer can hold a message that was deleted or edited since, and what is loaded is newer.
    const further = found.messages.filter(({ id }) => !messages.has(id));
    return [...loaded, ...further].sort((a, b) => b.id - a.id).slice(0, SEARCH_LIMIT);
  }, [canSearch, words, messages, found]);

  const options = results.map((message): Option => {
    const { id, threadId, createdAt, body } = message;
    const source = `${writerOf(people, message)}, ${formatAge(createdAt)}${threadId === null ? "" : ", in a thread"}`;
    const content = <FoundText source={source} text={plainText(body)} words={words} />;
    return { key: `${id}`, icon: "channel", content, choose: () => go(message) };
  });

  function describe(): string {
    if (typed.trim() === "") return "";
    if (!canSearch) return "Type at least 2 letters.";
    if (isSearching) return "Searching the whole channel";
    if (failure) return explainFailure(failure);
    if (options.length === 0) return `Nobody has written “${typed.trim()}” here.`;
    if (options.length === SEARCH_LIMIT) return `Showing the newest ${SEARCH_LIMIT}. Add a word to narrow it down.`;
    return options.length === 1 ? "1 message" : `${options.length} messages`;
  }

  return (
    <Finder
      label={`Find in #${channel}`}
      placeholder={`Find in #${channel}`}
      typed={typed}
      setTyped={setTyped}
      options={options}
      note={describe()}
      isWaiting={isSearching}
      close={close}
    />
  );
}
