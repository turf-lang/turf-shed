import { asObject, assertValid, findTextProblems, isBlank, isText } from "./input.ts";
import { QUOTE_LIMIT, REACTIONS, type ReactionKind } from "./message.ts";

const MAX_BODY_LENGTH = 4_000;
const MAX_NAME_LENGTH = 40;
const FIELDS = ["body", "thread", "replyTo", "quote"];

export type MessageContent = { body: string; thread?: number; replyTo?: number; quote?: string };

/** With `hasImages`, the body may be empty. */
export function parseMessage(input: unknown, { allowed = FIELDS, hasImages = false } = {}): MessageContent {
  const fields = asObject(input);
  const { body, thread, replyTo, quote } = fields;
  const problems: string[] = [];

  if (Object.keys(fields).some((name) => !allowed.includes(name))) {
    problems.push(`there is an unknown field; allowed: ${allowed.join(", ")}`);
  }
  if (!isText(body) || (isBlank(body) && !hasImages)) problems.push("body must be text and not empty");
  else problems.push(...findTextProblems("body", body, MAX_BODY_LENGTH));
  if (thread !== undefined && !Number.isSafeInteger(thread)) problems.push("thread must be the id of a message");
  if (replyTo !== undefined && !Number.isSafeInteger(replyTo)) problems.push("replyTo must be the id of a message");
  if (quote !== undefined) {
    if (!isText(quote) || isBlank(quote)) problems.push("quote must be text and not empty");
    else problems.push(...findTextProblems("quote", quote, QUOTE_LIMIT));
    if (replyTo === undefined) problems.push("quote needs replyTo, the id of the message it comes from");
  }

  assertValid(problems);
  return fields as MessageContent;
}

export function parseEdit(input: unknown): string {
  return parseMessage(input, { allowed: ["body"] }).body;
}

export function parseReaction(input: unknown): ReactionKind {
  const { kind, ...others } = asObject(input);
  const isKnown = REACTIONS.some((one) => one === kind);
  assertValid([
    ...(Object.keys(others).length > 0 ? ["there is an unknown field; allowed: kind"] : []),
    ...(isKnown ? [] : [`kind must be one of ${REACTIONS.join(", ")}`]),
  ]);
  return kind as ReactionKind;
}

/** `after` is a cursor. `before` and `thread` are message ids. */
export type MessageRange = { after?: number; before?: number; thread?: number };

const RANGE_FIELDS = ["after", "before", "thread"];

/** Accepts numbers, or their digits as they arrive in a URL. */
export function parseRange(input: Record<string, unknown>): MessageRange {
  const given = Object.entries(input).filter(([, value]) => value !== undefined);
  const range = Object.fromEntries(
    given.map(([name, value]) => [name, isText(value) && /^\d+$/.test(value) ? Number(value) : value]),
  );

  const problems = Object.entries(range).flatMap(([name, value]) => {
    if (!RANGE_FIELDS.includes(name)) return [`there is an unknown option; allowed: ${RANGE_FIELDS.join(", ")}`];
    return Number.isSafeInteger(value) && (value as number) >= 0 ? [] : [`${name} must be a whole number`];
  });
  if ("after" in range && given.length > 1) problems.push("after cannot be combined with before or thread");

  assertValid(problems);
  return range;
}

export function parseChannelName(name: unknown): string {
  const valid = isText(name) && name.length <= MAX_NAME_LENGTH && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name);
  assertValid(
    valid ? [] : [`name must be lowercase words joined by hyphens, at most ${MAX_NAME_LENGTH} characters`],
  );
  return name as string;
}
