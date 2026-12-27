import { expect, test } from "vitest";

declare global {
  interface ImportMeta {
    glob(pattern: string, options: { query: "?raw"; import: "default"; eager: true }): Record<string, string>;
  }
}

test("pages use the link that waits for a click, not the one that loads ahead", () => {
  const sources = import.meta.glob("../app/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
  const importers = Object.keys(sources).filter((path) => sources[path]!.includes('"next/link"'));
  expect(importers).toEqual(["../app/_ui/link.tsx"]);
});
