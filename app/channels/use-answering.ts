import { type RefObject, useMemo, useRef, useState } from "react";
import type { Answered, Message } from "../../src/message.ts";
import { answeredBy, type Messages } from "../_lib/chat.ts";
import { keepUnsent, readUnsent } from "../_lib/unsent.ts";

export type Answering = {
  /** The message that the next one answers, or null when it answers none. */
  to: Answered | null;
  set: (to: Answered | null) => void;
  /** `quote` is the part of it that the answer is about. */
  choose: (message: Message, quote?: string) => void;
  field: RefObject<HTMLTextAreaElement | null>;
};

/** What the message box with this draft answers. It is kept with the unsent text, or that would turn into an ordinary
 * message when someone looks at another channel first. */
export function useAnswering(draftKey: string, messages: Messages | undefined): Answering {
  const key = `${draftKey}:answers`;
  const [chosen, setChosen] = useState(() => parse(readUnsent(key)));
  const field = useRef<HTMLTextAreaElement>(null);
  const actions = useMemo(() => {
    function set(to: Answered | null) {
      setChosen(to);
      keepUnsent(key, to ? JSON.stringify(to) : "");
    }
    return {
      set,
      choose(message: Message, quote?: string) {
        set(answeredBy(message, quote));
        field.current?.focus();
      },
    };
  }, [key]);
  const current = chosen ? messages?.get(chosen.id) : undefined;
  return { to: current ? answeredBy(current, chosen!.quote) : chosen, field, ...actions };
}

function parse(kept: string): Answered | null {
  return kept ? JSON.parse(kept) : null;
}
