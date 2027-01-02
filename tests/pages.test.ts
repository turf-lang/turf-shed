import { expect, test } from "vitest";
import { findChannel, tidyName } from "../app/_lib/channels.ts";
import { claudeCommand, codexSettings, nameFor, toolOf } from "../app/_lib/agent-tools.ts";
import { agentsIn, describeReach, listAgents, suggestAgents } from "../app/_lib/agents.ts";
import { arrange, arrangeThread, lastEditable, mergeMessages, messagePath, newsDelay, pollDelay, selectMessages, threadPrompt } from "../app/_lib/chat.ts";
import { groupByMonth } from "../app/_lib/decisions.ts";
import { closestMatch, excerpt } from "../app/_lib/excerpt.ts";
import { branchHistory, changedFields, groupByRepo } from "../app/_lib/history.ts";
import { findSimilar, githubUrl, withoutOwner } from "../app/_lib/known-issues.ts";
import { mentionBefore, suggestNames } from "../app/_lib/mentions.ts";
import { describeNews } from "../app/_lib/news.ts";
import { type NoteBlock, parseNotes, plainText } from "../app/_lib/notes.ts";
import { agentHueOf, hueOf, shownName, whoIs } from "../app/_lib/people.ts";
import { findPlaces, listPlaces, type Place } from "../app/_lib/places.ts";
import { type Choice, narrowChoices, referenceTyped, targetOf, targetPath } from "../app/_lib/references.ts";
import { parsePreferences } from "../app/_lib/preferences.ts";
import { nameThem } from "../app/_lib/reactions.ts";
import { type Answer, isAnswered, isSearchable, narrow, searchLoaded, wordsIn } from "../app/_lib/search.ts";
import { threadSubject } from "../app/_lib/threads.ts";
import { formatAge, formatDay, formatDaysUntil } from "../app/_lib/time.ts";
import { addLinks, groupByDay } from "../app/_lib/updates.ts";
import type { Update } from "../src/update.ts";
import type { Decision } from "../src/decision.ts";
import type { Handoff, HandoffState } from "../src/handoff.ts";
import { type KnownIssue, shortenGithubLink } from "../src/known-issue.ts";
import { SEARCH_LIMIT } from "../src/search.ts";
import { findMentions } from "../src/mentions.ts";
import type { Channel, Message } from "../src/message.ts";
import { HUES, type Person } from "../src/person.ts";

const person = (name: string, ...agents: Person["agents"]): Person => ({
  name,
  realName: null,
  about: "",
  hue: null,
  github: null,
  picture: null,
  joinedAt: "2026-01-01",
  status: null,
  statusAt: null,
  agents,
});

function handoff(id: string, state: HandoffState, repo = "example/compiler"): Handoff {
  return {
    id,
    number: state === "draft" ? null : 1,
    state,
    repo,
    branch: "main",
    commit: "a".repeat(40),
    pushed: true,
    done: "",
    inProgress: "",
    next: "Add codegen.",
    blockers: "",
    gotchas: "",
    author: "Alice",
    agent: null,
    revision: 1,
    createdAt: "",
    updatedAt: "",
    publishedAt: null,
    redactedAt: null,
    redactedBy: null,
  };
}

const current = handoff("current", "current");
const older = handoff("older", "replaced");
const oldest = handoff("oldest", "replaced");
const draft = handoff("draft", "draft");
const branch = [current, draft, older, oldest];

test("a handoff shows only the ones published before it", () => {
  expect(branchHistory(current, branch)).toEqual({ current, earlier: [older, oldest] });
  expect(branchHistory(older, branch)).toEqual({ current, earlier: [oldest] });
  expect(branchHistory(oldest, branch)).toEqual({ current, earlier: [] });
});

test("a draft shows the handoff it would replace apart from the earlier ones", () => {
  expect(branchHistory(draft, branch)).toEqual({ current, earlier: [older, oldest] });
  expect(branchHistory(draft, [draft])).toEqual({ current: null, earlier: [] });
});

test("handoffs are grouped by repo in the order they arrive, ignoring case", () => {
  const other = handoff("other", "current", "example/docs");
  const sameRepo = handoff("same", "current", "Example/Compiler");
  expect(groupByRepo([current, other, sameRepo])).toEqual([
    { repo: "example/compiler", items: [current, sameRepo] },
    { repo: "example/docs", items: [other] },
  ]);
});

test("the fields an agent changed are listed, but not details such as the time it was saved", () => {
  const edited = { ...draft, next: "Something else.", pushed: false, revision: 2, updatedAt: "later" };
  expect(changedFields(draft, edited)).toEqual(["pushed", "next"]);
  expect(changedFields(draft, { ...edited, next: draft.next, pushed: draft.pushed })).toEqual([]);
});

const now = new Date(2026, 5, 15, 9, 30);

test.each([
  [new Date(2026, 5, 15, 9, 29, 45), "just now"],
  [new Date(2026, 5, 15, 9, 31), "just now"],
  [new Date(2026, 5, 15, 9, 18), "12 minutes ago"],
  [new Date(2026, 5, 15, 7, 0), "2 hours ago"],
  [new Date(2026, 5, 14, 23, 50), "yesterday"],
  [new Date(2026, 5, 14, 9, 0), "yesterday"],
  [new Date(2026, 5, 12, 22, 0), "3 days ago"],
  [new Date(2026, 5, 8, 9, 0), "Jun 8, 2026"],
])("%s is shown as %s", (then, expected) => {
  expect(formatAge(then.toISOString(), now, "en-US")).toBe(expected);
});

test.each([
  [new Date(2026, 5, 15, 0, 1), "Today"],
  [new Date(2026, 5, 14, 23, 59), "Yesterday"],
  [new Date(2026, 5, 13, 12, 0), "Jun 13, 2026"],
])("%s is on the day %s", (then, expected) => {
  expect(formatDay(then.toISOString(), now, "en-US")).toBe(expected);
});

