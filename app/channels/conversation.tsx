import { useMemo, useState } from "react";
import { arrange, lastEditable, selectMessages } from "../_lib/chat.ts";
import { Chevron } from "../_ui/chevron.tsx";
import Link from "../_ui/link.tsx";
import { LoadingMessages } from "../_ui/loading.tsx";
import { PageTitle } from "../_ui/page-title.tsx";
import { Composer } from "./composer.tsx";
import { MessageItem, type Target } from "./message-item.tsx";
import { MessageLog } from "./message-log.tsx";
import { MissingPane } from "./missing-pane.tsx";
import { Pins } from "./pins.tsx";
import type { Chat, Conversation as Loaded } from "./use-chat.ts";

type Props = { channel: string; conversation: Loaded | null; chat: Chat; viewer: string; target: Target | null; openFinder: () => void };

export function Conversation({ channel, conversation, chat, viewer, target, openFinder }: Props) {
  const entries = useMemo(
    () =>
      conversation
        ? arrange(selectMessages(conversation.messages, null, conversation.oldestId), viewer, conversation.readThrough)
        : [],
    [conversation, viewer],
  );
  const [editingId, setEditingId] = useState<number | null>(null);
  const editing = { id: editingId, set: setEditingId };
  return (
    <main className="pane chat-main">
      <PageTitle>{`#${channel}`}</PageTitle>
      <header className="pane-header">
        <Link className="icon-button pane-back" href="/channels" aria-label="All channels">
          <Chevron direction="left" />
        </Link>
        <h1>
          <span aria-hidden="true"># </span>
          {channel}
        </h1>
        {conversation && (
          <button
            className="icon-button pane-end"
            aria-label={`Find in ${channel}`}
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+F Meta+F"
            title="Find in this channel (Ctrl+F, or ⌘F on a Mac)"
            onClick={openFinder}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M13 13l4 4" />
            </svg>
          </button>
        )}
        {conversation && <Pins channel={channel} viewer={viewer} />}
      </header>
      {!conversation && chat.problem === "not-found" && (
        <MissingPane href="/channels">There’s no channel with this name.</MissingPane>
      )}
      {!conversation && !chat.problem && <LoadingMessages />}
      {!conversation && chat.problem && chat.problem !== "not-found" && (
        <p className="pane-empty quiet" role="status">
          This channel didn’t load. Trying again…
        </p>
      )}
      {conversation && (
        <>
          <MessageLog
            label={`Messages in ${channel}`}
            newestId={entries.at(-1)?.message.id ?? 0}
            oldestId={conversation.oldestId}
            loadEarlier={(before) => chat.loadEarlier(channel, before)}
          >
            {entries.length === 0 && <EmptyChannel channel={channel} />}
            {entries.map((entry) => (
              <MessageItem
                key={entry.message.id}
                entry={entry}
                viewer={viewer}
                chat={chat}
                editing={editing}
                target={target}
              />
            ))}
          </MessageLog>
          <ConnectionNotice problem={chat.problem} />
          <Composer
            draftKey={channel}
            label={`Message #${channel}`}
            send={(body) => chat.post(channel, body)}
            editLast={() => editing.set(lastEditable(entries.map((entry) => entry.message), viewer)?.id ?? null)}
          />
        </>
      )}
    </main>
  );
}

function EmptyChannel({ channel }: { channel: string }) {
  return (
    <div className="empty-channel">
      <h2>No messages yet</h2>
      <p className="quiet">Write the first one, or tell your agent:</p>
      <p className="say">Say hello in #{channel}</p>
    </div>
  );
}

function ConnectionNotice({ problem }: { problem: Chat["problem"] }) {
  if (!problem) return null;
  if (problem === "unavailable") {
    return (
      <p className="connection" role="status">
        Can’t reach Shed. Trying again…
      </p>
    );
  }
  return (
    <p className="connection" role="alert">
      You’re signed out.{" "}
      <button className="link-button" onClick={() => location.reload()}>
        Sign in again
      </button>
    </p>
  );
}
