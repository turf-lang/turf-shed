"use client";

import { useParams, usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { getJson } from "../_lib/api.ts";
import { useApi } from "../_lib/use-api.ts";
import { Conversation } from "../channels/conversation.tsx";
import { Thread } from "../channels/thread.tsx";
import { useChat } from "../channels/use-chat.ts";
import { ContextMenuProvider } from "./context-menu.tsx";
import { LoadResult } from "./load-result.tsx";
import { PageFrame } from "./page-frame.tsx";
import { Sidebar } from "./sidebar.tsx";

const loadMe = (signal: AbortSignal) => getJson<{ name: string }>("/me", signal);

/** Stays in place between all pages, so the sidebar and the messages already loaded are kept. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { path = [] } = useParams<{ path?: string[] }>();
  const isChat = pathname === "/" || /^\/channels(\/|$)/.test(pathname);
  const channel = isChat && path[0] !== undefined ? decodeURIComponent(path[0]) : null;
  const threadId = isChat && /^\d+$/.test(path[1] ?? "") ? Number(path[1]) : null;

  const me = useApi(loadMe);
  const chat = useChat(channel);
  const { channels, conversation, problem } = chat;
  const viewer = me.status === "ready" ? me.data.name : null;

  const channelsProblem = problem !== "not-found" && !channels ? problem : null;
  const failure = isChat ? (me.status === "failed" ? me.reason : channelsProblem) : null;

  const isReady = viewer !== null && channels !== null;
  const chatView = channel === null ? "channels" : threadId === null ? "channel" : "thread";
  return (
    <ContextMenuProvider>
      <div className="shell" data-view={isChat && !failure ? chatView : "page"}>
        <Sidebar
          channels={channels}
          open={channel}
          viewer={viewer}
          isInHandoffs={pathname.startsWith("/handoffs")}
          markRead={chat.markChannelRead}
        />
        {failure && (
          <PageFrame title="Channels">
            <LoadResult result={{ status: "failed", reason: failure }}>{() => null}</LoadResult>
          </PageFrame>
        )}
        {isChat && !failure && !isReady && (
          <main className="pane chat-main pane-empty">
            <title>Shed</title>
            <p className="loading quiet" role="status">
              Loading
            </p>
          </main>
        )}
        {isChat && isReady && channel === null && (
          <main className="pane chat-main pane-empty">
            <title>Shed</title>
            <p className="quiet">Choose a channel to start reading.</p>
          </main>
        )}
        {isReady && channel !== null && (
          <Conversation key={channel} channel={channel} conversation={conversation} chat={chat} viewer={viewer} />
        )}
        {isReady && conversation && threadId !== null && (
          <Thread key={threadId} id={threadId} conversation={conversation} chat={chat} viewer={viewer} />
        )}
        {children}
      </div>
    </ContextMenuProvider>
  );
}
