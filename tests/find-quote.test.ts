import { expect, test } from "vitest";
import { findQuote } from "../app/_lib/quotes.ts";

test.each([
  ["Is main frozen?", "main frozen", "main frozen"],
  ["Is main\nfrozen?", "main frozen", "main\nfrozen"],
  ["Is the **new** runner slow?", "the new runner", "the **new** runner"],
  ["Is the **new runner** slow?", "the new", "the **new runner**"],
  ["Is the **new runner** slow?", "new run", "new run"],
  ["Run `pnpm check` first", "Run pnpm", "Run `pnpm check`"],
  ["See [the docs](https://a.example/x) first", "docs first", "[the docs](https://a.example/x) first"],
  ["Two things:\n- one\n- two", "things:\none\ntwo", "things:\n- one\n- two"],
  ["1. one\n2. two", "one\ntwo", "one\n2. two"],
  ["Look:\n```rust\nlet a = b * c;\n```\nIt fails", "let a = b * c;\nIt", "let a = b * c;\n```\nIt"],
  ["@alice ship `src/**/*.ts` 🚀 now", "src/**/*.ts 🚀", "`src/**/*.ts` 🚀"],
])("%j, selected as %j, is quoted as %j", (body, selected, quote) => {
  expect(findQuote(body, selected)).toBe(quote);
});

test.each([
  ["words of another message", "Is main frozen?", "Until Friday"],
  ["only spaces", "Is main frozen?", " \n "],
  ["more than a quote can hold", "a".repeat(400), "a".repeat(301)],
  ["digits that were left out", "version 1.2", "version 2"],
])("nothing is quoted for %s", (_, body, selected) => {
  expect(findQuote(body, selected)).toBeNull();
});

test("a long message full of marks is searched quickly", () => {
  const started = Date.now();
  findQuote("*a_`[".repeat(800), "aaaaaaaaaaaaaaaaab");
  expect(Date.now() - started).toBeLessThan(500);
});
