export type Excerpt = { text: string; isMatch: boolean }[];

const LENGTH = 160;
const LEAD = 40;

/** A short piece of the text around the first word found, with every word found in it marked. */
export function excerpt(text: string, words: string[]): Excerpt {
  const flat = text.replace(/\s+/g, " ").trim();
  const longestFirst = [...words].sort((a, b) => b.length - a.length).map(escapeRegex);
  const pattern = new RegExp(longestFirst.join("|"), "gi");

  const first = Math.max(0, flat.search(pattern));
  const start = first <= LEAD ? 0 : flat.indexOf(" ", first - LEAD) + 1 || first;
  const from = Math.min(start, first);
  const shown = flat.slice(from, from + LENGTH);

  const parts: Excerpt = [];
  let end = 0;
  for (const match of shown.matchAll(pattern)) {
    if (match.index > end) parts.push({ text: shown.slice(end, match.index), isMatch: false });
    parts.push({ text: match[0], isMatch: true });
    end = match.index + match[0].length;
  }
  if (end < shown.length) parts.push({ text: shown.slice(end), isMatch: false });
  if (from > 0) parts.unshift({ text: "…", isMatch: false });
  if (from + LENGTH < flat.length) parts.push({ text: "…", isMatch: false });
  return parts;
}

/** The titled text that holds the most of the words, or the first one when none holds any. */
export function closestMatch<T extends readonly [title: string, text: string]>(texts: T[], words: string[]): T {
  const count = ([, text]: T) => words.filter((word) => text.toLowerCase().includes(word.toLowerCase())).length;
  return texts.reduce((best, next) => (count(next) > count(best) ? next : best));
}

function escapeRegex(word: string): string {
  return word.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
}
