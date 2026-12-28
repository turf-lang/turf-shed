import { createHighlighterCore, type LanguageRegistration, type ThemeRegistration } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { REMOVED } from "../../src/leak.ts";
import turfGrammar from "./turf.tmLanguage.json";

export type CodeKind = "comment" | "keyword" | "string" | "number" | "type" | "function" | "added" | "removed";
/** `kind` is null for text in the ordinary colour. */
export type CodePiece = { text: string; kind: CodeKind | null };
export type Painter = (code: string) => CodePiece[];

/** Colouring runs while the page waits, so a long text, or a long line in it, stays in one colour. */
const MAX_LENGTH = 12_000;
const MAX_LINE_LENGTH = 1_000;
/** The first line also waits for its grammar to be prepared, which takes long for C++. */
const MAX_LINE_MS = 1_000;

/** The names a member can write, and the grammars they need, with their own grammar last. */
const LANGUAGES: [names: string, load: () => Promise<{ default: LanguageRegistration[] }>][] = [
  ["turf turflang tr", async () => ({ default: [{ ...(turfGrammar as unknown as LanguageRegistration), name: "turf" }] })],
  ["asm nasm", () => import("shiki/langs/asm.mjs")],
  ["bash sh shell zsh shellscript", () => import("shiki/langs/bash.mjs")],
  ["c h", () => import("shiki/langs/c.mjs")],
  ["cmake", () => import("shiki/langs/cmake.mjs")],
  ["console shellsession", () => import("shiki/langs/shellsession.mjs")],
  ["cpp c++ cc cxx hpp", () => import("shiki/langs/cpp.mjs")],
  ["csharp c# cs", () => import("shiki/langs/csharp.mjs")],
  ["css", () => import("shiki/langs/css.mjs")],
  ["diff patch", () => import("shiki/langs/diff.mjs")],
  ["dockerfile docker", () => import("shiki/langs/dockerfile.mjs")],
  ["go golang", () => import("shiki/langs/go.mjs")],
  ["haskell hs", () => import("shiki/langs/haskell.mjs")],
  ["html", () => import("shiki/langs/html.mjs")],
  ["ini properties", () => import("shiki/langs/ini.mjs")],
  ["java", () => import("shiki/langs/java.mjs")],
  ["javascript js mjs cjs", () => import("shiki/langs/javascript.mjs")],
  ["json", () => import("shiki/langs/json.mjs")],
  ["jsonc json5", () => import("shiki/langs/jsonc.mjs")],
  ["jsx", () => import("shiki/langs/jsx.mjs")],
  ["kotlin kt kts", () => import("shiki/langs/kotlin.mjs")],
  ["llvm ll", () => import("shiki/langs/llvm.mjs")],
  ["lua", () => import("shiki/langs/lua.mjs")],
  ["make makefile", () => import("shiki/langs/make.mjs")],
  ["markdown md", () => import("shiki/langs/markdown.mjs")],
  ["ocaml ml", () => import("shiki/langs/ocaml.mjs")],
  ["php", () => import("shiki/langs/php.mjs")],
  ["powershell ps1 pwsh ps", () => import("shiki/langs/powershell.mjs")],
  ["python py", () => import("shiki/langs/python.mjs")],
  ["ruby rb", () => import("shiki/langs/ruby.mjs")],
  ["rust rs", () => import("shiki/langs/rust.mjs")],
  ["sql", () => import("shiki/langs/sql.mjs")],
  ["swift", () => import("shiki/langs/swift.mjs")],
  ["toml", () => import("shiki/langs/toml.mjs")],
  ["tsx", () => import("shiki/langs/tsx.mjs")],
  ["typescript ts mts cts", () => import("shiki/langs/typescript.mjs")],
  ["vim viml vimscript", () => import("shiki/langs/viml.mjs")],
  ["xml svg", () => import("shiki/langs/xml.mjs")],
  ["yaml yml", () => import("shiki/langs/yaml.mjs")],
  ["zig", () => import("shiki/langs/zig.mjs")],
];

/** Every name, for the tests. */
export const LANGUAGE_NAMES = LANGUAGES.flatMap(([names]) => names.split(" "));