const announced = { id: "h", repo: "r", branch: "b", next: "n", number: 1, state: "current" as const };

function message(id: number, changes: Partial<Message> = {}): Message {
  return {
    id,
    channel: "general",
    threadId: null,
    replyTo: null,
    author: "Alice",
    agent: null,
    body: `${id}`,
    handoff: null,
    decisionId: null,
    decisions: [],
    knownIssueId: null,
    knownIssues: [],
    mentionedDecision: null,
    mentionedKnownIssue: null,
    mentionedHandoff: null,
    mentions: [],
    mentionedAgents: [],
    reactions: [],
    replyCount: 0,
    lastReplyAt: null,
    answerCount: 0,
    createdAt: new Date(2026, 5, 15, 9, id).toISOString(),
    editedAt: null,
    pinnedAt: null,
    pinnedBy: null,
    images: [],
    isOnlyImages: false,
    deletedAt: null,
    redactedAt: null,
    redactedBy: null,
    ...changes,
  };
}

test("a reply updates the count on the message it answers", () => {
  const reply = message(2, { threadId: 1, replyCount: 1, lastReplyAt: "now" });
  const merged = mergeMessages(new Map(), [message(1), reply]);
  expect(merged.get(1)).toMatchObject({ body: "1", replyCount: 1, lastReplyAt: "now" });
  expect(selectMessages(merged, null, 0).map((m) => m.id)).toEqual([1]);
  expect(selectMessages(merged, 1, 0)).toEqual([reply]);
});

const answerTo = (id: number, answerCount: number) => ({ id, author: "Alice", agent: null, start: `${id}`, quote: null, answerCount });

test("an answer updates how many the message it answers has", () => {
  const merged = mergeMessages(new Map([[1, message(1)]]), [message(2, { replyTo: answerTo(1, 1) }), message(3, { replyTo: answerTo(1, 2) })]);
  expect(merged.get(1)).toMatchObject({ body: "1", answerCount: 2, replyCount: 0 });
});

test("the count of answers shows unless the only one is the next message", () => {
  const shown = (...list: Message[]) => arrange(list, "Alice", 0)[0]!.showsAnswers;
  const [next, later] = [message(2, { replyTo: answerTo(1, 1) }), message(3, { replyTo: answerTo(1, 1) })];
  expect(shown(message(1), next)).toBe(false);
  expect(shown(message(1, { answerCount: 1 }), next)).toBe(false);
  expect(shown(message(1, { answerCount: 1 }), message(2), later)).toBe(true);
  expect(shown(message(1, { answerCount: 2 }), next, later)).toBe(true);
});

test("a slow answer does not bring a deleted message back", () => {
  const deleted = message(1, { body: "", deletedAt: "now" });
  expect(mergeMessages(new Map([[1, deleted]]), [message(1)]).get(1)).toBe(deleted);
});

test("a slow answer does not undo an edit, but a later deletion still arrives", () => {
  const edited = message(1, { body: "new", editedAt: "2026-06-15T10:00:00.000Z" });
  const known = new Map([[1, edited]]);
  expect(mergeMessages(known, [message(1)]).get(1)).toBe(edited);
  const deleted = message(1, { body: "", deletedAt: "now" });
  expect(mergeMessages(known, [deleted]).get(1)).toBe(deleted);
});

test("only the viewer's own typed messages can be edited", () => {
  const list = [
    message(1),
    message(2),
    message(3, { author: "Bob" }),
    message(4, { agent: "Claude" }),
    message(5, { handoff: announced }),
    message(6, { deletedAt: "now" }),
  ];
  expect(lastEditable(list, "Alice")?.id).toBe(2);
  expect(lastEditable(list.slice(2), "Alice")).toBeUndefined();
});

test("messages older than the loaded stretch stay out, so no gap is hidden", () => {
  const merged = mergeMessages(new Map(), [message(9), message(3), message(8)]);
  expect(selectMessages(merged, null, 8).map((m) => m.id)).toEqual([8, 9]);
});

test("messages share a name only when the same writer continues within five minutes", () => {
  const list = [
    message(1),
    message(4),
    message(5, { agent: "Claude" }),
    message(6, { agent: "Claude", author: "Bob" }),
    message(30, { agent: "Claude", author: "Bob" }),
  ];
  expect(arrange(list, "Alice", 0).map((entry) => entry.isGrouped)).toEqual([false, true, false, false, false]);
});

test("a message that answers another one always shows its name, and the next one can share it", () => {
  const replyTo = { id: 1, author: "Bob", agent: null, start: "Is main frozen?", quote: null, answerCount: 1 };
  const entries = arrange([message(1), message(2, { replyTo }), message(3)], "Alice", 0);
  expect(entries.map((entry) => entry.isGrouped)).toEqual([false, false, true]);
});

test("a link to a message opens its channel, or the thread it is in", () => {
  expect(messagePath(message(7))).toBe("/channels/general?message=7");
  expect(messagePath(message(7, { threadId: 3 }))).toBe("/channels/general/3?message=7");
});

test("a thread announces a day only when it differs from the message that started it", () => {
  const nextDay = message(4, { createdAt: new Date(2026, 5, 16, 9, 0).toISOString() });
  const entries = arrangeThread(message(1), [message(2), message(3), nextDay], "Alice", 0);
  expect(entries.map((entry) => [entry.startsDay, entry.isGrouped])).toEqual([[false, false], [false, true], [true, false]]);
});

