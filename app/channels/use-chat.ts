import { useCallback, useEffect, useRef, useState } from "react";
import { type Channel, type Message, MESSAGE_PAGE, type ReactionKind } from "../../src/message.ts";
import type { Topic } from "../../src/signal.ts";
import { deleteMessage, editMessage, getJson, markRead, type Place, postImages, postMessage, setPinned, setReaction } from "../_lib/api.ts";
import { listenForActivity } from "../_lib/activity.ts";
import { isQuiet, type Messages, mergeMessages, newestId, newsDelay, pollDelay } from "../_lib/chat.ts";
import type { SmallImage } from "../_lib/images.ts";
import { rememberChannel } from "../_lib/last-channel.ts";
import { live } from "../_lib/live.ts";
import { type FailureReason, failureReason } from "../_lib/use-api.ts";

type Page = { messages: Message[]; cursor: number };
type SidebarData = { channels: Channel[]; toDecide: number; newUpdates: number };

export type Conversation = {
  channel: string;
  messages: Messages;
  /** Where the loaded stretch of the channel begins, or 0 when all of it is loaded. */
  oldestId: number;
  /** The last message seen before the ones to mark as new. */
  readThrough: number;
  /** Where to ask for later changes from. */
  cursor: number;
};

export type Chat = ReturnType<typeof useChat>;

