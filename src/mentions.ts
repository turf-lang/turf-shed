const FENCE = /^ *```[^`]*$/;
const FENCE_END = /^ *```\s*$/;

export type Mention = { start: number; end: number; name: string };

/** Finds each `@Name` outside code. Names can hold spaces, so the longest one that fits wins. */
export function findMentions(text: string, names: string[]): Mention[] {
  const longestFirst = [...names].sort((a, b) => b.length - a.length);
  const readable = hideCode(text);
  const found: Mention[] = [];
  // An @ inside an email address or a link is not a mention.
  for (const { index } of readable.matchAll(/(?<![\p{L}\p{N}_@./-])@/gu)) {
    const start = index + 1;
    const name = longestFirst.find((candidate) => {
      const end = start + candidate.length;
      const isSame = readable.slice(start, end).toLowerCase() === candidate.toLowerCase();
      return isSame && !/^[\p{L}\p{N}_-]/u.test(readable.slice(end));
    });
    if (name) found.push({ start: index, end: start + name.length, name });
  }
  return found;
}

/** What a message can point to: `@decision:12`, `@issue:7` or `@handoff:12`. */
export type Reference = { start: number; end: number; kind: "decision" | "issue" | "handoff"; id: number };

/** Finds each reference outside code, whether or not it leads anywhere. */
export function findReferences(text: string): Reference[] {
  const matches = hideCode(text).matchAll(/(?<![\p{L}\p{N}_@./-])@(decision|issue|handoff):(\d{1,9})(?![\p{L}\p{N}_-])/giu);
  return Array.from(matches, ({ index, 0: found, 1: kind, 2: id }) => ({
    start: index,
    end: index + found.length,
    kind: kind!.toLowerCase() as Reference["kind"],
    id: Number(id),
  }));
}

/** Every other character keeps its place. */
function hideCode(text: string): string {
  const lines = text.split("\n");
  // One pattern for a whole block would take seconds on a text of many fences that never end.
  const isEnd = lines.map((line) => FENCE_END.test(line));
  const hide = (code: string) => " ".repeat(code.length);
  let hiddenThrough = -1;
  return lines
    .map((line, at) => {
      if (at > hiddenThrough && FENCE.test(line)) hiddenThrough = Math.max(hiddenThrough, isEnd.indexOf(true, at + 1));
      return at <= hiddenThrough ? hide(line) : line.replace(/`[^`]+`/g, hide);
    })
    .join("\n");
}