test("the new line comes before the first unseen message that the viewer did not write", () => {
  const list = [message(1), message(2), message(3, { author: "Bob" }), message(4, { author: "Bob" })];
  const startsNew = (readThrough: number) =>
    arrange(list, "Alice", readThrough).filter((entry) => entry.startsNew).map((entry) => entry.message.id);
  expect(startsNew(1)).toEqual([3]);
  expect(startsNew(4)).toEqual([]);
  expect(startsNew(0)).toEqual([]);
  expect(arrange([message(5, { agent: "Claude" })], "Alice", 4)[0]!.startsNew).toBe(true);
});

const textOf = (body: string) =>
  parseNotes(body).flatMap((block) => (block.kind === "text" ? block.parts.map((part) => [part.kind, "text" in part ? part.text : ""]) : []));

test.each([
  ["no links", [["text", "no links"]]],
  ["see https://a.example/x.", [["text", "see "], ["link", "https://a.example/x"], ["text", "."]]],
  ["(https://a.example)", [["text", "("], ["link", "https://a.example"], ["text", ")"]]],
  ["https://a.example/b_(c)", [["link", "https://a.example/b_(c)"]]],
  ["javascript:alert(1)", [["text", "javascript:alert(1)"]]],
  ["run `pnpm check` now", [["text", "run "], ["code", "pnpm check"], ["text", " now"]]],
  ["`https://a.example`", [["code", "https://a.example"]]],
  ["a lone ` stays", [["text", "a lone ` stays"]]],
])("links and code are found in %j", (text, expected) => {
  expect(textOf(text)).toEqual(expected);
});

test("fenced code is kept exactly, apart from the text around it", () => {
  expect(parseNotes("Before\n```rust\nlet a = 1;\n\n  b\n```\nAfter")).toEqual([
    { kind: "text", parts: [{ kind: "text", text: "Before" }] },
    { kind: "code", text: "let a = 1;\n\n  b", language: "rust" },
    { kind: "text", parts: [{ kind: "text", text: "After" }] },
  ]);
  expect(parseNotes("```\nnever closed")).toEqual([
    { kind: "text", parts: [{ kind: "text", text: "```\nnever closed" }] },
  ]);
});

test("saved preferences are kept, and anything missing or unknown falls back to its default", () => {
  const defaults = parsePreferences(null);
  const chosen = {
    palette: "tokyo-night",
    appearance: "dark",
    sidebar: "hidden",
    textFont: "named",
    textFontName: "Fira Sans",
    headingFont: "atkinson",
    headingFontName: "Lora",
    codeFont: "geist",
    codeFontName: "Iosevka",
    textSize: "large",
    spacing: "compact",
    clock: "24",
    enterSends: false,
    hidesOffer: true,
  };
  expect(parsePreferences(JSON.stringify(chosen))).toEqual(chosen);
  expect(parsePreferences(JSON.stringify({ palette: "neon", appearance: "dark" }))).toEqual({
    ...defaults,
    appearance: "dark",
  });
  expect(defaults).toMatchObject({ palette: "turf", textFont: "albert", headingFont: "gabarito", codeFont: "commit", textSize: "normal", clock: "device" });
  for (const broken of ["", "{", "null", "7", "[]"]) expect(parsePreferences(broken)).toEqual(defaults);
});

const plain = (text: string) => ({ kind: "text", parts: [{ kind: "text", text }] });

test("notes keep their headings, nested lists and code", () => {
  const notes = "## Left\n1. Parser\n   - spans\n   - errors\n\n2. Tests\n   ```\n   pnpm test\n     -x\n   ```\nAfter\nthat";
  expect(parseNotes(notes)).toEqual([
    { kind: "heading", parts: [{ kind: "text", text: "Left" }] },
    {
      kind: "list",
      start: 1,
      items: [
        [plain("Parser"), { kind: "list", start: null, items: [[plain("spans")], [plain("errors")]] }],
        [plain("Tests"), { kind: "code", text: "pnpm test\n  -x", language: null }],
      ],
    },
    plain("After\nthat"),
  ]);
});

test("notes show bold and named links, but only to web addresses", () => {
  expect(parseNotes("**Do not** merge [the PR](https://a.example/1)")).toEqual([
    {
      kind: "text",
      parts: [
        { kind: "strong", parts: [{ kind: "text", text: "Do not" }] },
        { kind: "text", text: " merge " },
        { kind: "named-link", text: "the PR", href: "https://a.example/1" },
      ],
    },
  ]);
});

test("notes show italics, alone or with bold", () => {
  const text = (value: string) => ({ kind: "text", text: value });
  const em = (...parts: unknown[]) => ({ kind: "em", parts });
  const strong = (...parts: unknown[]) => ({ kind: "strong", parts });
  const partsOf = (note: string) => (parseNotes(note)[0] as { parts: unknown[] }).parts;
  expect(partsOf("*hi*")).toEqual([em(text("hi"))]);
  expect(partsOf("so _very_ (*really*) good")).toEqual([
    text("so "), em(text("very")), text(" ("), em(text("really")), text(") good"),
  ]);
  expect(partsOf("***both***")).toEqual([strong(em(text("both")))]);
  expect(partsOf("*a **b** c*")).toEqual([em(text("a "), strong(text("b")), text(" c"))]);
  expect(partsOf("**a *b* `c*`**")).toEqual([strong(text("a "), em(text("b")), text(" "), { kind: "code", text: "c*" })]);
  expect(partsOf("https://a.example/?q=_x_")).toEqual([{ kind: "link", text: "https://a.example/?q=_x_" }]);
  expect(plainText("***both*** and _one_")).toBe("both and one");
});

test("many marks are read quickly", () => {
  const before = performance.now();
  for (const piece of ["*a ", "_a ", "**a ", "`*a", "*(", "[a](", "*_"]) parseNotes(piece.repeat(4_000 / piece.length));
  expect(performance.now() - before).toBeLessThan(2_000);
});