// Shiki gives each piece a colour. These stand for a kind, and the stylesheet of the chosen theme has the real ones.
const PLAIN = "#000000";
const MARKS: Record<string, CodeKind> = {
  "#000001": "comment",
  "#000002": "keyword",
  "#000003": "string",
  "#000004": "number",
  "#000005": "type",
  "#000006": "function",
  "#000007": "added",
  "#000008": "removed",
};
const markOf = (kind: CodeKind) => Object.keys(MARKS).find((mark) => MARKS[mark] === kind)!;

const SCOPES: [CodeKind | null, string[]][] = [
  [null, ["meta.template.expression", "meta.embedded", "keyword.operator.type.annotation"]],
  ["comment", ["comment", "punctuation.definition.comment", "punctuation", "keyword.operator", "meta.diff.header"]],
  [
    "keyword",
    ["keyword", "storage", "variable.language", "entity.name.tag", "markup.heading", "entity.name.section", "meta.diff.range"].concat(
      ["new", "expression", "logical.python", "word"].map((name) => `keyword.operator.${name}`),
    ),
  ],
  ["string", ["string", "punctuation.definition.string", "markup.inline.raw"]],
  ["number", ["constant"]],
  [
    "type",
    ["entity.name.type", "entity.name.class", "entity.other.inherited-class", "entity.other.attribute-name", "support.type", "support.class"].concat(
      ["turf", "primitive", "built-in", "java", "cs", "numeric"].map((name) => `storage.type.${name}`),
      ["keyword.type"],
    ),
  ],
  ["function", ["entity.name.function", "entity.name.command", "support.function"]],
  ["added", ["markup.inserted", "punctuation.definition.inserted"]],
  ["removed", ["markup.deleted", "punctuation.definition.deleted"]],
];

const THEME: ThemeRegistration = {
  name: "kinds",
  type: "light",
  colors: { "editor.foreground": PLAIN, "editor.background": "#ffffff" },
  tokenColors: SCOPES.map(([kind, scope]) => ({ scope, settings: { foreground: kind ? markOf(kind) : PLAIN } })),
};

// The JavaScript engine, because the page's security policy does not let WebAssembly run.
const highlighter = createHighlighterCore({
  themes: [THEME],
  langs: [],
  engine: createJavaScriptRegexEngine({ forgiving: true }),
});

/** Gets the grammar of a language. Null when Shed does not know the name. */
export async function loadPainter(name: string): Promise<Painter | null> {
  const language = LANGUAGES.find(([names]) => names.split(" ").includes(name));
  if (!language) return null;
  const [shiki, { default: grammars }] = await Promise.all([highlighter, language[1]()]);
  await shiki.loadLanguage(...grammars);
  const lang = grammars.at(-1)!.name;
  return (code) => {
    if (code.length > MAX_LENGTH) return [{ text: code, kind: null }];
    const { tokens } = shiki.codeToTokens(code, {
      lang,
      theme: THEME.name!,
      tokenizeMaxLineLength: MAX_LINE_LENGTH,
      tokenizeTimeLimit: MAX_LINE_MS,
    });
    return joinAlike(
      tokens.flatMap((line, at) => [
        ...(at > 0 ? [{ text: "\n", kind: null }] : []),
        ...line.map(({ content, color }) => ({ text: content, kind: MARKS[color ?? PLAIN] ?? null })),
      ]),
    );
  };
}

/** Joins neighbours of one kind. What stands where a leaked key was becomes plain, so that it always stays in one piece. */
function joinAlike(pieces: CodePiece[]): CodePiece[] {
  const code = pieces.map((piece) => piece.text).join("");
  const kinds = pieces.flatMap(({ text, kind }) => Array<CodeKind | null>(text.length).fill(kind));
  for (let at = code.indexOf(REMOVED); at >= 0; at = code.indexOf(REMOVED, at + 1)) kinds.fill(null, at, at + REMOVED.length);
  const joined: CodePiece[] = [];
  let start = 0;
  for (let at = 1; at <= code.length; at++) {
    if (at < code.length && kinds[at] === kinds[start]) continue;
    joined.push({ text: code.slice(start, at), kind: kinds[start]! });
    start = at;
  }
  return joined;
}
