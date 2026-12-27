import { findSecret } from "./secrets.ts";

export class InputError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(problems.join("; "));
    this.problems = problems;
  }
}

export function assertValid(problems: string[]) {
  if (problems.length > 0) throw new InputError(problems);
}

export function asObject(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new InputError(["send a JSON object"]);
  }
  return input as Record<string, unknown>;
}

export function isText(value: unknown): value is string {
  return typeof value === "string";
}

/** Whether a reader would see nothing, as with only spaces or zero-width characters. */
export function isBlank(text: string): boolean {
  return !/[^\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u.test(text);
}

export function isRepo(value: unknown): value is string {
  return isText(value) && /^[^\s/]+\/[^\s/]+$/.test(value);
}

export function findTextProblems(name: string, text: string, maxLength: number): string[] {
  if (text.length > maxLength) return [`${name} must be at most ${maxLength} characters`];

  const secret = findSecret(text);
  return secret ? [`${name} seems to contain ${secret}; remove it, and rotate it if it is real`] : [];
}