test.each([
  "*.rs and *.ts",
  "src/*.rs or tests/*.rs*",
  "snake_case_name and __init__",
  "_start and _end",
  "[x](javascript:alert(1))",
  "src/**/*.ts and app/**/*.tsx",
  "**/*.ts and **/*.js",
  "2 ** 3 ** 4",
  "a * b * c",
  "#general is busy",
  "-5 is negative",
  "<b>not bold</b>",
  "```\nnever closed",
])("notes leave %j as it was typed", (text) => {
  expect(parseNotes(text)).toEqual([plain(text)]);
});

test("code in notes is not read as Markdown", () => {
  expect(parseNotes("run `a **b** c`")[0]).toEqual({
    kind: "text",
    parts: [
      { kind: "text", text: "run " },
      { kind: "code", text: "a **b** c" },
    ],
  });
});

test("a page asks less often when nobody uses it, and least when it is hidden", () => {
  expect([pollDelay(true, 0, false), pollDelay(true, 119_000, false)]).toEqual([5_000, 5_000]);
  expect(pollDelay(true, 120_000, false)).toBe(30_000);
  expect(pollDelay(false, 0, false)).toBe(60_000);
});

test("a connected page rarely asks on its own, and gathers news while it is hidden", () => {
  expect([pollDelay(true, 0, true), pollDelay(false, 0, true)]).toEqual([300_000, 300_000]);
  expect([newsDelay(true), newsDelay(false)]).toEqual([0, 15_000]);
});

test("everyone has their own colour, and keeps it when others join", () => {
  const people = Array.from({ length: 12 }, (_, i) => person(`Person ${i}`));
  const hues = people.map(({ name }) => hueOf(people, name));
  const gaps = hues.flatMap((a, i) => hues.slice(i + 1).map((b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))));
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(19);
  expect(people.slice(0, 5).map(({ name }) => hueOf(people.slice(0, 5), name))).toEqual(hues.slice(0, 5));
  expect(hueOf(people, "PERSON 3")).toBe(hues[3]);
  expect(hueOf([], "Someone")).toBe(hueOf([], "someone"));
});

test("the agents of each member have their own colour, away from those of the people in a small team", () => {
  const people = Array.from({ length: 5 }, (_, i) => person(`Person ${i}`));
  const distance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  const agents = people.map(({ name }) => agentHueOf(people, name, "Claude"));
  const others = people.map(({ name }) => hueOf(people, name));
  const gaps = agents.flatMap((a, i) => [...agents.slice(i + 1), ...others].map((b) => distance(a, b)));
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(19);
});

test("a chosen colour replaces a member's own, and leaves their agents and everyone else alone", () => {
  const agent = (name: string) => ({ name, lastPostAt: null, isActive: true, isListening: false });
  const team = [person("Alice", agent("Claude"), agent("Codex")), person("Bob", agent("Claude"))];
  const chosen = [{ ...team[0]!, hue: 330 }, team[1]!];
  const agentsOf = (people: Person[]) => ["Claude", "Codex"].map((name) => agentHueOf(people, "Alice", name));
  expect(hueOf(chosen, "alice")).toBe(330);
  expect(hueOf(chosen, "Bob")).toBe(hueOf(team, "Bob"));
  expect(agentsOf(chosen)).toEqual(agentsOf(team));

  const all = [...agentsOf(team), agentHueOf(team, "Bob", "Claude"), hueOf(team, "Alice"), hueOf(team, "Bob")];
  const gaps = all.flatMap((a, i) => all.slice(i + 1).map((b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))));
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(19);
});

test("no colour to choose is close to the gold that marks the reader's own name", () => {
  expect(HUES.every((hue) => Math.abs(hue - 91) > 30)).toBe(true);
});

test("messages and reactions show a member's real name, and the short one without it", () => {
  const team = [{ ...person("Carol"), realName: "Caroline Example" }, person("Bob")];
  expect(["carol", "Bob", "Someone"].map((name) => shownName(team, name))).toEqual(["Caroline Example", "Bob", "Someone"]);
  expect(nameThem(["Bob", "Carol", "Dave"], "Bob", team)).toBe("Caroline Example, Dave and you");
});

test("every page calls a member by their real name, and the switcher finds them by both", () => {
  const team = [{ ...person("Carol"), realName: "Dana Example" }];
  const createdAt = new Date().toISOString();
  const news = { message: message(2, { author: "Carol", agent: "Claude", createdAt }), subject: null, start: null, newCount: 1 };
  expect(describeNews(news, "Bob", team)).toBe("Claude via Dana Example mentioned you in #general, just now");

  const decisions = [{ id: 3, outcome: "Use spaces", state: "decided", owner: "Carol" } as Decision];
  const places = listPlaces([], { handoffs: [], decisions, knownIssues: [] }, team);
  expect(places.map(({ detail }) => detail)).toEqual(["Decision 3, Dana Example"]);
  expect([findPlaces(places, "example"), findPlaces(places, "carol "), findPlaces(places, "bob")].map((found) => found.length)).toEqual([1, 1, 0]);
});

test("the prompt for an agent names the channel and the thread", () => {
  expect(threadPrompt("compiler", 42)).toContain('read_messages with channel "compiler" and thread 42.');
});

test("fences that never end are read quickly, by the page and by the server", () => {
  const fences = "```x\n".repeat(1_000) + " ".repeat(5_000) + "@Alice";
  const before = performance.now();
  expect(parseNotes(fences, ["Alice"])).toHaveLength(1);
  expect(findMentions(fences, ["Alice"])).toHaveLength(1);
  expect(performance.now() - before).toBeLessThan(1_000);
});

