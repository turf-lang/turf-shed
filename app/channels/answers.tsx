import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { type Message, MESSAGE_PAGE } from "../../src/message.ts";
import { loadAnswers } from "../_lib/api.ts";
import { plainText } from "../_lib/notes.ts";
import { formatMoment, formatTime } from "../_lib/time.ts";
import { useApi } from "../_lib/use-api.ts";
import { Avatar } from "../_ui/avatar.tsx";
import { Floating } from "../_ui/floating.tsx";
import { Name, Writer } from "../_ui/people.tsx";
import { useDismiss } from "../_ui/use-dismiss.ts";
import type { GoTo } from "./message-item.tsx";
import { countReplies } from "./thread.tsx";

type Props = { message: Message; goTo: GoTo };

/** How many messages answer this one where it is, and the list of them. */
export function Answers({ message, goTo }: Props) {
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        ref={button}
        className="post-answers"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        {countReplies(message.answerCount)}
        {message.threadId === null && " in channel"}
      </button>
      {isOpen && <AnswerList anchor={button} message={message} goTo={goTo} close={() => setIsOpen(false)} />}
    </>
  );
}

type ListProps = Props & { anchor: RefObject<HTMLButtonElement | null>; close: () => void };

function AnswerList({ anchor, message, goTo, close }: ListProps) {
  const { id, answerCount } = message;
  const panel = useRef<HTMLDivElement>(null);
  // Loads again when another one arrives or goes.
  const answers = useApi(useCallback((signal: AbortSignal) => loadAnswers(id, signal), [id, answerCount]));
  useDismiss(panel, close, anchor);
  useEffect(() => panel.current!.focus({ preventScroll: true }), []);

  return (
    <Floating anchor={anchor} prefersBelow>
      <div ref={panel} className="answer-list" role="dialog" aria-label="Replies" tabIndex={-1}>
        <h2>
          {countReplies(answerCount)} to <Writer of={message} />
        </h2>
        {answers.status === "loading" && <p className="quiet">Loading…</p>}
        {answers.status === "failed" && <p className="quiet">The replies didn’t load. Close this and try again.</p>}
        {answers.status === "ready" && answerCount > MESSAGE_PAGE && <p className="quiet">Showing the newest {MESSAGE_PAGE}.</p>}
        {answers.status === "ready" && (
          <ul>
            {answers.data.map((answer) => (
              <li key={answer.id}>
                <button
                  onClick={() => {
                    close();
                    goTo(answer);
                  }}
                >
                  <Avatar name={answer.author} agent={answer.agent} />
                  <span>
                    <strong>{answer.agent ?? <Name of={answer.author} />}</strong>{" "}
                    <time className="quiet" dateTime={answer.createdAt} title={formatMoment(answer.createdAt)}>
                      {formatTime(answer.createdAt)}
                    </time>
                  </span>
                  <span className="answer-start">{plainText(answer.body)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Floating>
  );
}
