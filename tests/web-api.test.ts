import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { createDraft, getHandoff, publishDraft, updateDraft } from "../src/handoffs.ts";
import { SEARCH_LIMIT } from "../src/search.ts";
import { app } from "./app.ts";
import { addToken, db, resetDatabase } from "./database.ts";

const ORIGIN = "http://localhost:8787";

const alice = { memberId: "alice", agent: "Claude", tokenId: null };
const bob = { memberId: "bob", agent: "Claude", tokenId: null };

const content = {
  repo: "example/compiler",
  branch: "main",
  commit: "a".repeat(40),
  pushed: true,
  done: "",
  inProgress: "",
  next: "Add codegen.",
  blockers: "",
  gotchas: "",
};

async function call(member: string, method: string, path: string, body?: unknown, origin: string | null = ORIGIN) {
  const response = await app.request(
    `${ORIGIN}/api${path}`,
    {
      method,
      headers: origin === null ? {} : { Origin: origin },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    { ...env, LOCAL_LOGIN_EMAIL: `${member}@example.com` },
  );
  const isJson = response.headers.get("Content-Type")?.startsWith("application/json");
  return { status: response.status, body: isJson ? await response.json<any>() : null };
}

beforeEach(async () => {
  await resetDatabase();
  await db.prepare("UPDATE members SET email = 'bob@example.com' WHERE id = 'bob'").run();
});

test("a person reads their own drafts and the team's published handoffs", async () => {
  const draft = await createDraft(db, alice, content);
  expect((await call("alice", "GET", "/handoffs")).body.handoffs).toEqual([draft]);
  expect((await call("alice", "GET", `/handoffs/${draft.id}`)).body.handoff).toEqual(draft);
  expect((await call("bob", "GET", "/handoffs")).body.handoffs).toEqual([]);
  expect((await call("bob", "GET", `/handoffs/${draft.id}`)).status).toBe(404);

  await publishDraft(db, "alice", draft.id, null, draft.revision);
  expect((await call("bob", "GET", `/handoffs/${draft.id}`)).body.handoff.state).toBe("current");
});

test("the answers to a message can be read by its id", async () => {
  const posted = (await call("alice", "POST", "/channels/general/messages", { body: "Is main frozen?" })).body.message;
  const answer = { body: "Yes", replyTo: posted.id, quote: "main frozen" };
  const { message } = (await call("bob", "POST", "/channels/general/messages", answer)).body;
  const { status, body } = await call("alice", "GET", `/messages/${posted.id}/answers`);
  expect({ status, body }).toMatchObject({ status: 200, body: { messages: [{ id: message.id, replyTo: { quote: "main frozen" } }] } });
  expect((await call("alice", "GET", "/messages/999999/answers")).status).toBe(404);
  expect((await call("alice", "GET", "/messages/x/answers")).status).toBe(404);
});

test("a person renames a channel, and its old name still leads to it", async () => {
  await call("alice", "POST", "/channels", { name: "parser" });
  await call("alice", "POST", "/channels/parser/messages", { body: "Hi" });
  expect(await call("bob", "PATCH", "/channels/parser", { name: "syntax" })).toEqual({ status: 200, body: { name: "syntax" } });
  const { channels } = (await call("alice", "GET", "/channels")).body;
  expect(channels.at(-1)).toMatchObject({ name: "syntax", earlierNames: ["parser"] });
  for (const name of ["syntax", "parser"]) {
    expect((await call("alice", "GET", `/channels/${name}/messages`)).body.messages).toMatchObject([{ body: "Hi", channel: "syntax" }]);
  }
  expect((await call("bob", "PATCH", "/channels/syntax", { name: "general" })).status).toBe(409);
  expect((await call("bob", "POST", "/channels", { name: "parser" })).status).toBe(409);
  expect((await call("bob", "PATCH", "/channels/syntax", { name: "Not a name" })).status).toBe(400);
  expect((await call("bob", "PATCH", "/channels/nowhere", { name: "somewhere" })).status).toBe(404);
});

test("updates are counted as new until they are read, and only the member behind one can change it", async () => {
  const content = { kind: "added", title: "Ranges work", summary: "In match arms.", repo: "acme/compiler" };
  const posted = await call("alice", "POST", "/updates", content);
  expect(posted).toMatchObject({ status: 201, body: { update: { author: "Alice", links: [] }, url: expect.stringMatching(/\/updates\/\d+$/) } });
  const { id, revision } = posted.body.update;
  const newFor = async (name: string) => (await call(name, "GET", "/channels")).body.newUpdates;
  expect([await newFor("alice"), await newFor("bob")]).toEqual([0, 1]);
  expect((await call("bob", "GET", "/channels/general/updates?after=0")).body.newUpdates).toBe(1);
  expect((await call("bob", "POST", "/updates/read", { id })).status).toBe(204);
  expect(await newFor("bob")).toBe(0);
  expect((await call("bob", "POST", "/updates/read", { id: "all" })).status).toBe(400);

  expect((await call("bob", "GET", "/updates")).body.updates).toMatchObject([{ id }]);
  expect((await call("bob", "GET", "/search?q=ranges")).body.updates).toMatchObject([{ id }]);
  expect((await call("bob", "PATCH", `/updates/${id}`, { revision, title: "Mine" })).status).toBe(404);
  expect((await call("bob", "DELETE", `/updates/${id}`)).status).toBe(404);
  expect((await call("alice", "PATCH", `/updates/${id}`, { revision, title: "Better" })).body.update.title).toBe("Better");
  expect(await call("alice", "PATCH", `/updates/${id}`, { revision, title: "Late" })).toMatchObject({ status: 409, body: { update: { title: "Better" } } });
  expect((await call("alice", "DELETE", `/updates/${id}`)).status).toBe(204);
  expect((await call("bob", "GET", `/updates/${id}`)).status).toBe(404);
});

test("a person publishes the draft they read, and it still names the agent that wrote it", async () => {
  const draft = await createDraft(db, alice, content);
  const { status, body } = await call("alice", "POST", `/handoffs/${draft.id}/publish`, {
    replaces: null,
    revision: draft.revision,
  });

  expect(status).toBe(200);
  expect(body.handoff).toMatchObject({ ...content, author: "Alice", agent: "Claude", state: "current" });
});

test("a draft that changed after it was read is not published, and comes back as it is now", async () => {
  const read = await createDraft(db, alice, content);
  const edited = await updateDraft(db, alice, read.id, { next: "Something else." });

  const response = await call("alice", "POST", `/handoffs/${read.id}/publish`, { replaces: null, revision: read.revision });
  expect(response.status).toBe(409);
  expect(response.body.draft).toEqual(edited);
  expect((await getHandoff(db, "alice", read.id))?.state).toBe("draft");
});

test("publishing over an unseen handoff returns the current one", async () => {
  const draft = await createDraft(db, alice, content);
  const other = await createDraft(db, bob, content);
  await publishDraft(db, "bob", other.id, null, other.revision);

  const response = await call("alice", "POST", `/handoffs/${draft.id}/publish`, { replaces: null, revision: 1 });
  expect(response.status).toBe(409);
  expect(response.body.current.id).toBe(other.id);
});

test.each([
  ["no revision", { replaces: null }],
  ["no replaces", { revision: 1 }],
  ["no object", null],
  ["broken JSON", "{"],
])("publishing is refused with %s", async (_, body) => {
  const { id } = await createDraft(db, alice, content);
  expect((await call("alice", "POST", `/handoffs/${id}/publish`, body)).status).toBe(400);
  expect((await getHandoff(db, "alice", id))?.state).toBe("draft");
});

test("only the author can publish or discard a draft", async () => {
  const { id } = await createDraft(db, alice, content);
  expect((await call("bob", "POST", `/handoffs/${id}/publish`, { replaces: null, revision: 1 })).status).toBe(404);
  expect((await call("bob", "DELETE", `/handoffs/${id}`)).status).toBe(404);

  expect((await call("alice", "DELETE", `/handoffs/${id}`)).status).toBe(204);
  expect(await getHandoff(db, "alice", id)).toBeNull();
});

test("a published handoff cannot be discarded", async () => {
  const { id, revision } = await createDraft(db, alice, content);
  await publishDraft(db, "alice", id, null, revision);
  expect((await call("alice", "DELETE", `/handoffs/${id}`)).status).toBe(404);
});

test.each([["https://evil.example"], ["http://localhost:9999"], ["null"], [null]])(
  "changes requested from %s are refused",
  async (origin) => {
    const { id } = await createDraft(db, alice, content);
    const body = { replaces: null, revision: 1 };
    expect((await call("alice", "POST", `/handoffs/${id}/publish`, body, origin)).status).toBe(403);
    expect((await call("alice", "DELETE", `/handoffs/${id}`, undefined, origin)).status).toBe(403);
    expect((await getHandoff(db, "alice", id))?.state).toBe("draft");
  },
);

test("the browser API cannot create or edit drafts", async () => {
  const { id } = await createDraft(db, alice, content);
  expect((await call("alice", "POST", "/handoffs", content)).status).toBe(404);
  expect((await call("alice", "PATCH", `/handoffs/${id}`, { next: "Changed" })).status).toBe(404);
});

test("drafts can be listed on their own, so published handoffs never crowd them out", async () => {
  const published = await createDraft(db, alice, content);
  await publishDraft(db, "alice", published.id, null, published.revision);
  const draft = await createDraft(db, alice, content);

  const ids = async (query: string) =>
    (await call("alice", "GET", `/handoffs${query}`)).body.handoffs.map((h: { id: string }) => h.id);
  expect(await ids("?state=draft")).toEqual([draft.id]);
  expect(await ids("?state=current")).toEqual([published.id]);
  expect((await call("bob", "GET", "/handoffs?state=draft")).body.handoffs).toEqual([]);
  expect((await call("alice", "GET", "/handoffs?state=anything")).status).toBe(400);
});

test("a person talks in a channel, catches up and marks it as read", async () => {
  const posted = await call("alice", "POST", "/channels/general/messages", { body: "Hello" });
  expect(posted.status).toBe(201);
  expect(posted.body.message).toMatchObject({ author: "Alice", agent: null });

  const updates = await call("bob", "GET", "/channels/general/updates?after=0");
  expect(updates.body.messages).toEqual([posted.body.message]);
  expect(updates.body.channels[0]).toMatchObject({ name: "general", unread: true, lastReadId: 0 });

  const { cursor } = updates.body;
  expect((await call("bob", "POST", "/channels/general/read", { cursor })).status).toBe(204);
  const next = (await call("bob", "GET", `/channels/general/updates?after=${cursor}`)).body;
  expect(next).toMatchObject({ messages: [], cursor });
  expect(next.channels[0]).toMatchObject({ unread: false, lastReadId: posted.body.message.id });

  expect((await call("bob", "POST", "/channels/general/read", { cursor: "all" })).status).toBe(400);
  expect((await call("bob", "GET", "/channels/nowhere/updates?after=0")).status).toBe(404);
});

test("a person creates a channel, once and with a valid name", async () => {
  expect(await call("alice", "POST", "/channels", { name: "compiler" })).toEqual({ status: 201, body: { name: "compiler" } });
  expect((await call("bob", "POST", "/channels", { name: "compiler" })).status).toBe(409);
  expect((await call("bob", "POST", "/channels", { name: "Two Words" })).status).toBe(400);
});

test("a person deletes only their own messages", async () => {
  const { id } = (await call("alice", "POST", "/channels/general/messages", { body: "Oops" })).body.message;
  expect((await call("bob", "DELETE", `/messages/${id}`)).status).toBe(404);
  expect((await call("alice", "DELETE", `/messages/${id}`)).status).toBe(204);
  expect((await call("alice", "DELETE", "/messages/x")).status).toBe(404);
});

test("a person edits only their own messages", async () => {
  const { id } = (await call("alice", "POST", "/channels/general/messages", { body: "Teh" })).body.message;
  const edited = await call("alice", "PATCH", `/messages/${id}`, { body: "The" });
  expect(edited).toMatchObject({ status: 200, body: { message: { id, body: "The" } } });
  expect((await call("bob", "PATCH", `/messages/${id}`, { body: "Forged" })).status).toBe(404);
  expect((await call("alice", "PATCH", `/messages/${id}`, { body: "" })).status).toBe(400);
});

test("a signed-in person sees their teammates' names and nothing else about them", async () => {
  expect(await call("alice", "GET", "/members")).toEqual({ status: 200, body: { members: ["Alice", "Bob"] } });
  expect((await call("stranger", "GET", "/members")).status).toBe(403);
});

test("a signed-in person searches messages and handoffs together", async () => {
  await call("alice", "POST", "/channels/general/messages", { body: "Codegen is next" });
  await createDraft(db, bob, content);
  const found = (member: string) => call(member, "GET", "/search?q=codegen");
  expect((await found("bob")).body).toMatchObject({ messages: [{ body: "Codegen is next" }], handoffs: [{ state: "draft" }] });
  expect((await found("alice")).body.handoffs).toEqual([]);
  expect((await found("stranger")).status).toBe(403);
  expect((await call("bob", "GET", "/search?q=a")).status).toBe(400);
});

test("a person pins and unpins a teammate's message", async () => {
  const { id } = (await call("alice", "POST", "/channels/general/messages", { body: "Rule" })).body.message;
  expect(await call("bob", "PUT", `/messages/${id}/pin`)).toMatchObject({ status: 200, body: { message: { pinnedBy: "Bob" } } });
  expect((await call("alice", "GET", "/channels/general/pins")).body.messages).toMatchObject([{ id }]);
  expect((await call("alice", "DELETE", `/messages/${id}/pin`)).status).toBe(200);
  expect((await call("alice", "GET", "/channels/general/pins")).body.messages).toEqual([]);
  expect((await call("alice", "PUT", "/messages/x/pin")).status).toBe(404);
  expect((await call("alice", "GET", "/channels/nowhere/pins")).status).toBe(404);
});

test("another site cannot post, create, edit, pin or delete in channels", async () => {
  const { id } = (await call("alice", "POST", "/channels/general/messages", { body: "Safe" })).body.message;
  for (const [method, path, body] of [
    ["POST", "/channels/general/messages", { body: "Forged" }],
    ["POST", "/channels", { name: "forged" }],
    ["PATCH", `/messages/${id}`, { body: "Forged" }],
    ["PUT", `/messages/${id}/pin`, undefined],
    ["DELETE", `/messages/${id}`, undefined],
  ] as const) {
    expect((await call("alice", method, path, body, "https://evil.example")).status).toBe(403);
  }
});

const proposal = { outcome: "Error codes are never reused", reason: "People search for them." };

test("a person proposes a decision from a thread, and a teammate settles the version they read", async () => {
  const { id: thread } = (await call("bob", "POST", "/channels/general/messages", { body: "Reuse codes?" })).body.message;
  const { decision } = (await call("alice", "POST", "/channels/general/decisions", { ...proposal, thread })).body;
  expect(await call("bob", "GET", `/decisions/${decision.id}`)).toMatchObject({
    status: 200,
    body: { decision: { author: "Alice", agent: null }, thread: { id: thread, body: "Reuse codes?", replyCount: 1 } },
  });

  const settle = (body: unknown) => call("bob", "POST", `/decisions/${decision.id}/settle`, body);
  const edited = await call("bob", "PATCH", `/decisions/${decision.id}`, { revision: decision.revision, owner: "Bob" });
  expect(await settle({ state: "decided", revision: decision.revision })).toMatchObject({
    status: 409,
    body: { decision: { owner: "Bob", state: "proposed" } },
  });
  for (const body of [{ state: "replaced", revision: 1 }, { state: "decided" }, null]) {
    expect((await settle(body)).status).toBe(400);
  }
  const { revision } = edited.body.decision;
  expect(await settle({ state: "decided", revision })).toMatchObject({
    status: 200,
    body: { decision: { state: "decided", settledBy: "Bob" } },
  });
  expect((await settle({ state: "dropped", revision })).status).toBe(409);
  expect((await call("bob", "POST", "/decisions/999/settle", { state: "decided", revision })).status).toBe(404);
});

test("a person records what was already agreed, and the older decision moves out of the list", async () => {
  const record = (body: object) => call("alice", "POST", "/channels/decisions/decisions/decided", { ...proposal, ...body });
  const older = (await record({})).body.decision;
  const newer = await record({ replaces: older.id });
  expect(newer).toMatchObject({ status: 201, body: { decision: { state: "decided", replaces: { id: older.id, owner: "Alice" } } } });
  const ids = async (query: string) =>
    (await call("bob", "GET", `/decisions${query}`)).body.decisions.map(({ id }: { id: number }) => id);
  expect(await ids("")).toEqual([newer.body.decision.id]);
  expect(await ids("?state=dropped,replaced")).toEqual([older.id]);
  expect((await call("bob", "GET", "/decisions?state=dropped,open")).status).toBe(400);
  expect((await record({ replaces: older.id })).status).toBe(400);
});

test("another site cannot settle, record, propose or change a decision, and neither can a token", async () => {
  const { decision } = (await call("alice", "POST", "/channels/decisions/decisions", proposal)).body;
  const token = await addToken("alice");
  for (const [method, path, body] of [
    ["POST", `/decisions/${decision.id}/settle`, { state: "decided", revision: decision.revision }],
    ["POST", "/channels/decisions/decisions/decided", proposal],
    ["POST", "/channels/decisions/decisions", proposal],
    ["PATCH", `/decisions/${decision.id}`, { revision: decision.revision, reason: "Forged" }],
  ] as const) {
    expect((await call("alice", method, path, body, "https://evil.example")).status).toBe(403);
    const headers = { Authorization: `Bearer ${token}`, Origin: ORIGIN };
    const signedOut = { ...env, LOCAL_LOGIN_EMAIL: "" };
    const answer = await app.request(`${ORIGIN}/api${path}`, { method, headers, body: JSON.stringify(body) }, signedOut);
    expect(answer.status).toBe(401);
  }
  expect((await call("alice", "GET", "/decisions")).body.decisions).toEqual([decision]);
});

test("the requests a page repeats say how many proposals wait for the person who owns them", async () => {
  const { decision } = (await call("alice", "POST", "/channels/general/decisions", { ...proposal, owner: "Bob" })).body;
  const counts = async (member: string) => {
    const list = await call(member, "GET", "/channels");
    const updates = await call(member, "GET", "/channels/general/updates?after=0");
    return [list.body.toDecide, updates.body.toDecide];
  };
  expect(await counts("bob")).toEqual([1, 1]);
  expect(await counts("alice")).toEqual([0, 0]);

  await call("alice", "POST", `/decisions/${decision.id}/settle`, { state: "decided", revision: decision.revision });
  expect(await counts("bob")).toEqual([0, 0]);
});

test("one request lists what a person can go to by name, without other people's drafts", async () => {
  const draft = await createDraft(db, alice, content);
  const { decision } = (await call("alice", "POST", "/channels/general/decisions", proposal)).body;
  const dropped = (await call("alice", "POST", "/channels/general/decisions", proposal)).body.decision;
  await call("alice", "POST", `/decisions/${dropped.id}/settle`, { state: "dropped", revision: dropped.revision });

  expect((await call("alice", "GET", "/places")).body).toEqual({ handoffs: [draft], decisions: [decision], knownIssues: [] });
  expect((await call("bob", "GET", "/places")).body).toEqual({ handoffs: [], decisions: [decision], knownIssues: [] });
  expect((await call("stranger", "GET", "/places")).status).toBe(403);
});

test("a search covers the reasons and numbers of decisions, and those that were dropped", async () => {
  const { decision } = (await call("alice", "POST", "/channels/general/decisions", proposal)).body;
  await call("alice", "POST", `/decisions/${decision.id}/settle`, { state: "dropped", revision: decision.revision });
  const found = async (q: string) => (await call("bob", "GET", `/search?${new URLSearchParams({ q })}`)).body.decisions;
  expect(await found("people SEARCH")).toMatchObject([{ id: decision.id, state: "dropped" }]);
  expect(await found(`decision ${decision.id}`)).toHaveLength(1);
  expect(await found("people compiler")).toEqual([]);
});

test("a search returns only so many decisions", async () => {
  for (let i = 0; i <= SEARCH_LIMIT; i++) await call("alice", "POST", "/channels/decisions/decisions", proposal);
  expect((await call("bob", "GET", "/search?q=reused")).body.decisions).toHaveLength(SEARCH_LIMIT);
});

test("a search in a channel finds its messages and replies, and nothing from another channel", async () => {
  const start = (await call("alice", "POST", "/channels/general/messages", { body: "Codegen is next" })).body.message;
  const reply = (await call("bob", "POST", "/channels/general/messages", { body: "codegen, yes", thread: start.id })).body.message;
  await call("alice", "POST", "/channels/decisions/messages", { body: "Codegen elsewhere" });

  const { body } = await call("bob", "GET", "/channels/general/search?q=CODEGEN");
  expect(body.messages.map(({ id }: { id: number }) => id)).toEqual([reply.id, start.id]);
  expect((await call("bob", "GET", "/channels/general/search?q=a")).status).toBe(400);
  expect((await call("bob", "GET", "/channels/nowhere/search?q=codegen")).status).toBe(404);
  expect((await call("stranger", "GET", "/channels/general/search?q=codegen")).status).toBe(403);
});

const knownIssue = { repo: "acme/compiler", problem: "Release builds cannot find a type" };

test("a person adds a known issue from a thread, and a teammate closes and reopens it", async () => {
  const { id: thread } = (await call("bob", "POST", "/channels/general/messages", { body: "Is it broken?" })).body.message;
  const added = await call("alice", "POST", "/channels/general/known-issues", { ...knownIssue, thread });
  expect(added).toMatchObject({ status: 201, body: { knownIssue: { author: "Alice", agent: null, threadId: thread } } });
  const { id } = added.body.knownIssue;
  expect(await call("bob", "GET", `/known-issues/${id}`)).toMatchObject({
    status: 200,
    body: { knownIssue: { id }, thread: { id: thread, body: "Is it broken?", replyCount: 1 } },
  });

  const close = (body: unknown) => call("bob", "POST", `/known-issues/${id}/close`, body);
  const reopen = () => call("alice", "POST", `/known-issues/${id}/reopen`, {});
  expect((await reopen()).status).toBe(409);
  expect((await close({})).status).toBe(400);
  expect(await close({ ending: "Fixed in 2.5.1" })).toMatchObject({
    status: 200,
    body: { knownIssue: { state: "closed", ending: "Fixed in 2.5.1", stateBy: "Bob" } },
  });
  expect(await close({ ending: "Not a bug" })).toMatchObject({ status: 409, body: { knownIssue: { ending: "Fixed in 2.5.1" } } });
  expect((await call("bob", "GET", "/known-issues")).body.knownIssues).toEqual([]);
  expect((await call("bob", "GET", "/known-issues?state=closed")).body.knownIssues).toMatchObject([{ id }]);
  expect((await call("bob", "GET", "/known-issues?state=open,closed")).body.knownIssues).toMatchObject([{ id }]);
  expect((await call("bob", "GET", "/known-issues?state=open,gone")).status).toBe(400);
  expect(await reopen()).toMatchObject({ status: 200, body: { knownIssue: { state: "open", stateBy: "Alice" } } });
  for (const action of ["close", "reopen"]) {
    expect((await call("bob", "POST", `/known-issues/999/${action}`, { ending: "Fixed" })).status).toBe(404);
  }
});

test("another site cannot add, change, close or reopen a known issue, and neither can a token here", async () => {
  const added = (await call("alice", "POST", "/channels/known-issues/known-issues", knownIssue)).body.knownIssue;
  const token = await addToken("alice");
  for (const [method, path, body] of [
    ["POST", "/channels/known-issues/known-issues", knownIssue],
    ["PATCH", `/known-issues/${added.id}`, { revision: added.revision, workaround: "Forged" }],
    ["POST", `/known-issues/${added.id}/close`, { ending: "Forged" }],
    ["POST", `/known-issues/${added.id}/reopen`, {}],
  ] as const) {
    expect((await call("alice", method, path, body, "https://evil.example")).status).toBe(403);
    const headers = { Authorization: `Bearer ${token}`, Origin: ORIGIN };
    const signedOut = { ...env, LOCAL_LOGIN_EMAIL: "" };
    const answer = await app.request(`${ORIGIN}/api${path}`, { method, headers, body: JSON.stringify(body) }, signedOut);
    expect(answer.status).toBe(401);
  }
  expect((await call("alice", "GET", "/known-issues")).body.knownIssues).toEqual([added]);
});

test("a person is told why a message with two references is not sent", async () => {
  const { id } = (await call("alice", "POST", "/channels/general/known-issues", knownIssue)).body.knownIssue;
  const post = (body: string) => call("bob", "POST", "/channels/general/messages", { body });
  const sent = await post(`Is it @issue:${id}?`);
  expect(sent).toMatchObject({ status: 201, body: { message: { mentionedKnownIssue: { id } } } });
  const refused = { status: 400, body: { problems: [expect.stringContaining("only one decision, known issue or handoff")] } };
  expect(await post(`@issue:${id} or @decision:1`)).toMatchObject(refused);
  const edit = { body: `@issue:${id} or @decision:1` };
  expect(await call("bob", "PATCH", `/messages/${sent.body.message.id}`, edit)).toMatchObject(refused);
});

test("open known issues are listed by name, and a search finds closed ones too", async () => {
  const add = async (problem: string, more = {}) =>
    (await call("alice", "POST", "/channels/general/known-issues", { ...knownIssue, problem, ...more })).body.knownIssue;
  const open = await add("Release builds stop", { symptoms: "error: cannot find type T0" });
  const closed = await add("The lexer loops");
  await call("alice", "POST", `/known-issues/${closed.id}/close`, { ending: "Fixed in 2.5.1" });
  expect((await call("bob", "GET", "/places")).body.knownIssues).toEqual([open]);
  const found = async (q: string) => (await call("bob", "GET", `/search?${new URLSearchParams({ q })}`)).body.knownIssues;
  expect(await found("t0 cannot")).toEqual([open]);
  expect(await found("2.5.1")).toMatchObject([{ id: closed.id, state: "closed" }]);
  expect(await found("nothing")).toEqual([]);
  for (let i = 0; i < SEARCH_LIMIT; i++) await add(`Release ${i}`);
  expect(await found("release")).toHaveLength(SEARCH_LIMIT);
});

test("what waits for a member comes with their news, and nobody sees another's", async () => {
  const draft = await createDraft(db, alice, content);
  const proposal = { outcome: "One arena per module", reason: "Speed" };
  const own = await call("alice", "POST", "/channels/general/decisions", { ...proposal, owner: "Bob" });
  expect(own.status).toBe(201);
  await call("alice", "POST", "/channels/general/messages", { body: "@Bob see above" });

  const forAlice = (await call("alice", "GET", "/for-you")).body;
  expect(forAlice).toEqual({ drafts: [draft], proposals: [], news: [] });
  const forBob = (await call("bob", "GET", "/for-you")).body;
  expect(forBob.drafts).toEqual([]);
  expect(forBob.proposals).toMatchObject([{ outcome: "One arena per module", owner: "Bob" }]);
  expect(forBob.news[0]).toMatchObject({ message: { body: "@Bob see above" }, subject: null, start: null, newCount: 1 });
  expect(forBob.news[1]).toMatchObject({ message: { body: "Proposed a decision" }, subject: "One arena per module" });
});

test("a signed-in person finds a leaked key and takes it out, and an agent cannot", async () => {
  const key = "hunter2-9f2c-71ab";
  const draft = await createDraft(db, alice, { ...content, gotchas: `Use ${key}` });
  await publishDraft(db, "alice", draft.id, null, draft.revision);

  const found = await call("bob", "POST", "/leaks/find", { key });
  expect(found).toMatchObject({ status: 200, body: { places: [{ kind: "handoff", number: 1, fields: ["gotchas"], count: 1 }] } });
  expect((await getHandoff(db, "bob", draft.id))?.gotchas).toContain(key);

  const authorization = `Bearer ${await addToken("alice")}`;
  for (const door of ["/v1", "/api"]) {
    const response = await app.request(
      `${ORIGIN}${door}/leaks/remove`,
      { method: "POST", headers: { authorization, Origin: ORIGIN }, body: JSON.stringify({ key }) },
      env,
    );
    expect(response.status).toBeGreaterThanOrEqual(400);
  }
  expect((await call("bob", "POST", "/leaks/remove", { key }, "https://evil.example")).status).toBe(403);
  expect((await getHandoff(db, "bob", draft.id))?.gotchas).toContain(key);

  expect((await call("bob", "POST", "/leaks/remove", { key })).body).toEqual(found.body);
  expect((await call("alice", "GET", `/handoffs/${draft.id}`)).body.handoff).toMatchObject({ gotchas: "Use [removed]", redactedBy: "Bob" });
  expect((await call("bob", "POST", "/leaks/find", { key })).body).toEqual({ places: [] });
});

test("a refused key is explained without repeating it", async () => {
  const { status, body } = await call("alice", "POST", "/leaks/find", { key: "abc123" });
  expect(status).toBe(400);
  expect(body.problems).toEqual(["key must have at least 8 characters"]);
  expect(JSON.stringify(body)).not.toContain("abc123");
});

test("a signed-in person reacts, changes it and takes it back, and an agent cannot", async () => {
  const { message } = (await call("alice", "POST", "/channels/general/messages", { body: "It ships tonight" })).body;
  const path = `/messages/${message.id}/reaction`;
  expect(await call("bob", "PUT", path, { kind: "like" })).toMatchObject({
    status: 200,
    body: { message: { id: message.id, reactions: [{ kind: "like", by: ["Bob"] }] } },
  });
  expect((await call("bob", "PUT", path, { kind: "love" })).body.message.reactions).toEqual([{ kind: "love", by: ["Bob"] }]);
  expect((await call("bob", "PUT", path, { kind: "angry" })).status).toBe(400);
  expect((await call("bob", "PUT", path, { kind: "like" }, "https://evil.example")).status).toBe(403);

  const headers = { authorization: `Bearer ${await addToken("alice")}`, Origin: ORIGIN };
  for (const door of ["/v1", "/api"]) {
    const response = await app.request(`${ORIGIN}${door}${path}`, { method: "PUT", headers, body: '{"kind":"like"}' }, env);
    expect(response.status).toBeGreaterThanOrEqual(400);
  }

  expect((await call("bob", "DELETE", path)).body.message.reactions).toEqual([]);
  expect((await call("bob", "PUT", "/messages/999999/reaction", { kind: "like" })).status).toBe(404);
  expect((await call("bob", "DELETE", "/messages/x/reaction")).status).toBe(404);
});
