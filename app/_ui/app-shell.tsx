"use client";

import { useParams, usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { getJson } from "../_lib/api.ts";
import { useApi } from "../_lib/use-api.ts";
import { readPreferences, savePreferences, usePreferences } from "../_lib/use-preferences.ts";
import { Conversation } from "../channels/conversation.tsx";
import { Thread } from "../channels/thread.tsx";
import { useChat } from "../channels/use-chat.ts";
import { ContextMenuProvider } from "./context-menu.tsx";
import { LoadResult } from "./load-result.tsx";
import { PageFrame } from "./page-frame.tsx";
import { Settings } from "./settings.tsx";
import { Sidebar } from "./sidebar.tsx";

const loadMe = (signal: AbortSignal) => getJson<{ name: string }>("/me", signal);

/** Stays in place between all pages, so the sidebar and the messages already loaded are kept. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ContextMenuProvider>
      <Shell>{children}</Shell>
    </ContextMenuProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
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

  const settings = useRef<HTMLDialogElement>(null);
  const [isAdding, setIsAdding] = useState(false);
  const isHidden = usePreferences().sidebar === "hidden";
  const unread = channels?.filter((item) => item.unread) ?? [];

  useEffect(() => {
    // On a Mac, Ctrl+B moves the cursor in a text field.
    const isMac = /Mac/.test(navigator.platform);
    function onKeyDown(event: KeyboardEvent) {
      const isModified = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      if (!isModified || event.shiftKey || event.altKey || event.key.toLowerCase() !== "b") return;
      event.preventDefault();
      if (!event.repeat) toggleSidebar();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const hasHiddenUnread = isHidden && unread.length > 0;
  const toggleLabel = isHidden ? "Show sidebar" : "Hide sidebar";
  return (
    <>
      <div className="shell" data-view={isChat && !failure ? chatView : "page"}>
        <button
          className="icon-button sidebar-toggle"
          aria-label={hasHiddenUnread ? `${toggleLabel}, unread messages` : toggleLabel}
          aria-expanded={!isHidden}
          aria-keyshortcuts="Control+B Meta+B"
          title={`${toggleLabel} (Ctrl+B, or ⌘B on a Mac)`}
          onClick={toggleSidebar}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3.5 4h13v12h-13zM8 4v12" />
          </svg>
          {hasHiddenUnread && <span className="toggle-unread" />}
        </button>
        <Sidebar
          channels={channels}
          open={channel}
          viewer={viewer}
          isInHandoffs={pathname.startsWith("/handoffs")}
          markRead={chat.markChannelRead}
          isAdding={isAdding}
          setIsAdding={setIsAdding}
          openSettings={() => settings.current?.showModal()}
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
      <Settings dialog={settings} />
    </>
  );
}

function toggleSidebar() {
  savePreferences({ sidebar: readPreferences().sidebar === "hidden" ? "shown" : "hidden" });
}
