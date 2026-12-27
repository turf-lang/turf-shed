const CODE = /^ *```[^`\n]*\n[\s\S]*?\n? *```[ \t]*$|`[^`\n]+`/gm;

export type Mention = { start: number; end: number; name: string };

/** Finds each `@Name` outside code. Names can hold spaces, so the longest one that fits wins. */
export function findMentions(text: string, names: string[]): Mention[] {
  const longestFirst = [...names].sort((a, b) => b.length - a.length);
  const readable = text.replace(CODE, (code) => " ".repeat(code.length));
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