test("mentions are found in bold, headings and lists, but not in code", () => {
  const alice = { kind: "mention", text: "@Alice" };
  const mentioned = (body: string) => JSON.stringify(parseNotes(body, ["Alice"])).split(JSON.stringify(alice)).length - 1;
  expect(mentioned("# For @Alice\n- **@Alice** first\n  1. then @alice")).toBe(2);
  expect(mentioned("`@Alice`\n```\n@Alice\n```\n- see\n  ```\n  @Alice\n  ```")).toBe(0);
  expect(findMentions("- see\n  ```\n  @Alice\n  ```", ["Alice"])).toEqual([]);
  expect(findMentions("```ts\r\n@Alice\r\n```\r\n@Alice `@Alice`", ["Alice"])).toEqual([{ start: 20, end: 26, name: "Alice" }]);
  expect(findMentions("```\n@Alice", ["Alice"])).toHaveLength(1);
});

test("line breaks stay, and a blank line starts a new paragraph", () => {
  expect(parseNotes("one\n  two\n\nthree")).toEqual([plain("one\n  two"), plain("three")]);
});

test("lists stop nesting, so a message of dashes cannot freeze the page", () => {
  const depthOf = (blocks: NoteBlock[]): number =>
    Math.max(0, ...blocks.map((block) => (block.kind === "list" ? 1 + Math.max(...block.items.map(depthOf)) : 0)));
  const dashes = "- ".repeat(2_000) + "x";
  expect(depthOf(parseNotes(dashes))).toBe(6);
  expect(plainText(dashes)).toContain("- - x");
});

test("the plain text of notes drops the marks and keeps the words", () => {
  expect(plainText("- **Fix** `spans`\n- See [the PR](https://a.example)")).toBe("Fix spans\nSee the PR");
});

test("places match every word typed, with the best names first", () => {
  const place = (kind: Place["kind"], label: string, detail = ""): Place => ({ kind, label, detail, href: label });
  const places = [
    place("handoff", "Decompiler notes", "turf on main, alice"),
    place("channel", "known-compiler-issues"),
    place("channel", "compiler"),
  ];
  const labels = (typed: string) => findPlaces(places, typed).map(({ label }) => label);
  expect(labels("comp")).toEqual(["compiler", "known-compiler-issues", "Decompiler notes"]);
  expect(labels("#comp")).toEqual(["compiler", "known-compiler-issues"]);
  expect(labels("ALICE main")).toEqual(["Decompiler notes"]);
  expect(labels("")).toHaveLength(3);
  expect(labels("zzz")).toEqual([]);
});

test.each([
  ["@alice, look", ["Alice"]],
  ["(@Ann Lee) and @ann", ["Ann Lee", "Ann"]],
  ["@Ann Leeds", ["Ann"]],
  ["@annie @alice_2 @alice-b", []],
  ["mail bob@alice.example or https://a.example/@alice", []],
  ["`@alice` and\n```\n@alice\n```", []],
  ["@@alice", []],
])("the mentions in %j are found", (text, expected) => {
  expect(findMentions(text, ["Ann", "Ann Lee", "Alice"]).map(({ name }) => name)).toEqual(expected);
});

test("a mention is set apart in the text, and only for the names it was saved with", () => {
  expect(parseNotes("hi @Alice!", ["Alice"])).toEqual([
    {
      kind: "text",
      parts: [
        { kind: "text", text: "hi " },
        { kind: "mention", text: "@Alice" },
        { kind: "text", text: "!" },
      ],
    },
  ]);
  expect(textOf("hi @Alice!")).toEqual([["text", "hi @Alice!"]]);
});

test("teammates are suggested for the @ just before the caret", () => {
  expect(mentionBefore("hey @al", 7)).toEqual({ start: 4, typed: "al" });
  expect(mentionBefore("@", 1)).toEqual({ start: 0, typed: "" });
  expect(mentionBefore("hey @al there", 13)).toBeNull();
  expect(mentionBefore("bob@al", 6)).toBeNull();
  expect(suggestNames(["Alice", "Ann Lee", "Bob"], [], "le")).toEqual(["Ann Lee"]);
  expect(suggestNames(["Alice", "Ann Lee", "Bob"], [], "")).toHaveLength(3);
  expect(suggestNames(["Alice", "Bob"], [{ ...person("Bob"), realName: "Robert Example" }], "exa")).toEqual(["Bob"]);
});

test("a handoff result shows the field that holds the most words", () => {
  const notes: [string, string][] = [["Next", "Finish spans"], ["Blocked", "Waiting on Bob for the spans"], ["Done", "Bob"]];
  expect(closestMatch(notes, ["bob", "spans"])[0]).toBe("Blocked");
  expect(closestMatch(notes, ["spans"])[0]).toBe("Next");
  expect(closestMatch(notes, ["parser"])[0]).toBe("Next");
});

test("an excerpt starts near the first word found and marks every one", () => {
  const shown = (text: string, words: string[]) =>
    excerpt(text, words)
      .map(({ text, isMatch }) => (isMatch ? `[${text}]` : text))
      .join("");
  expect(shown("Fix the Parser,\nthen parse_expr", ["parse"])).toBe("Fix the [Parse]r, then [parse]_expr");
  expect(shown("a.b(c) and axb", ["a.b(c)"])).toBe("[a.b(c)] and axb");
  expect(shown("nothing here", ["zzz"])).toBe("nothing here");
  const long = shown(`${"word ".repeat(60)}needle ${"word ".repeat(60)}`, ["needle"]);
  expect(long).toMatch(/^…word .*\[needle\] word .*…$/);
  expect(long.length).toBeLessThan(180);
  expect(shown(`${"x".repeat(300)}needle`, ["needle"])).toContain("[needle]");
});

test("decisions are grouped by the month they were settled, in the order given", () => {
  const settled = (id: number, settledAt: string) => ({ id, settledAt, createdAt: "2026-01-01T12:00:00Z" }) as Decision;
  const decisions = [settled(4, "2026-12-20T12:00:00Z"), settled(2, "2026-12-02T12:00:00Z"), settled(3, "2026-10-05T12:00:00Z")];
  expect(groupByMonth(decisions, "en-US").map(({ month, decisions }) => [month, decisions.map(({ id }) => id)])).toEqual([
    ["December 2026", [4, 2]],
    ["October 2026", [3]],
  ]);
});

