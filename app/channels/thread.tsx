import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { agentsIn } from "../_lib/agents.ts";
import { arrangeThread, lastEditable, selectMessages } from "../_lib/chat.ts";
import type { Message } from "../../src/message.ts";
import { Chevron } from "../_ui/chevron.tsx";
import { ThreadDecisionState } from "../_ui/decision-state.tsx";
import { Icon } from "../_ui/icon.tsx";
import { ThreadKnownIssueState } from "../_ui/known-issue-state.tsx";
import Link from "../_ui/link.tsx";
import { AgentHint } from "./agent-hint.tsx";
import { LoadingMessages } from "../_ui/loading.tsx";
import { Composer, draftKeyOf } from "./composer.tsx";
import { type GoTo, MessageItem } from "./message-item.tsx";
import { MessageLog } from "./message-log.tsx";
import { MissingPane } from "./missing-pane.tsx";
import { QuoteButton } from "./quote-button.tsx";
import { useAnswering } from "./use-answering.ts";
import { type Chat, type Conversation, useThread } from "./use-chat.ts";
import { type Target, useTarget } from "./use-target.ts";

type Props = { id: number; conversation: Conversation; chat: Chat; viewer: string; target: Target | null; goTo: GoTo };

export function Thread({ id, conversation, chat, viewer, target, goTo }: Props) {
  const { channel, messages, readThrough } = conversation;
  const thread = useThread(channel, id, chat.receive);
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const pane = useRef<HTMLElement>(null);
  const start = messages.get(id);
  const channelHref = `/channels/${channel}`;
  const source = new URLSearchParams({ channel, thread: `${id}` });

  const entries = useMemo(
    () => (start ? arrangeThread(start, selectMessages(messages, id, thread.oldestId ?? 0), viewer, readThrough) : []),
    [start, messages, id, thread.oldestId, viewer, readThrough],
  );

  const [editingId, setEditingId] = useState<number | null>(null);
  const editing = { id: editingId, set: setEditingId };

  useEffect(() => heading.current?.focus(), []);

  const answering = useAnswering(draftKeyOf(channel, id), messages);
  // The message that started the thread is always there.
  useTarget(target?.id === id ? null : target, thread.oldestId, thread.loadEarlier, ({ reached }) => reached());

  return (
    <aside
      ref={pane}
      className="pane chat-thread"
      aria-label="Thread"
      onKeyDown={(event) => event.key === "Escape" && router.push(channelHref)}
    >
      <header className="pane-header">
        <Link className="icon-button pane-back" href={channelHref} aria-label={`Back to ${channel}`}>
          <Chevron direction="left" />
        </Link>
        <h2 ref={heading} tabIndex={-1}>
          Thread
        </h2>
        {start && !start.deletedAt && (
          <>
            <Link
              className="icon-button pane-end"
              href={`/known-issues/new?${source}`}
              aria-label="Add a known issue from this thread"
              title="Add a known issue from this thread"
            >
              <Icon name="known-issue" />
            </Link>
            <Link
              className="icon-button pane-end"
              href={`/decisions/new?${source}`}
              aria-label="Propose a decision from this thread"
              title="Propose a decision from this thread"
            >
              <Icon name="decision" />
            </Link>
          </>
        )}
        <Link className="icon-button pane-close pane-end" href={channelHref} aria-label="Close thread">
          <Icon name="close" />
        </Link>
      </header>
      {start && start.decisions.length + start.knownIssues.length > 0 && <Outcomes start={start} />}
      {thread.problem && (
        <MissingPane href={channelHref}>
          {thread.problem === "not-found" ? "There’s no thread here." : "This thread didn’t load."}
        </MissingPane>
      )}
      {!thread.problem && thread.oldestId === null && (
        <LoadingMessages />
      )}
      {!thread.problem && thread.oldestId !== null && start && (
        <>
          <MessageLog
            label="Replies"
            newestId={entries.at(-1)?.message.id ?? 0}
            oldestId={thread.oldestId}
            loadEarlier={thread.loadEarlier}
            top={
              <>
                <MessageItem
                  entry={{ message: start, startsDay: false, startsNew: false, isGrouped: false, showsAnswers: false }}
                  viewer={viewer}
                  chat={chat}
                  editing={editing}
                  target={target}
                  goTo={goTo}
                  answer={answering.choose}
                  isInThread
                />
                <p className="rule">{countReplies(start.replyCount)}</p>
              </>
            }
          >
            {entries.map((entry) => (
              <MessageItem
                key={entry.message.id}
                entry={entry}
                viewer={viewer}
                chat={chat}
                editing={editing}
                target={target}
                goTo={goTo}
                answer={answering.choose}
                isInThread
              />
            ))}
          </MessageLog>
          <QuoteButton pane={pane} messages={messages} quote={answering.choose} />
          <AgentHint
            agents={agentsIn([start, ...entries.map(({ message }) => message)])}
            viewer={viewer}
            channel={channel}
            thread={id}
          />
          <Composer
            channel={channel}
            thread={id}
            label="Reply"
            answering={answering}
            send={(body, answers, images) => chat.post(channel, body, { thread: id, ...answers }, images)}
            editLast={() => editing.set(lastEditable(entries.map((entry) => entry.message), viewer)?.id ?? null)}
          />
        </>
      )}
    </aside>
  );
}

/** Stays above the replies, so that nobody has to read a long thread to learn what came of it. */
function Outcomes({ start: { decisions, knownIssues } }: { start: Message }) {
  return (
    <ul className="thread-outcomes" aria-label="What came of this thread">
      {decisions.map((decision) => (
        <li key={`decision-${decision.id}`}>
          <Link className="thread-outcome" href={`/decisions/${decision.id}`}>
            <ThreadDecisionState decision={decision} />
            <strong>{decision.outcome}</strong>
            <Chevron direction="right" />
          </Link>
        </li>
      ))}
      {knownIssues.map((knownIssue) => (
        <li key={`known-issue-${knownIssue.id}`}>
          <Link className="thread-outcome" href={`/known-issues/${knownIssue.id}`}>
            <ThreadKnownIssueState knownIssue={knownIssue} />
            <strong>{knownIssue.problem}</strong>
            <Chevron direction="right" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function countReplies(count: number): string {
  if (count === 0) return "No replies yet";
  return count === 1 ? "1 reply" : `${count} replies`;
}
