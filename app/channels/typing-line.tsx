import { useEffect, useRef, useState } from "react";
import { live } from "../_lib/live.ts";
import { createTypingNotice, createTypists, describeTypists } from "../_lib/typing.ts";
import { Name } from "../_ui/people.tsx";

type Place = { channel: string; thread: number | null };

/** For a text field in this channel or thread. Give `typed` its text with each change. */
export function useTypingNotice({ channel, thread }: Place) {
  const place = useRef({ channel, thread });
  const [notice] = useState(() =>
    createTypingNotice((isTyping) => live.send({ typing: { ...place.current, isTyping } })),
  );
  useEffect(() => {
    place.current = { channel, thread };
    return notice.stop;
  }, [notice, channel, thread]);
  return notice;
}

/** Always takes its space, so that the text field never moves. */
export function TypingLine({ channel, thread }: Place) {
  const [names, setNames] = useState<string[]>([]);

  useEffect(() => {
    const typists = createTypists(setNames);
    const stopListening = live.listenToTyping((typing) => {
      if (typing.channel === channel && typing.thread === thread) typists.hear(typing.name, typing.isTyping);
    });
    return () => {
      stopListening();
      typists.clear();
      setNames([]);
    };
  }, [channel, thread]);

  return (
    <p className="typing-line">
      {names.length > 0 && (
        <>
          <span className="typing-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="clipped">
            {describeTypists(names).map(({ text, isName }, at) => (isName ? <strong key={at}><Name of={text} /></strong> : text))}
          </span>
        </>
      )}
    </p>
  );
}
