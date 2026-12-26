import { asObject, assertValid, findTextProblems, isText } from "./input.ts";

const MAX_BODY_LENGTH = 4_000;
const MAX_NAME_LENGTH = 40;
const FIELDS = ["body", "thread"];

export type MessageContent = { body: string; thread?: number };

export function parseMessage(input: unknown): MessageContent {
  const fields = asObject(input);
  const { body, thread } = fields;
  const problems: string[] = [];

  if (Object.keys(fields).some((name) => !FIELDS.includes(name))) {
    problems.push(`there is an unknown field; allowed: ${FIELDS.join(", ")}`);
  }
  if (!isText(body) || !body.trim()) problems.push("body must be text and not empty");
  else problems.push(...findTextProblems("body", body, MAX_BODY_LENGTH));
  if (thread !== undefined && !Number.isSafeInteger(thread)) problems.push("thread must be the id of a message");

  assertValid(problems);
  return fields as MessageContent;
}

export function parseChannelName(name: unknown): string {
  const valid = isText(name) && name.length <= MAX_NAME_LENGTH && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name);
  assertValid(
    valid ? [] : [`name must be lowercase words joined by hyphens, at most ${MAX_NAME_LENGTH} characters`],
  );
  return name as string;
}