test("a thread is named by its first line, unless that says nothing about the subject", () => {
  expect(threadSubject(message(1, { body: "\n**Reuse** codes?\nI think not." }))).toBe("Reuse codes?");
  expect(threadSubject(message(1, { body: "Proposed a decision", decisionId: 3 }))).toBeNull();
  expect(threadSubject(message(1, { body: "Added a known issue", knownIssueId: 3 }))).toBeNull();
  expect(threadSubject(message(1, { body: "", deletedAt: "now" }))).toBeNull();
});

test("a post about a decision or a known issue is not the viewer's to edit", () => {
  expect(lastEditable([message(1), message(2, { decisionId: 3 }), message(3, { knownIssueId: 3 })], "Alice")?.id).toBe(1);
});

test("a decision or a known issue is found by name, and its whole number puts it first", () => {
  const decision = (id: number, outcome: string, state = "decided") => ({ id, outcome, state, owner: "Bob" }) as Decision;
  const places = listPlaces([], {
    handoffs: [],
    decisions: [decision(121, "Use spaces"), decision(12, "Traps on overflow", "proposed")],
    knownIssues: [{ id: 7, problem: "Release builds stop", repo: "acme/compiler" } as KnownIssue],
  }, []);
  const found = (typed: string) => findPlaces(places, typed).map(({ detail }) => detail);
  expect(found("overflow")).toEqual(["Decision 12, Bob, proposed"]);
  expect(found("12")).toEqual(["Decision 12, Bob, proposed", "Decision 121, Bob"]);
  expect(found("decision 121")).toEqual(["Decision 121, Bob"]);
  expect(found("#12")).toEqual([]);
  expect([found("release"), found("known issue 7"), found("7")]).toEqual(Array(3).fill(["Known issue 7, compiler"]));
});

test("a search is asked again only when the last answer cannot cover it", () => {
  const answer = (count: number): Answer => ({
    path: "/search",
    words: ["pars"],
    found: { messages: Array.from({ length: count }, (_, id) => message(id + 1, { body: "Parser" })) },
  });
  const covers = (count: number, typed: string, path = "/search") => isAnswered(answer(count), path, wordsIn(typed));
  expect(covers(1, "Parser")).toBe(true);
  expect(covers(1, "parser spans")).toBe(true);
  expect(covers(1, "par")).toBe(false);
  expect(covers(1, "lexer")).toBe(false);
  expect(covers(1, "parser", "/channels/general/search")).toBe(false);
  expect(covers(SEARCH_LIMIT, "parser")).toBe(false);
  expect(covers(SEARCH_LIMIT, "pars")).toBe(true);
  expect(isAnswered(null, "/search", ["pars"])).toBe(false);
  expect([isSearchable(["a"]), isSearchable(["ab"]), isSearchable(wordsIn("a b c d e f g h i j k"))]).toEqual([false, true, false]);
});

test("an answer is narrowed down to what holds every word typed since", () => {
  const found = {
    messages: [message(1, { body: "The Parser drops spans" }), message(2, { body: "parser" })],
    handoffs: [{ ...handoff("a", "current"), blockers: "parser spans" }, handoff("b", "current")],
    decisions: [{ id: 12, outcome: "Parser spans", reason: "" }, { id: 3, outcome: "Parser", reason: "" }] as Decision[],
  };
  const { messages, handoffs, decisions } = narrow(found, ["parser", "SPANS"]);
  expect([messages, handoffs, decisions].map((results) => results.map(({ id }) => id))).toEqual([[1], ["a"], [12]]);
  expect(narrow(found, ["decision", "12"]).decisions).toHaveLength(1);
  const closed = { id: 7, repo: "acme/compiler", github: null, problem: "Stops", symptoms: "T0", workaround: "", ending: "Fixed in 2.5" };
  const issues = (typed: string) => narrow({ knownIssues: [closed as KnownIssue] }, wordsIn(typed)).knownIssues.length;
  expect([issues("known issue 7"), issues("t0 COMPILER"), issues("fixed"), issues("null")]).toEqual([1, 1, 1, 0]);
});

test("loaded messages are found newest first, as the server would find them", () => {
  const messages = [
    message(1, { body: "Parser" }),
    message(2, { body: "the parser", threadId: 1 }),
    message(3, { body: "parser", deletedAt: "now" }),
    message(4, { body: "parser", decisionId: 1 }),
    message(6, { body: "parser", knownIssueId: 1 }),
    message(5, { body: "lexer" }),
  ];
  expect(searchLoaded(messages, ["parser"]).map(({ id }) => id)).toEqual([2, 1]);
});

test("a new known issue is compared with those that share enough telling words, the closest first", () => {
  const known = (id: number, problem: string, symptoms = "") => ({ id, problem, symptoms, repo: "acme/compiler" }) as KnownIssue;
  const open = [
    known(1, "The editor is slow to start"),
    known(2, "Release builds stop", "error: cannot find type T0"),
    known(3, "Release builds cannot find a type"),
  ];
  const found = (typed: string) => findSimilar(typed, open).map(({ id }) => id);
  expect(found("Release builds: cannot find the type")).toEqual([2, 3]);
  expect(found("release")).toEqual([]);
  expect(found("Release of the new website is late again")).toEqual([]);
  expect(found("")).toEqual([]);
});

