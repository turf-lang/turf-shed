import { expect, test } from "vitest";
import { type CodePiece, LANGUAGE_NAMES, loadPainter } from "../app/_lib/code-colours.ts";
import { parseNotes } from "../app/_lib/notes.ts";
import { REMOVED } from "../src/leak.ts";

const paint = async (language: string, code: string): Promise<CodePiece[]> => (await loadPainter(language))!(code);
const kindOf = (pieces: CodePiece[], text: string) => pieces.find((piece) => piece.text.trim() === text)?.kind;
const textOf = (pieces: CodePiece[]) => pieces.map((piece) => piece.text).join("");

test.each([
  ["```rust", "rust"],
  ["``` Rust", "rust"],
  ["```c++", "c++"],
  ["```rust,ignore", "rust"],
  ['```ts title="a.ts"', "ts"],
  ["```", null],
])("the fence %j names its language", (fence, language) => {
  expect(parseNotes(`${fence}\na\n\`\`\``)).toEqual([{ kind: "code", text: "a", language }]);
});

const TURF = '// Adds.\nfn add(a: int, b: Point): int {\n  mut total = a + 0x1F;\n  print("done");\n  return total;\n}';

test.each(["turf", "turflang"])("Turf is coloured under the name %s", async (name) => {
  const pieces = await paint(name, TURF);
  expect(textOf(pieces)).toBe(TURF);
  const kinds = ["// Adds.", "fn", "add", "int", "Point", "mut", "0x1F", '"done"', "return"].map((text) => kindOf(pieces, text));
  expect(kinds).toEqual(["comment", "keyword", "function", "type", "type", "keyword", "number", "string", "keyword"]);
});

test("every name of a language leads to a grammar that works here", async () => {
  expect(new Set(LANGUAGE_NAMES).size).toBe(LANGUAGE_NAMES.length);
  const code = 'a = "b" # 1\n\n  // c\n';
  for (const name of LANGUAGE_NAMES) expect(textOf(await paint(name, code)), name).toBe(code);
}, 60_000);

test("a long line of C++ keeps its colours to the end", async () => {
  const pieces = await paint("cpp", "static int count(const std::vector<int>& all) { return all.size() * 2; }");
  expect(["static", "return", "2"].map((text) => kindOf(pieces, text))).toEqual(["keyword", "keyword", "number"]);
});

test("a diff sets apart what was added and removed", async () => {
  const pieces = await paint("diff", "-let a = 1;\n+let a = 2;");
  expect(pieces.filter((piece) => piece.kind)).toEqual([
    { text: "-let a = 1;", kind: "removed" },
    { text: "+let a = 2;", kind: "added" },
  ]);
});

test("an unknown language has no colours", async () => {
  expect(await loadPainter("klingon")).toBeNull();
  expect(await loadPainter("")).toBeNull();
});

test("the place of a leaked key stays in one piece", async () => {
  const code = `const key = "${REMOVED}"; // ${REMOVED}${REMOVED}`;
  const pieces = await paint("ts", code);
  expect(textOf(pieces)).toBe(code);
  expect(pieces.filter((piece) => piece.text.includes(REMOVED))).toEqual([
    { text: REMOVED, kind: null },
    { text: REMOVED + REMOVED, kind: null },
  ]);
});

test("code that is too long to colour quickly is kept as it is", async () => {
  const long = "let a = 1;\n".repeat(2_000);
  expect(await paint("rust", long)).toEqual([{ text: long, kind: null }]);
});
