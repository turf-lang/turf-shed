"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { getJson } from "../_lib/api.ts";
import { useApi } from "../_lib/use-api.ts";
import { LoadResult } from "../_ui/load-result.tsx";
import { Conversation } from "./conversation.tsx";
import { Sidebar } from "./sidebar.tsx";
import { Thread } from "./thread.tsx";
import { useChat } from "./use-chat.ts";

const loadMe = (signal: AbortSignal) => getJson<{ name: string }>("/me", signal);

export function ChatShell() {
  const { path = [] } = useParams<{ path?: string[] }>();
  const channel = path[0] === undefined ? null : decodeURIComponent(path[0]);
  const threadId = /^\d+$/.test(path[1] ?? "") ? Number(path[1]) : null;

  const me = useApi(loadMe);
  const chat = useChat(channel);
  const { channels, conversation, problem } = chat;

  if (me.status === "failed") return <Failure reason={me.reason} />;
  if (problem && problem !== "not-found" && !channels) return <Failure reason={problem} />;
  if (me.status === "loading" || !channels) {
    return (
      <p className="chat-loading quiet" role="status">
        <title>Shed</title>
        Loading
      </p>
    );
  }

  const viewer = me.data.name;
  const view = channel === null ? "channels" : threadId === null ? "channel" : "thread";
  return (
    <div className="chat" data-view={view}>
      <Sidebar channels={channels} open={channel} viewer={viewer} />
      {channel === null && (
        <main className="pane chat-main pane-empty">
          <title>Shed</title>
          <p className="quiet">Choose a channel to start reading.</p>
        </main>
      )}
      {channel !== null && (
        <Conversation key={channel} channel={channel} conversation={conversation} chat={chat} viewer={viewer} />
      )}
      {conversation && threadId !== null && (
        <Thread key={threadId} id={threadId} conversation={conversation} chat={chat} viewer={viewer} />
      )}
    </div>
  );
}

function Failure({ reason }: { reason: "signed-out" | "not-linked" | "not-found" | "unavailable" }) {
  return (
    <main className="column">
      <LoadResult result={{ status: "failed", reason }}>{() => null}</LoadResult>
    </main>
  );
}

export function MissingPane({ children, href }: { children: string; href: string }) {
  return (
    <div className="pane-empty">
      <p className="quiet">{children}</p>
      <Link className="button" href={href}>
        Go back
      </Link>
    </div>
  );
}