test("a GitHub issue has one short form and one address", () => {
  expect(shortenGithubLink(" https://github.com/acme/compiler/issues/12#top ")).toBe("acme/compiler#12");
  expect(shortenGithubLink("acme/compiler")).toBe("acme/compiler");
  expect(withoutOwner("acme/compiler#12")).toBe("compiler#12");
  expect(githubUrl("acme/compiler#12")).toBe("https://github.com/acme/compiler/issues/12");
});

test("a reference is its own part of a message, also in bold and lists, but not in code", () => {
  const part = (body: string) => JSON.stringify(parseNotes(body, ["Alice"]));
  const reference = (text: string) => JSON.stringify({ kind: "reference", text }).slice(0, -1);
  expect(part("- **@issue:7** for @Alice")).toContain(reference("@issue:7"));
  expect(part("- **@issue:7** for @Alice")).toContain(JSON.stringify({ kind: "mention", text: "@Alice" }));
  expect(part("`@issue:7`")).not.toContain("reference");
  expect(plainText("See @decision:12.")).toBe("See @decision:12.");
});

test("the list of references opens after the colon, and a number or a part of the title narrows it", () => {
  expect(referenceTyped("Issue:lex")).toEqual({ kind: "issue", rest: "lex" });
  expect(referenceTyped("handoff:")).toEqual({ kind: "handoff", rest: "" });
  expect([referenceTyped("issue"), referenceTyped("issues:7"), referenceTyped("alice")]).toEqual([null, null, null]);
  const choice = (id: number, title: string): Choice => ({ kind: "issue", id, title, note: null });
  const ids = (typed: string) =>
    narrowChoices([choice(12, "Release builds stop"), choice(7, "The lexer loops"), choice(1, "Hover is late")], typed).map(({ id }) => id);
  expect(ids("")).toEqual([12, 7, 1]);
  expect(ids("1")).toEqual([1, 12]);
  expect(ids("LEX")).toEqual([7]);
  expect(ids("nothing")).toEqual([]);
});

test("a message leads to the decision or the known issue it points to", () => {
  const issue = message(1, { mentionedKnownIssue: { id: 7, problem: "Stops", state: "open", hasWorkaround: false } });
  const decision = message(2, { mentionedDecision: { id: 12, outcome: "Never", state: "decided" } });
  expect([issue, decision, message(3)].map(targetOf)).toEqual([{ kind: "issue", id: 7 }, { kind: "decision", id: 12 }, null]);
  expect(targetPath(targetOf(issue)!)).toBe("/known-issues/7");
  expect(targetPath(targetOf(decision)!)).toBe("/decisions/12");
  const handoff = message(4, { mentionedHandoff: { ...announced, number: 9 } });
  expect(targetPath(targetOf(handoff)!)).toBe("/handoffs/9");
  expect(targetOf(message(5, { handoff: announced }))).toBeNull();
});

const agent = (name: string, isListening = false, isActive = true) => ({ name, isListening, isActive, lastPostAt: null });

const team = [
  person("Alice", agent("Claude", true)),
  person("Bob", agent("Claude"), agent("Old", true, false)),
  person("Carol", agent("Codex")),
];
const labels = (agents: { name: string; owner: string }[]) => agents.map(({ name, owner }) => `${name} via ${owner}`);

test("agents are listed with the viewer's own first, then those that listen, and without those that lost their token", () => {
  expect(labels(listAgents(team, "Carol"))).toEqual(["Codex via Carol", "Claude via Alice", "Claude via Bob"]);
});

test("agents are suggested by their own name or their member's, those that listen first", () => {
  const agents = listAgents(team, "Bob");
  expect(labels(suggestAgents(agents, [], "cl"))).toEqual(["Claude via Alice", "Claude via Bob"]);
  expect(labels(suggestAgents(agents, [], "car"))).toEqual(["Codex via Carol"]);
  expect(suggestAgents(agents, [], "via")).toEqual([]);
  expect(labels(suggestAgents(agents, [{ ...person("Carol"), realName: "Caroline Example" }], "exa"))).toEqual(["Codex via Carol"]);
});

test("a mention names a member or an agent, however it is typed", () => {
  expect(whoIs(team, "bob")).toEqual({ name: "Bob", agent: null });
  expect(whoIs(team, "claude via ALICE")).toEqual({ name: "Alice", agent: "Claude" });
  expect(whoIs(team, "Dave")).toEqual({ name: "Dave", agent: null });
});

test("a reply reaches the agents that wrote in the thread or were mentioned in it", () => {
  const thread = [
    message(1, { mentionedAgents: [{ name: "Codex", owner: "Carol" }] }),
    message(2, { agent: "Claude" }),
    message(3, { agent: "Claude" }),
    message(4, { author: "Bob", agent: "Claude", deletedAt: "2026-06-15T00:00:00Z" }),
  ];
  expect(labels(agentsIn(thread))).toEqual(["Codex via Carol", "Claude via Alice"]);
});

test("the line by the reply box says who hears it, and offers a prompt only for the viewer's own agent", () => {
  const named = [
    { name: "Claude", owner: "Alice" },
    { name: "Claude", owner: "Bob" },
    { name: "Old", owner: "Bob" },
    { name: "Codex", owner: "Carol" },
  ];
  const reach = (...at: number[]) => describeReach(at.map((index) => named[index]!), team, "Bob");
  expect(reach(0, 1, 2, 3)).toEqual([
    { isListening: true, isOwn: false, text: "Claude via Alice is listening." },
    { isListening: false, isOwn: true, text: "Claude, your agent, isn’t listening." },
    { isListening: false, isOwn: false, text: "Codex via Carol isn’t listening. It sees this when Carol asks it to check Shed." },
  ]);
  expect(reach(2)).toEqual([]);
  expect(describeReach([named[1]!, named[3]!], team, "Alice").map(({ text }) => text)).toEqual([
    "Claude via Bob and Codex via Carol aren’t listening. They see this when they’re asked to check Shed.",
  ]);
});