/** Keeps the channel list current, and the open channel's messages when there is one. */
export function useChat(channel: string | null) {
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [toDecide, setToDecide] = useState(0);
  const [newUpdates, setNewUpdates] = useState(0);
  const refreshNow = useRef(() => {});
  const [conversations, setConversations] = useState<ReadonlyMap<string, Conversation>>(new Map());
  const latestConversations = useRef(conversations);
  latestConversations.current = conversations;
  const [problem, setProblem] = useState<FailureReason | null>(null);

  const change = useCallback(
    (name: string, next: (conversation: Conversation) => Conversation) =>
      setConversations((all) => {
        const conversation = all.get(name);
        return conversation ? new Map(all).set(name, next(conversation)) : all;
      }),
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // A channel that was open before only needs what changed since.
    const kept = channel === null ? undefined : latestConversations.current.get(channel);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dueAt = Infinity;
    let cursor: number | null = kept?.cursor ?? null;
    let isReopening = kept !== undefined;
    let activeAt = Date.now();
    let isRunning = false;
    let hasMissedNews = false;
    let isRead = false;
    setProblem(null);

    async function loadList(): Promise<Channel[]> {
      const { channels, toDecide, newUpdates } = await getJson<SidebarData>("/channels", signal);
      setToDecide(toDecide);
      setNewUpdates(newUpdates);
      return channels;
    }

    async function open(name: string): Promise<Channel[]> {
      const list = loadList();
      const messages = getJson<Page>(`${pathOf(name)}/messages`, signal);
      // When both fail, only the messages' error is handled below.
      list.catch(() => {});
      // The list still has to appear beside a channel that does not exist.
      const page = await messages.catch(async (error) => {
        setChannels(await list);
        throw error;
      });
      const channels = await list;
      cursor = page.cursor;
      const loaded = {
        channel: name,
        oldestId: startOf(page.messages),
        readThrough: lastReadIn(channels, name),
        cursor: page.cursor,
      };
      setConversations((all) => {
        // The open thread can load first, and must keep its messages.
        const messages = mergeMessages(all.get(name)?.messages ?? new Map(), page.messages);
        return new Map(all).set(name, { ...loaded, messages });
      });
      return channels;
    }

    async function update(name: string): Promise<Channel[]> {
      for (;;) {
        const page: Page & SidebarData = await getJson(`${pathOf(name)}/updates?after=${cursor}`, signal);
        const isFull = page.messages.length === MESSAGE_PAGE;
        // After a long time away, the newest messages cost less than everything that was missed.
        if (isReopening && isFull) return open(name);
        setToDecide(page.toDecide);
        setNewUpdates(page.newUpdates);
        cursor = page.cursor;
        if (page.messages.length > 0 || isReopening) {
          const readThrough = isReopening ? lastReadIn(page.channels, name) : null;
          change(name, (c) => ({
            ...c,
            messages: mergeMessages(c.messages, page.messages),
            readThrough: readThrough ?? c.readThrough,
            cursor: page.cursor,
          }));
        }
        if (page.messages.length > 0) activeAt = Date.now();
        isReopening = false;
        if (!isFull) return page.channels;
      }
    }

    async function refresh() {
      if (channel === null) {
        setChannels(await loadList());
        return;
      }
      const latest = cursor === null ? await open(channel) : await update(channel);
      isReopening = false;
      rememberChannel(channel);
      const isSeen = isVisible();
      setChannels(isSeen ? latest.map((c) => (c.name === channel ? { ...c, unread: false, mentionId: 0, newsCount: 0 } : c)) : latest);
      if (!isSeen) return;
      isRead = true;
      if (latest.some((c) => c.name === channel && c.unread)) await markRead(channel, cursor!);
    }

    /** Keeps an earlier time that is already set. */
    function runWithin(delay: number) {
      if (dueAt <= Date.now() + delay) return;
      clearTimeout(timer);
      dueAt = Date.now() + delay;
      timer = setTimeout(run, delay);
    }

    const isVisible = () => document.visibilityState === "visible";
    const nextPoll = (isConnected: boolean) => pollDelay(isVisible(), Date.now() - activeAt, isConnected);

    async function run() {
      if (isRunning) {
        hasMissedNews = true;
        return;
      }
      clearTimeout(timer);
      dueAt = Infinity;
      isRunning = true;
      hasMissedNews = false;
      let reason: FailureReason | null = null;
      try {
        await refresh();
      } catch (error) {
        reason = failureReason(error);
      }
      isRunning = false;
      if (signal.aborted) return;
      setProblem(reason);
      if (reason === "unavailable") runWithin(nextPoll(false));
      if (reason === null) runWithin(hasMissedNews ? newsDelay(isVisible()) : nextPoll(live.isConnected()));
    }

    function onLive(change: Topic | "connection") {
      if (change === "people") return;
      if (change === "connection" && !live.isConnected()) return runWithin(nextPoll(false));
      if (isRunning) hasMissedNews = true;
      else runWithin(newsDelay(isVisible()));
    }

    function onVisibilityChange() {
      if (isVisible()) {
        activeAt = Date.now();
        return void run();
      }
      forgetNew();
    }

    /** The messages marked as new have been seen, so the mark goes. */
    function forgetNew() {
      if (isRead) change(channel!, (c) => ({ ...c, readThrough: newestId(c.messages) }));
      isRead = false;
    }

    function onActivity() {
      const wasQuiet = isQuiet(Date.now() - activeAt);
      activeAt = Date.now();
      if (wasQuiet && !live.isConnected()) void run();
    }

    refreshNow.current = () => void run();
    void run();
    const stopListening = live.listen(onLive);
    const stopActivity = listenForActivity(onActivity);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      controller.abort();
      clearTimeout(timer);
      stopListening();
      forgetNew();
      stopActivity();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [channel, change]);

  const receive = useCallback(
    (name: string, messages: Message[]) =>
      change(name, (c) => ({ ...c, messages: mergeMessages(c.messages, messages) })),
    [change],
  );

  const loadEarlier = useCallback(async (name: string, before: number) => {
    const page = await getJson<Page>(`${pathOf(name)}/messages?before=${before}`);
    change(name, (c) => ({
      ...c,
      messages: mergeMessages(c.messages, page.messages),
      oldestId: startOf(page.messages),
    }));
  }, [change]);

  const post = useCallback(
    async (name: string, body: string, place: Place, images: SmallImage[]) =>
      receive(name, [await (images.length > 0 ? postImages(name, body, place, images) : postMessage(name, body, place))]),
    [receive],
  );

  const edit = useCallback(
    async ({ id, channel: name }: Message, body: string) => receive(name, [await editMessage(id, body)]),
    [receive],
  );

  const pin = useCallback(
    async ({ id, channel: name }: Message, isPinned: boolean) => receive(name, [await setPinned(id, isPinned)]),
    [receive],
  );

  const react = useCallback(
    async ({ id, channel: name }: Message, kind: ReactionKind | null) => receive(name, [await setReaction(id, kind)]),
    [receive],
  );

  const remove = useCallback(
    async (message: Message) => {
      await deleteMessage(message.id);
      const replyCount = message.threadId === null ? message.replyCount : message.replyCount - 1;
      const erased = { body: "", images: [], isOnlyImages: false, replyTo: null, mentions: [], mentionedAgents: [], reactions: [], handoff: null, mentionedDecision: null, mentionedKnownIssue: null, mentionedHandoff: null, pinnedAt: null, pinnedBy: null, deletedAt: new Date().toISOString() };
      receive(message.channel, [{ ...message, ...erased, replyCount }]);
    },
    [receive],
  );

  const markChannelRead = useCallback(async ({ name, cursor }: Channel) => {
    await markRead(name, cursor);
    setChannels((list) => list && list.map((c) => (c.name === name ? { ...c, unread: false, mentionId: 0, newsCount: 0 } : c)));
  }, []);

  const refresh = useCallback(() => refreshNow.current(), []);

  /** What is loaded of a channel, which can be out of date when it is not the open one. */
  const loadedOf = useCallback((name: string) => conversations.get(name) ?? null, [conversations]);
  const conversation = channel === null ? null : loadedOf(channel);
  return { channels, toDecide, newUpdates, conversation, loadedOf, problem, refresh, receive, loadEarlier, post, edit, pin, react, remove, markChannelRead };
}

/** Loads a thread into the conversation. `receive` must keep its identity between renders. */
export function useThread(channel: string, id: number, receive: Chat["receive"]) {
  const [oldestId, setOldestId] = useState<number | null>(null);
  const [problem, setProblem] = useState<FailureReason | null>(null);

  const load = useCallback(
    async (before?: number, signal?: AbortSignal) => {
      const range = new URLSearchParams({ thread: `${id}`, ...(before && { before: `${before}` }) });
      const thread = await getJson<{ message: Message; replies: Message[] }>(`${pathOf(channel)}/messages?${range}`, signal);
      receive(channel, [thread.message, ...thread.replies]);
      setOldestId(startOf(thread.replies));
    },
    [channel, id, receive],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(undefined, controller.signal).catch((error) => {
      if (!controller.signal.aborted) setProblem(failureReason(error));
    });
    return () => controller.abort();
  }, [load]);

  return { oldestId, problem, loadEarlier: load };
}

function lastReadIn(channels: Channel[], name: string): number {
  return channels.find((c) => c.name === name)?.lastReadId ?? 0;
}

function startOf(page: Message[]): number {
  return page.length === MESSAGE_PAGE ? page[0]!.id : 0;
}

function pathOf(channel: string): string {
  return `/channels/${encodeURIComponent(channel)}`;
}
