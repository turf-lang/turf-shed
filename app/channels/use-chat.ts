import { useCallback, useEffect, useState } from "react";
import { type Channel, type Message, MESSAGE_PAGE } from "../../src/message.ts";
import { deleteMessage, editMessage, getJson, markRead, postMessage, setPinned } from "../_lib/api.ts";
import { type Messages, mergeMessages, newestId } from "../_lib/chat.ts";
import { rememberChannel } from "../_lib/last-channel.ts";
import { type FailureReason, failureReason } from "../_lib/use-api.ts";

const POLL_MS = 5_000;
/** Only the tab title's unread count and mention alerts need a hidden page to keep asking. */
const HIDDEN_POLL_MS = 60_000;

type Page = { messages: Message[]; cursor: number };

export type Conversation = {
  channel: string;
  messages: Messages;
  /** Where the loaded stretch of the channel begins, or 0 when all of it is loaded. */
  oldestId: number;
  /** The last message seen before the ones to mark as new. */
  readThrough: number;
};

export type Chat = ReturnType<typeof useChat>;

/** Keeps the channel list current, and the open channel's messages when there is one. */
export function useChat(channel: string | null) {
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [loaded, setLoaded] = useState<Conversation | null>(null);
  const [problem, setProblem] = useState<FailureReason | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cursor: number | null = null;
    let isRunning = false;
    let isRead = false;
    setProblem(null);

    async function open(name: string): Promise<Channel[]> {
      const list = getJson<{ channels: Channel[] }>("/channels", signal);
      const messages = getJson<Page>(`${pathOf(name)}/messages`, signal);
      // When both fail, only the messages' error is handled below.
      list.catch(() => {});
      // The list still has to appear beside a channel that does not exist.
      const page = await messages.catch(async (error) => {
        setChannels((await list).channels);
        throw error;
      });
      const { channels } = await list;
      cursor = page.cursor;
      setLoaded({
        channel: name,
        messages: mergeMessages(new Map(), page.messages),
        oldestId: startOf(page.messages),
        readThrough: channels.find((c) => c.name === name)?.lastReadId ?? 0,
      });
      rememberChannel(name);
      return channels;
    }

    async function update(name: string): Promise<Channel[]> {
      for (;;) {
        const page: Page & { channels: Channel[] } = await getJson(`${pathOf(name)}/updates?after=${cursor}`, signal);
        cursor = page.cursor;
        if (page.messages.length > 0) {
          setLoaded((c) => c && { ...c, messages: mergeMessages(c.messages, page.messages) });
        }
        if (page.messages.length < MESSAGE_PAGE) return page.channels;
      }
    }

    async function refresh() {
      if (channel === null) {
        setChannels((await getJson<{ channels: Channel[] }>("/channels", signal)).channels);
        return;
      }
      const latest = cursor === null ? await open(channel) : await update(channel);
      const isVisible = document.visibilityState === "visible";
      setChannels(isVisible ? latest.map((c) => (c.name === channel ? { ...c, unread: false, mentionId: 0 } : c)) : latest);
      if (!isVisible) return;
      isRead = true;
      if (latest.some((c) => c.name === channel && c.unread)) await markRead(channel, cursor!);
    }

    async function run() {
      clearTimeout(timer);
      if (isRunning) return;
      isRunning = true;
      let reason: FailureReason | null = null;
      try {
        await refresh();
      } catch (error) {
        reason = failureReason(error);
      }
      isRunning = false;
      if (signal.aborted) return;
      setProblem(reason);
      if (reason === null || reason === "unavailable") {
        timer = setTimeout(run, document.visibilityState === "visible" ? POLL_MS : HIDDEN_POLL_MS);
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") return void run();
      if (isRead) setLoaded((c) => c && { ...c, readThrough: newestId(c.messages) });
      isRead = false;
    }

    void run();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [channel]);

  const receive = useCallback(
    (name: string, messages: Message[]) =>
      setLoaded((c) => (c?.channel === name ? { ...c, messages: mergeMessages(c.messages, messages) } : c)),
    [],
  );

  const loadEarlier = useCallback(async (name: string, before: number) => {
    const page = await getJson<Page>(`${pathOf(name)}/messages?before=${before}`);
    setLoaded((c) =>
      c?.channel === name
        ? { ...c, messages: mergeMessages(c.messages, page.messages), oldestId: startOf(page.messages) }
        : c,
    );
  }, []);

  const post = useCallback(
    async (name: string, body: string, thread?: number) => receive(name, [await postMessage(name, body, thread)]),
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

  const remove = useCallback(
    async (message: Message) => {
      await deleteMessage(message.id);
      const replyCount = message.threadId === null ? message.replyCount : message.replyCount - 1;
      const erased = { body: "", mentions: [], pinnedAt: null, pinnedBy: null, deletedAt: new Date().toISOString() };
      receive(message.channel, [{ ...message, ...erased, replyCount }]);
    },
    [receive],
  );

  const markChannelRead = useCallback(async ({ name, cursor }: Channel) => {
    await markRead(name, cursor);
    setChannels((list) => list && list.map((c) => (c.name === name ? { ...c, unread: false, mentionId: 0 } : c)));
  }, []);

  const conversation = loaded?.channel === channel ? loaded : null;
  return { channels, conversation, problem, receive, loadEarlier, post, edit, pin, remove, markChannelRead };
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

function startOf(page: Message[]): number {
  return page.length === MESSAGE_PAGE ? page[0]!.id : 0;
}

function pathOf(channel: string): string {
  return `/channels/${encodeURIComponent(channel)}`;
}
