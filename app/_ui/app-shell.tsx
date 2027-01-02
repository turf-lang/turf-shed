"use client";

import { useParams, usePathname, useRouter } from "next/navigation";
import { type MouseEvent, type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getJson } from "../_lib/api.ts";
import { type ChannelNames, findChannel } from "../_lib/channels.ts";
import { messagePath } from "../_lib/chat.ts";
import { lastChannel } from "../_lib/last-channel.ts";
import { live } from "../_lib/live.ts";
import { moveUnsent } from "../_lib/unsent.ts";
import { useDraftCount } from "../_lib/use-draft-count.ts";
import { useApi } from "../_lib/use-api.ts";
import { device } from "../_lib/use-device.ts";
import { useInUse } from "../_lib/use-in-use.ts";
import { readPreferences } from "../_lib/preferences.ts";
import { savePreferences, usePreferences } from "../_lib/use-preferences.ts";
import { waitingImages } from "../_lib/waiting-images.ts";
import { ChannelFinder } from "../channels/channel-finder.tsx";
import { Conversation } from "../channels/conversation.tsx";
import type { GoTo } from "../channels/message-item.tsx";
import { Thread } from "../channels/thread.tsx";
import { useChat } from "../channels/use-chat.ts";
import type { Target } from "../channels/use-target.ts";
import { CrashGuard } from "./crash.tsx";
import { ContextMenuProvider, copyLink, type MenuItem, usePageMenu } from "./context-menu.tsx";
import { Icon } from "./icon.tsx";
import { LeakBoxProvider, useLeakBox } from "./leak-box.tsx";
import { LoadResult } from "./load-result.tsx";
import { LoadingMessages } from "./loading.tsx";
import { MessageLink } from "./message-link.tsx";
import { PageFrame } from "./page-frame.tsx";
import { PageTitle, UnreadContext } from "./page-title.tsx";
import { PeopleProvider, usePeople } from "./people.tsx";
import { RenameChannel } from "./rename-channel.tsx";
import { Settings, type SettingsSection } from "./settings.tsx";
import { Sidebar } from "./sidebar.tsx";
import { Switcher } from "./switcher.tsx";
import { useSwipeScreens } from "./use-swipe-screens.ts";
import { ViewerContext } from "./viewer.tsx";

const SECTIONS = ["for-you", "handoffs", "decisions", "known-issues", "updates"] as const;
const SECTION_TITLES = {
  "for-you": "For you",
  handoffs: "Handoffs",
  decisions: "Decisions",
  "known-issues": "Known issues",
  updates: "Updates",
};

const loadMe = (signal: AbortSignal) => getJson<{ name: string }>("/me", signal);