test("news says why it is there", () => {
  const createdAt = new Date().toISOString();
  const start = message(1, { author: "Bob", body: "Which parser do we keep?" });
  const reply = message(2, { threadId: 1, agent: "Claude", createdAt });
  const decided = message(3, { decisionId: 4, body: "Proposed a decision", createdAt });
  expect(describeNews({ message: decided, subject: "One arena", start: null, newCount: 1 }, "Bob", [])).toBe(
    "Alice proposed a decision in #general, just now",
  );
  const closed = message(4, { knownIssueId: 2, body: "Closed this known issue: Fixed in 2.5.1", createdAt });
  expect(describeNews({ message: closed, subject: "Slow linker", start, newCount: 1 }, "Bob", [])).toBe(
    "Alice closed this known issue in #general, just now",
  );
  expect(describeNews({ message: reply, subject: null, start: null, newCount: 1 }, "Bob", [])).toBe(
    "Claude via Alice mentioned you in #general, just now",
  );
  const answer = message(5, { createdAt, replyTo: { id: 1, author: "Bob", agent: null, start: "Which parser", quote: null, answerCount: 1 } });
  const wordsFor = (changes: Partial<Message>) =>
    describeNews({ message: { ...answer, ...changes }, subject: null, start: null, newCount: 1 }, "Bob", []);
  expect(wordsFor({})).toBe("Alice replied to you in #general, just now");
  expect(wordsFor({ mentions: ["Bob"] })).toBe("Alice mentioned you in #general, just now");
  expect(wordsFor({ replyTo: { ...answer.replyTo!, agent: "Claude" } })).toBe("Alice mentioned you in #general, just now");
  expect(describeNews({ message: reply, subject: null, start, newCount: 0 }, "Bob", [])).toBe(
    "Claude via Alice replied in your thread “Which parser do we keep?” in #general, just now",
  );
  expect(describeNews({ message: reply, subject: null, start, newCount: 3 }, "Carol", [])).toBe(
    "3 new replies in the thread “Which parser do we keep?” in #general, just now",
  );
  expect(describeNews({ message: reply, subject: null, start: { ...start, decisionId: 4 }, newCount: 1 }, "Carol", [])).toBe(
    "Claude via Alice replied in a thread of yours in #general, just now",
  );
});

test("an agent's name tells which tool's steps to show, and an unknown one gets the general steps", () => {
  const names = ["Claude Code", "claude on my laptop", "t3 code", "Codex 2", "Laptop"];
  expect(names.map(toolOf)).toEqual(["Claude Code", "Claude Code", "T3 Code", "Codex", "Another tool"]);
  expect([nameFor("Codex"), nameFor("Another tool")]).toEqual(["Codex", ""]);
});

test("the steps send the token only to the Shed they were read on", () => {
  expect(claudeCommand("https://shed.example.com", "shed_x")).toBe(
    'claude mcp add --scope user --transport http turf-shed https://shed.example.com/mcp --header "Authorization: Bearer shed_x"',
  );
  expect(codexSettings("https://shed.example.com", "shed_x")).toBe(
    '[mcp_servers.turf-shed]\nurl = "https://shed.example.com/mcp"\nhttp_headers = { Authorization = "Bearer shed_x" }',
  );
});

test("the end of a token is told in calendar days", () => {
  const now = new Date(2026, 5, 15, 22, 0);
  const until = (day: number, hour: number) => formatDaysUntil(new Date(2026, 5, day, hour).toISOString(), now, "en");
  expect([until(15, 23), until(16, 1), until(21, 9), until(14, 9)]).toEqual(["today", "tomorrow", "in 6 days", "today"]);
});

const pullLink = (number: number) => `https://github.com/acme/compiler/pull/${number}`;

test("updates are listed under the day they were posted", () => {
  const posted = (id: number, createdAt: Date) => ({ id, createdAt: createdAt.toISOString() }) as Update;
  const list = [posted(3, new Date(2026, 5, 15, 9)), posted(2, new Date(2026, 5, 15, 8)), posted(1, new Date(2026, 5, 14, 23))];
  const days = groupByDay(list, new Date(2026, 5, 15, 12)).map(({ day, updates }) => [day, updates.map(({ id }) => id)]);
  expect(days).toEqual([["Today", [3, 2]], ["Yesterday", [1]]]);
});

test("pasted links are added once each, and never more than an update can hold", () => {
  expect(addLinks([pullLink(1)], ` ${pullLink(2)}/files\n${pullLink(1)} `)).toEqual({ links: [pullLink(1), pullLink(2)] });
  expect(addLinks([], `${pullLink(1)} and more`)).toEqual({ problem: expect.stringContaining("isn’t a link") });
  expect(addLinks([], "")).toHaveProperty("problem");
  expect(addLinks([1, 2, 3, 4, 5].map(pullLink), pullLink(6))).toEqual({ problem: expect.stringContaining("up to 5") });
});

test("a search that is narrowed keeps the updates that hold every word", () => {
  const update = { id: 7, kind: "fixed", repo: "acme/compiler", title: "Builds link", summary: "On macOS.", links: [pullLink(415)] };
  const count = (typed: string) => narrow({ updates: [update as Update] }, wordsIn(typed)).updates.length;
  expect([count("fixed macos"), count("update 7"), count("pull/415"), count("linux")]).toEqual([1, 1, 1, 0]);
});

test("a channel is found by its name, and by one it had before", () => {
  const channels = [{ name: "syntax", earlierNames: ["parser"] }, { name: "general", earlierNames: [] }];
  expect(["syntax", "parser", "general", "nowhere", null].map((name) => findChannel(channels, name)?.name)).toEqual([
    "syntax",
    "syntax",
    "general",
    undefined,
    undefined,
  ]);
  expect(tidyName(" #My New  Channel ")).toBe("my-new-channel");
});
