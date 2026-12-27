import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { arrangeThread, lastEditable, selectMessages } from "../_lib/chat.ts";
import type { Message } from "../../src/message.ts";
import { Chevron } from "../_ui/chevron.tsx";
import { DecisionState } from "../_ui/decision-state.tsx";
import { ThreadKnownIssueState } from "../_ui/known-issue-state.tsx";
import Link from "../_ui/link.tsx";
import { AgentHint } from "./agent-hint.tsx";
import { LoadingMessages } from "../_ui/loading.tsx";
import { Composer } from "./composer.tsx";
import { MessageItem, type Target } from "./message-item.tsx";
import { MessageLog } from "./message-log.tsx";
import { MissingPane } from "./missing-pane.tsx";
import { type Chat, type Conversation, useThread } from "./use-chat.ts";

type Props = { id: number; conversation: Conversation; chat: Chat; viewer: string; target: Target | null };

export function Thread({ id, conversation, chat, viewer, target }: Props) {
  const { channel, messages, readThrough } = conversation;
  const thread = useThread(channel, id, chat.receive);
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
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

  // The chosen reply can be further back than the part that has loaded.
  const { oldestId, loadEarlier } = thread;
  const isFurtherBack = target !== null && target.id !== id && oldestId !== null && target.id < oldestId;
  useEffect(() => {
    if (isFurtherBack) loadEarlier(oldestId!).catch(target!.reached);
  }, [isFurtherBack, oldestId, loadEarlier, target]);

  return (
    <aside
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
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M10 6.5v4.3M10 13.4v.1" />
              </svg>
            </Link>
            <Link
              className="icon-button pane-end"
              href={`/decisions/new?${source}`}
              aria-label="Propose a decision from this thread"
              title="Propose a decision from this thread"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 4h12v12H4zM7 10.2l2.2 2.2L13.2 8" />
              </svg>
            </Link>
          </>
        )}
        <Link className="icon-button pane-close pane-end" href={channelHref} aria-label="Close thread">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M5 5l10 10M15 5 5 15" />
          </svg>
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
                  entry={{ message: start, startsDay: false, startsNew: false, isGrouped: false }}
                  viewer={viewer}
                  chat={chat}
                  editing={editing}
                  target={target}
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
                isInThread
              />
            ))}
          </MessageLog>
          {start.agent !== null && <AgentHint agent={start.agent} channel={channel} thread={id} />}
          <Composer
            draftKey={`${channel}/${id}`}
            label="Reply"
            send={(body) => chat.post(channel, body, id)}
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
      {decisions.map(({ id, outcome, state }) => (
        <li key={`decision-${id}`}>
          <Link className="thread-outcome" href={`/decisions/${id}`}>
            <DecisionState state={state} />
            <strong>{outcome}</strong>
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
