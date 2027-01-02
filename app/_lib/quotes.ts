import { QUOTE_LIMIT } from "../../src/message.ts";
import { plainText } from "./notes.ts";

/** What a reader does not see of a message as it was typed: marks, the start of a line, a fence, and where a link leads. */
const UNSEEN = /(?:^ {0,3}```[^\n`]*$|^\s*(?:#{1,6}|[-*+]|\d{1,9}[.)]) +|\]\(https?:\/\/[^\s()<>]+\)|[\s*_`[])/my;
const MARK = /[*_`[]/;
/** Few texts have more marks side by side, and every pair of them is tried. */
const MOST_WIDENED = 8;

const squash = (text: string) => text.replace(/\s+/g, "");

/** Finds the part of a message, as it was typed, that reads as the selected words. It can be a little longer, so that no mark
 * is cut in half. Returns null when the words are not in there, or are too long for a quote. */
export function findQuote(body: string, selected: string): string | null {
  const words = squash(selected);
  const found = words ? findRange(body, words) : null;
  if (!found) return null;
  const [start, end] = found;
  const shown = squash(plainText(body));
  const whole = widened(body, start, end)
    .map(([from, to]) => body.slice(from, to))
    .sort((a, b) => a.length - b.length)
    .find((part) => {
      const reads = squash(plainText(part));
      return reads.includes(words) && shown.includes(reads);
    });
  const quote = whole ?? body.slice(start, end);
  return quote.length <= QUOTE_LIMIT ? quote : null;
}

function findRange(body: string, words: string): [start: number, end: number] | null {
  for (let start = body.indexOf(words[0]!); start >= 0; start = body.indexOf(words[0]!, start + 1)) {
    const end = endOf(body, start, words);
    if (end !== null) return [start, end];
  }
  return null;
}

function endOf(body: string, start: number, words: string): number | null {
  let at = start;
  let read = 0;
  while (read < words.length) {
    UNSEEN.lastIndex = at;
    if (body[at] === words[read]) {
      at += 1;
      read += 1;
    } else if (at < body.length && UNSEEN.test(body)) {
      at = UNSEEN.lastIndex;
    } else {
      return null;
    }
  }
  return at;
}

/** The part itself, and those that reach to marks before and after it in the same lines. */
function widened(body: string, start: number, end: number): [from: number, to: number][] {
  const from = [start];
  for (let at = start - 1; at >= 0 && body[at] !== "\n" && from.length <= MOST_WIDENED; at--) {
    if (MARK.test(body[at]!) && !MARK.test(body[at - 1] ?? " ")) from.push(at);
  }
  const to = [end];
  for (let at = end; at < body.length && body[at] !== "\n" && to.length <= MOST_WIDENED; at++) {
    if (/[*_`)]/.test(body[at]!) && !/[*_`)]/.test(body[at + 1] ?? " ")) to.push(at + 1);
  }
  return from.flatMap((one) => to.map((other): [number, number] => [one, other]));
}
