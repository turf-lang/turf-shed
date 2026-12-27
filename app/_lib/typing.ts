/** While someone keeps typing, others are told again this often. */
export const SEND_EVERY_MS = 3_000;
/** Longer than two tellings are apart, so that a slow one does not make the line flicker. */
export const SHOWN_MS = 6_000;
const MOST_NAMED = 3;

/** Tells others about the typing in one text field, no more often than they need. */
export function createTypingNotice(send: (isTyping: boolean) => void) {
  let sentAt: number | null = null;

  function stop() {
    if (sentAt !== null) send(false);
    sentAt = null;
  }

  return {
    stop,
    typed(text: string) {
      if (!text.trim()) return stop();
      if (sentAt !== null && Date.now() - sentAt < SEND_EVERY_MS) return;
      sentAt = Date.now();
      send(true);
    },
  };
}

/** Keeps who is typing now. Whoever goes quiet without saying so, or loses the connection, is dropped after a while. */
export function createTypists(show: (names: string[]) => void) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function drop(name: string) {
    clearTimeout(timers.get(name));
    if (timers.delete(name)) show([...timers.keys()]);
  }

  return {
    hear(name: string, isTyping: boolean) {
      if (!isTyping) return drop(name);
      const isKnown = timers.has(name);
      clearTimeout(timers.get(name));
      timers.set(name, setTimeout(drop, SHOWN_MS, name));
      if (!isKnown) show([...timers.keys()]);
    },
    clear() {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    },
  };
}

/** The line in parts, with the names apart from the words between them. */
export function describeTypists(names: string[]): { text: string; isName: boolean }[] {
  if (names.length === 0) return [];
  if (names.length > MOST_NAMED) return [{ text: "Several people are typing…", isName: false }];
  const parts = names.flatMap((name, at) => {
    const before = at === 0 ? "" : at === names.length - 1 ? " and " : ", ";
    return [...(before ? [{ text: before, isName: false }] : []), { text: name, isName: true }];
  });
  return [...parts, { text: names.length === 1 ? " is typing…" : " are typing…", isName: false }];
}
