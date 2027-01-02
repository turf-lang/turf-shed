import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { arrange, lastEditable, selectMessages } from "../_lib/chat.ts";
import { Chevron } from "../_ui/chevron.tsx";
import { Icon } from "../_ui/icon.tsx";
import Link from "../_ui/link.tsx";
import { LoadingMessages } from "../_ui/loading.tsx";
import { PageTitle } from "../_ui/page-title.tsx";
import { AgentHint } from "./agent-hint.tsx";
import { ChannelTitle } from "./channel-title.tsx";
import { Composer, draftKeyOf } from "./composer.tsx";
import { type GoTo, MessageItem } from "./message-item.tsx";
import { MessageLog } from "./message-log.tsx";
import { MissingPane } from "./missing-pane.tsx";
import { Pins } from "./pins.tsx";
import { QuoteButton } from "./quote-button.tsx";
import { useAnswering } from "./use-answering.ts";
import type { Chat, Conversation as Loaded } from "./use-chat.ts";
import { type Target, useTarget } from "./use-target.ts";

type Props = {
  channel: string;
  conversation: Loaded | null;
  chat: Chat;
  viewer: string;
  target: Target | null;
  goTo: GoTo;
  openFinder: () => void;
  rename: () => void;
  /** Hidden behind the list of channels, until a swipe brings it back. */
  isPeek: boolean;
};

export function Conversation({ channel, conversation, chat, viewer, target, goTo, openFinder, rename, isPeek }: Props) {
  const entries = useMemo(
    () =>
      conversation
        ? arrange(selectMessages(conversation.messages, null, conversation.oldestId), viewer, conversation.readThrough)
        : [],
    [conversation, viewer],
  );
  const [editingId, setEditingId] = useState<number | null>(null);
  const editing = { id: editingId, set: setEditingId };
  const answering = useAnswering(draftKeyOf(channel), conversation?.messages);
  const router = useRouter();
  const pane = useRef<HTMLElement>(null);
  useTarget(
    target,
    conversation?.oldestId ?? null,
    (before) => chat.loadEarlier(channel, before),
    ({ id, reached }) => {
      reached();
      // Its thread can show it without everything in between.
      router.push(`/channels/${encodeURIComponent(channel)}/${id}`);
    },
  );
  return (
    <main ref={pane} className="pane chat-main" data-peek={isPeek || undefined}>
      {!isPeek && <PageTitle>{`#${channel}`}</PageTitle>}
      <header className="pane-header">
        <Link className="icon-button pane-back" href="/channels" aria-label="All channels">
          <Chevron direction="left" />
        </Link>
        <ChannelTitle channel={channel} rename={rename} />
        {conversation && (
          <button
            className="icon-button pane-end"
            aria-label={`Find in ${channel}`}
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+F Meta+F"
            title="Find in this channel (Ctrl+F, or ⌘F on a Mac)"
            onClick={openFinder}
          >
            <Icon name="search" />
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
                goTo={goTo}
                answer={answering.choose}
              />
            ))}
          </MessageLog>
          <QuoteButton pane={pane} messages={conversation.messages} quote={answering.choose} />
          <ConnectionNotice problem={chat.problem} />
          {answering.to?.agent && (
            <AgentHint
              agents={[{ name: answering.to.agent, owner: answering.to.author }]}
              viewer={viewer}
              channel={channel}
              thread={null}
            />
          )}
          <Composer
            channel={channel}
            label={answering.to ? `Reply in #${channel}` : `Message #${channel}`}
            answering={answering}
            send={(body, answers, images) => chat.post(channel, body, answers, images)}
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
