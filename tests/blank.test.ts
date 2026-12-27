import { expect, test } from "vitest";
import { parseProposal } from "../src/decision-input.ts";
import { parseHandoffChanges } from "../src/handoff-input.ts";
import { InputError } from "../src/input.ts";
import { parseKnownIssue } from "../src/known-issue-input.ts";
import { parseMessage } from "../src/message-input.ts";

test.each([" \n\t", "\u200b", "\u0000", "\u2060 \ufeff", "\u3164", "\u2800", "\u202e"])("text that shows nothing is refused: %j", (text) => {
  expect(() => parseMessage({ body: text })).toThrow(InputError);
  expect(() => parseHandoffChanges({ next: text })).toThrow(InputError);
  expect(() => parseProposal({ outcome: text, reason: "Agreed" })).toThrow(InputError);
  expect(() => parseProposal({ outcome: "Use tabs", reason: text })).toThrow(InputError);
  expect(() => parseKnownIssue({ repo: "example/compiler", problem: text })).toThrow(InputError);
});

test.each(["\u{1f468}\u200d\u{1f469}\u200d\u{1f467}", ".", "\u0645\u06cc\u200c\u062e", "\u{1fae9}"])("text that shows something is kept: %j", (body) => {
  expect(parseMessage({ body })).toEqual({ body });
});
