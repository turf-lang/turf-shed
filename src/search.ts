import { InputError, isText } from "./input.ts";

/** Of messages, of handoffs and of decisions, each. */
export const SEARCH_LIMIT = 20;

const MAX_LENGTH = 200;
const MAX_WORDS = 10;

/** The different words to look for. Every one of them has to appear. */
export function parseSearch(query: unknown): string[] {
  const words = isText(query) ? [...new Set(query.trim().split(/\s+/))] : [];
  const length = words.join("").length;
  if (length < 2 || length > MAX_LENGTH || words.length > MAX_WORDS) {
    throw new InputError([`q must have 2 to ${MAX_LENGTH} characters, in at most ${MAX_WORDS} words`]);
  }
  return words;
}

/** SQL that is true when `text` holds every word in the JSON list bound to `parameter`. Capitals make no difference in
 * English letters only, because that is all SQLite's `lower` knows. */
export function hasEveryWord(text: string, parameter: string): string {
  return `NOT EXISTS (SELECT 1 FROM json_each(${parameter}) WHERE instr(lower(${text}), lower(value)) = 0)`;
}