/** Stays in place between all pages, so the sidebar and the messages already loaded are kept. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ContextMenuProvider>
      <PeopleProvider>
        <LeakBoxProvider>
          <Shell>{children}</Shell>
        </LeakBoxProvider>
      </PeopleProvider>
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
  const { channels, conversation, problem, refresh: refreshChat } = chat;
  const { count: toReview, reload: reloadDrafts } = useDraftCount();
  const viewer = me.status === "ready" ? me.data.name : null;
  const section = SECTIONS.find((name) => pathname.startsWith(`/${name}`)) ?? null;
  const channelNames = JSON.stringify(channels?.map(({ name, earlierNames }) => ({ name, earlierNames })) ?? []);
  const settings = useRef<HTMLDialogElement>(null);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  const openSettings = useCallback((name: SettingsSection | null = null) => {
    setSettingsSection(name);
    settings.current?.showModal();
    void device.load();
  }, []);
  // The list is loaded again with every change, and the pages only need to know when a name changes.
  const viewerContext = useMemo(
    () => ({
      name: viewer,
      isLoading: me.status === "loading",
      channels: JSON.parse(channelNames) as ChannelNames[],
      refresh() {
        refreshChat();
        reloadDrafts();
      },
      openSettings,
    }),
    [viewer, me.status, channelNames, refreshChat, reloadDrafts, openSettings],
  );

  const channelsProblem = problem !== "not-found" && !channels ? problem : null;
  const failure = isChat ? (me.status === "failed" ? me.reason : channelsProblem) : null;

  const { isLoaded: arePeopleLoaded } = usePeople();
  const current = channels ? findChannel(channels, channel)?.name : undefined;
  // The address holds a name that the channel had before.
  const isRenamed = current !== undefined && current !== channel;
  const isReady = viewer !== null && channels !== null && arePeopleLoaded && !isRenamed;
  const last = isChat && isReady && channel === null ? lastChannel() : null;
  // Stays in place between a channel and the list, so that a swipe finds it as it was left.
  const shown = channel ?? findChannel(channels ?? [], last)?.name ?? null;
  const chatView = channel === null ? "channels" : threadId === null ? "channel" : "thread";

  const isRefused = problem === "signed-out" || problem === "not-linked";
  useEffect(() => {
    if (isRefused) return;
    live.start();
    return live.stop;
  }, [isRefused]);

  useInUse();
  const router = useRouter();
  useEffect(() => {
    for (const { name, earlierNames } of JSON.parse(channelNames) as ChannelNames[]) {
      for (const earlier of earlierNames) {
        moveUnsent(earlier, name);
        waitingImages.move(earlier, name);
      }
    }
  }, [channelNames]);
  useEffect(() => {
    if (isRenamed) router.replace(`/channels/${current}${threadId === null ? "" : `/${threadId}`}${location.search}`);
  }, [isRenamed, current, threadId, router]);
  const openMenu = usePageMenu();
  const openLeakBox = useLeakBox();
  const shell = useRef<HTMLDivElement>(null);
  const swipe = useSwipeScreens(shell, () => shown !== null && router.push(`/channels/${encodeURIComponent(shown)}`));
  const [isAdding, setIsAdding] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [isFinding, setIsFinding] = useState(false);
  const [isFindingHere, setIsFindingHere] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const canFindHere = isReady && conversation !== null;
  const isHidden = usePreferences().sidebar === "hidden";
  const unread = channels?.filter((item) => item.unread) ?? [];

  useEffect(() => {
    // On a Mac, Ctrl+B and Ctrl+K edit text.
    const isMac = /Mac/.test(navigator.platform);
    function onKeyDown(event: KeyboardEvent) {
      const isModified = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      const key = event.key.toLowerCase();
      if (!isModified || event.altKey || !(event.shiftKey ? ["p"] : ["b", "k", "f"]).includes(key)) return;
      const isBusy = document.querySelector("dialog[open], .menu") !== null;
      // Pressed again in the open box, or away from a channel, it is the browser's own.
      if (key === "f" && (isBusy || !canFindHere)) return;
      event.preventDefault();
      if (event.repeat) return;
      if (key === "p" && settings.current?.open) return settings.current.close();
      if (isBusy) return;
      if (key === "p") openSettings();
      else if (key === "b") toggleSidebar();
      else if (key === "f") setIsFindingHere(true);
      else setIsFinding(true);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [canFindHere, openSettings]);

  const showMessage = useCallback(
    (id: number, thread: number | null) => setTarget({ id, thread, reached: () => setTarget(null) }),
    [],
  );
  const openNamed = useCallback((id: number) => showMessage(id, threadId), [showMessage, threadId]);

  const goTo: GoTo = (message) => {
    // On a narrow screen an open thread covers the channel.
    const isHere = message.threadId === threadId || (message.threadId === null && !isNarrow());
    if (isHere && message.channel === channel) showMessage(message.id, message.threadId);
    else router.push(messagePath(message));
  };

  function addChannel() {
    savePreferences({ sidebar: "shown" });
    setIsAdding(true);
    if (isNarrow()) router.push("/channels");
  }

  function openPageMenu(event: MouseEvent<HTMLElement>) {
    const place = isChat ? (channel === null ? "Shed" : `# ${channel}`) : SECTION_TITLES[section ?? "handoffs"];
    const items: (MenuItem | false)[] = [
      { label: "Copy link to this page", shortcut: "l", icon: "link", run: () => copyLink(pathname), done: "Link copied" },
      { label: "Remove a leaked key", shortcut: "k", icon: "key", run: openLeakBox },
      unread.length > 0 && {
        label: "Mark all as read",
        shortcut: "m",
        icon: "check",
        run: async () => void (await Promise.all(unread.map(chat.markChannelRead))),
      },
      { label: "Find…", shortcut: "f", icon: "search", run: () => setIsFinding(true) },
      channels !== null && { label: "New channel", shortcut: "n", icon: "plus", run: addChannel },
      !isChat && { label: "Go to channels", shortcut: "c", icon: "thread", run: () => router.push("/") },
      section !== "for-you" && {
        label: "Go to For you",
        shortcut: "y",
        icon: "for-you",
        run: () => router.push("/for-you"),
      },
      section !== "handoffs" && {
        label: "Go to handoffs",
        shortcut: "h",
        icon: "handoff",
        run: () => router.push("/handoffs"),
      },
      section !== "decisions" && {
        label: "Go to decisions",
        shortcut: "d",
        icon: "decision",
        run: () => router.push("/decisions"),
      },
      section !== "known-issues" && {
        label: "Go to known issues",
        shortcut: "i",
        icon: "known-issue",
        run: () => router.push("/known-issues"),
      },
      section !== "updates" && { label: "Go to updates", shortcut: "u", icon: "update", run: () => router.push("/updates") },
      !isNarrow() && {
        label: isHidden ? "Show sidebar" : "Hide sidebar",
        shortcut: "b",
        icon: "sidebar",
        run: toggleSidebar,
        startsGroup: true,
      },
      { label: "Settings", shortcut: "s", icon: "settings", run: () => openSettings() },
    ];
    openMenu(event, {
      label: "This page",
      header: <strong className="clipped">{place}</strong>,
      items: items.filter((item) => item !== false),
    });
  }

  const hasHiddenUnread = isHidden && unread.length > 0;
  const toggleLabel = isHidden ? "Show sidebar" : "Hide sidebar";
  return (
    <UnreadContext value={unread.length}>
      <div
        ref={shell}
        className="shell"
        data-view={isChat && !failure ? chatView : "page"}
        onContextMenu={openPageMenu}
        {...swipe}
      >
        <button
          className="icon-button sidebar-toggle"
          aria-label={hasHiddenUnread ? `${toggleLabel}, unread messages` : toggleLabel}
          aria-expanded={!isHidden}
          aria-keyshortcuts="Control+B Meta+B"
          title={`${toggleLabel} (Ctrl+B, or ⌘B on a Mac)`}
          onClick={toggleSidebar}
        >
          <Icon name="sidebar" />
          {hasHiddenUnread && <span className="toggle-unread" />}
        </button>
        <Sidebar
          channels={channels}
          toReview={toReview}
          toDecide={chat.toDecide}
          newUpdates={chat.newUpdates}
          open={channel}
          viewer={viewer}
          section={section}
          markRead={chat.markChannelRead}
          rename={setRenaming}
          isAdding={isAdding}
          setIsAdding={setIsAdding}
          openSettings={() => openSettings()}
          openSwitcher={() => setIsFinding(true)}
        />
        {failure && (
          <PageFrame title="Channels">
            <LoadResult result={{ status: "failed", reason: failure }}>{() => null}</LoadResult>
          </PageFrame>
        )}
        {isChat && !failure && !isReady && (
          <main className="pane chat-main">
            <PageTitle />
            <div className="pane-header" />
            <LoadingMessages />
          </main>
        )}
        {isChat && isReady && channel === null && (
          <main className="pane chat-main pane-empty">
            <PageTitle />
            <p className="quiet">Choose a channel to start reading.</p>
          </main>
        )}
        {isReady && shown !== null && (
          <CrashGuard key={shown} className="chat-main" title={`#${shown}`}>
            <Conversation
              channel={shown}
              conversation={chat.loadedOf(shown)}
              isPeek={channel === null}
              chat={chat}
              viewer={viewer}
              target={target?.thread === null ? target : null}
              goTo={goTo}
              openFinder={() => setIsFindingHere(true)}
              rename={() => setRenaming(shown)}
            />
          </CrashGuard>
        )}
        {isReady && conversation && threadId !== null && (
          <CrashGuard key={`${channel}/${threadId}`} className="chat-thread" title="Thread">
            <Thread
              id={threadId}
              conversation={conversation}
              chat={chat}
              viewer={viewer}
              target={target?.thread === threadId ? target : null}
              goTo={goTo}
            />
          </CrashGuard>
        )}
        <Suspense>
          <MessageLink open={openNamed} />
        </Suspense>
        <ViewerContext value={viewerContext}>{children}</ViewerContext>
      </div>
      <Settings dialog={settings} viewer={viewer} section={settingsSection} open={setSettingsSection} />
      {renaming !== null && <RenameChannel channel={renaming} refresh={refreshChat} close={() => setRenaming(null)} />}
      {isFindingHere && conversation && (
        <ChannelFinder conversation={conversation} go={goTo} close={() => setIsFindingHere(false)} />
      )}
      {isFinding && <Switcher channels={channels ?? []} close={() => setIsFinding(false)} />}
    </UnreadContext>
  );
}

function toggleSidebar() {
  savePreferences({ sidebar: readPreferences().sidebar === "hidden" ? "shown" : "hidden" });
}

/** On a narrow screen the sidebar is a page of its own, so it cannot be hidden. */
function isNarrow(): boolean {
  return matchMedia("(max-width: 760px)").matches;
}
