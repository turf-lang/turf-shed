import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type LoggedInEnv, MAX_BODY_BYTES, requireLogin } from "./auth.ts";
import { DECISION_STATES, parseSettlement } from "./decision-input.ts";
import { CHANGE_ERRORS, countProposals, listDecisions, recordDecision, settleProposal } from "./decisions.ts";
import { parseEndpoint, parseEndpointOrNull, readDeviceState, removeDevice, removeOtherDevices, saveDevice } from "./devices.ts";
import { discardDraft, listHandoffs, publishDraft, searchHandoffs } from "./handoffs.ts";
import {
  answerPost,
  answerProposal,
  channelRoutes,
  decisionRoutes,
  draftNotFound,
  handleError,
  KEPT_BY_BROWSERS,
  knownIssueRoutes,
  limitBody,
  NO_SUCH_UPDATE,
  parseJson,
  readJson,
  readRoutes,
  updateRoutes,
} from "./http.ts";
import { IMAGE_BYTES, IMAGE_LIMIT } from "./image.ts";
import { parseImages } from "./images.ts";
import { asObject, InputError } from "./input.ts";
import { KNOWN_ISSUE_STATES } from "./known-issue-input.ts";
import { closeKnownIssue, listKnownIssues, reopenKnownIssue, type TurnResult } from "./known-issues.ts";
import { LEAK_TOPICS } from "./leak.ts";
import { findLeaks, removeLeaks } from "./leaks.ts";
import { announce, announces, connect } from "./live.ts";
import { listMembers, listPeople, setProfile, setStatus } from "./members.ts";
import { PIN_LIMIT } from "./message.ts";
import { parseRange } from "./message-input.ts";
import {
  createChannel,
  deleteMessage,
  editMessage,
  findChannelId,
  listChanges,
  listChannels,
  listPins,
  markRead,
  postMessage,
  react,
  renameChannel,
  searchMessages,
  setPinned,
  takeReactionBack,
} from "./messages.ts";
import { listNews } from "./news.ts";
import { readPicture, removePicture, savePicture } from "./pictures.ts";
import { publicKeyOf, readSigningKey } from "./push.ts";
import { parseSearch, SEARCH_LIMIT } from "./search.ts";
import { TOKEN_LIMIT } from "./token.ts";
import { createToken, listTokens, revokeToken } from "./tokens.ts";
import { changeUpdate, countNewUpdates, deleteUpdate, listUpdates, markUpdatesRead } from "./updates.ts";

const limitImages = bodyLimit({
  maxSize: IMAGE_LIMIT * IMAGE_BYTES + MAX_BODY_BYTES,
  onError: (c) => c.json({ error: "The images are too large" }, 413),
});

const NAME_TAKEN = "Another channel has this name, or had it before";
const NOT_SET_UP = "Notifications are not set up on this copy of Shed";

export const webApi = new Hono<LoggedInEnv>();

// Browsers attach the login to requests and WebSockets that other websites start, so a login alone does not show who asked.
webApi.use(async (c, next) => {
  const changesData = c.req.method !== "GET" && c.req.method !== "HEAD";
  const opensConnection = c.req.header("Upgrade") !== undefined;
  if ((changesData || opensConnection) && c.req.header("Origin") !== new URL(c.req.url).origin) {
    return c.json({ error: "This request did not come from turf-shed" }, 403);
  }
  await next();
});
webApi.use(requireLogin);
webApi.use((c, next) => (c.req.path.endsWith("/messages/with-images") ? limitImages : limitBody)(c, next));
webApi.onError(handleError);

webApi.get("/me", (c) => c.json({ name: c.var.memberName }));

webApi.patch("/me", announces("people"), async (c) =>
  c.json(await setProfile(c.env.DB, c.var.actor.memberId, await readJson(c.req.raw))),
);

webApi.put("/me/status", announces("people"), async (c) =>
  c.json(await setStatus(c.env.DB, c.var.actor.memberId, await readJson(c.req.raw))),
);

webApi.put("/me/picture", announces("people"), async (c) =>
  c.json({ picture: await savePicture(c.env.DB, c.var.actor.memberId, await c.req.arrayBuffer()) }),
);

webApi.delete("/me/picture", announces("people"), async (c) => {
  await removePicture(c.env.DB, c.var.actor.memberId);
  return c.body(null, 204);
});

webApi.get("/me/tokens", async (c) => c.json({ tokens: await listTokens(c.env.DB, c.var.actor.memberId) }));

webApi.post("/me/tokens", announces("people"), async (c) => {
  const created = await createToken(c.env.DB, c.var.actor.memberId, await readJson(c.req.raw));
  return created
    ? c.json(created, 201)
    : c.json({ error: `You can have ${TOKEN_LIMIT} tokens that work; switch one off first` }, 409);
});

webApi.delete("/me/tokens/:id", announces("people"), async (c) =>
  (await revokeToken(c.env.DB, c.var.actor.memberId, c.req.param("id")))
    ? c.body(null, 204)
    : c.json({ error: "You have no token with this id that works" }, 404),
);

// The address of a device comes in the body, because whoever has it can reach the device, and addresses are written to logs.
webApi.post("/me/devices/find", async (c) => {
  const endpoint = parseEndpointOrNull(await readJson(c.req.raw));
  const signingKey = readSigningKey(c.env);
  const state = await readDeviceState(c.env.DB, c.var.actor.memberId, endpoint);
  return c.json({ key: signingKey && publicKeyOf(signingKey), ...state });
});

webApi.put("/me/devices", async (c) => {
  if (!readSigningKey(c.env)) return c.json({ error: NOT_SET_UP }, 409);
  return c.json(await saveDevice(c.env.DB, c.var.actor.memberId, await readJson(c.req.raw)));
});

webApi.post("/me/devices/remove", async (c) => {
  await removeDevice(c.env.DB, c.var.actor.memberId, parseEndpoint(await readJson(c.req.raw)));
  return c.body(null, 204);
});

webApi.post("/me/devices/remove-others", async (c) => {
  await removeOtherDevices(c.env.DB, c.var.actor.memberId, parseEndpointOrNull(await readJson(c.req.raw)));
  return c.body(null, 204);
});

webApi.get("/live", (c) =>
  c.req.header("Upgrade")?.toLowerCase() === "websocket"
    ? connect(c.env, c.req.raw, c.var.memberName)
    : c.json({ error: "Open this address as a WebSocket" }, 426),
);

webApi.get("/people", async (c) => c.json({ people: await listPeople(c.env.DB) }));

// Browsers may keep these, or every page would load them all again. A new picture has a new address.
webApi.get("/pictures/:id", async (c) => {
  const jpeg = await readPicture(c.env.DB, c.req.param("id"));
  if (!jpeg) return c.json({ error: "There is no such picture" }, 404);
  return c.body(jpeg, 200, { "Content-Type": "image/jpeg", "Cache-Control": KEPT_BY_BROWSERS });
});

webApi.get("/members", async (c) => c.json({ members: (await listMembers(c.env.DB)).map(({ name }) => name) }));

/** What the sidebar shows, for the requests that an open page repeats. */
async function readSidebar(db: D1Database, memberId: string) {
  const [channels, toDecide, newUpdates] = await Promise.all([
    listChannels(db, memberId),
    countProposals(db, memberId),
    countNewUpdates(db, memberId),
  ]);
  return { channels, toDecide, newUpdates };
}

// Comes before the shared route of the same name, which has no counts.
webApi.get("/channels", async (c) => c.json(await readSidebar(c.env.DB, c.var.actor.memberId)));

webApi.route("/", readRoutes);
webApi.route("/", channelRoutes);
webApi.route("/", decisionRoutes);
webApi.route("/", knownIssueRoutes);
webApi.route("/", updateRoutes);

webApi.post("/decisions/:id/settle", announces("decisions"), async (c) => {
  const { state, revision } = parseSettlement(await readJson(c.req.raw));
  const result = await settleProposal(c.env.DB, c.var.actor.memberId, Number(c.req.param("id")), state, revision);
  switch (result.outcome) {
    case "settled":
      return c.json({ decision: result.decision });
    case "conflict":
      return c.json({ error: "Another decision has replaced the same one", current: result.current }, 409);
    case "not_found":
      return c.json({ error: CHANGE_ERRORS.not_found }, 404);
    default:
      return c.json({ error: CHANGE_ERRORS[result.outcome], decision: result.decision }, 409);
  }
});

webApi.post("/channels/:name/decisions/decided", announces("decisions"), async (c) =>
  answerProposal(
    c,
    await recordDecision(c.env.DB, c.var.actor.memberId, c.req.param("name"), await readJson(c.req.raw)),
  ),
);

webApi.post("/known-issues/:id/close", announces("known-issues"), async (c) => {
  const ending = await readJson(c.req.raw);
  return answerTurn(c, await closeKnownIssue(c.env.DB, c.var.actor.memberId, Number(c.req.param("id")), ending));
});

webApi.post("/known-issues/:id/reopen", announces("known-issues"), async (c) =>
  answerTurn(c, await reopenKnownIssue(c.env.DB, c.var.actor.memberId, Number(c.req.param("id")))),
);

function answerTurn(c: Context, result: TurnResult) {
  if (result.outcome === "not_found") return c.json({ error: "There is no known issue with this id" }, 404);
  const { knownIssue } = result;
  if (result.outcome === "saved") return c.json({ knownIssue });
  return c.json({ error: `This known issue is already ${knownIssue.state}`, knownIssue }, 409);
}

// Announces nothing, as with reading a channel.
webApi.post("/updates/read", async (c) => {
  const { id } = asObject(await readJson(c.req.raw));
  if (!Number.isSafeInteger(id)) throw new InputError(["id must be the id of an update"]);
  await markUpdatesRead(c.env.DB, c.var.actor.memberId, id as number);
  return c.body(null, 204);
});

webApi.patch("/updates/:id", announces("updates"), async (c) => {
  const result = await changeUpdate(c.env.DB, c.var.actor.memberId, Number(c.req.param("id")), await readJson(c.req.raw));
  switch (result.outcome) {
    case "saved":
      return c.json({ update: result.update });
    case "changed":
      return c.json({ error: "The update has changed since you read it", update: result.update }, 409);
    case "not_found":
      return c.json({ error: NO_SUCH_UPDATE }, 404);
  }
});

webApi.delete("/updates/:id", announces("updates"), async (c) => {
  const isDeleted = await deleteUpdate(c.env.DB, c.var.actor.memberId, Number(c.req.param("id")));
  return isDeleted ? c.body(null, 204) : c.json({ error: NO_SUCH_UPDATE }, 404);
});

webApi.get("/search", async (c) => {
  const words = parseSearch(c.req.query("q"));
  const [messages, handoffs, decisions, knownIssues, updates] = await Promise.all([
    searchMessages(c.env.DB, words),
    searchHandoffs(c.env.DB, c.var.actor.memberId, words),
    listDecisions(c.env.DB, DECISION_STATES, words, SEARCH_LIMIT),
    listKnownIssues(c.env.DB, { states: KNOWN_ISSUE_STATES, words }, SEARCH_LIMIT),
    listUpdates(c.env.DB, { words }, SEARCH_LIMIT),
  ]);
  return c.json({ messages, handoffs, decisions, knownIssues, updates });
});

// The key comes in the body, because addresses are written to logs and histories.
webApi.post("/leaks/find", async (c) =>
  c.json({ places: await findLeaks(c.env.DB, c.var.actor.memberId, await readJson(c.req.raw)) }),
);

webApi.post("/leaks/remove", async (c) => {
  const places = await removeLeaks(c.env.DB, c.var.actor.memberId, await readJson(c.req.raw));
  // A draft is not announced, because a signal would tell others that it exists.
  const shared = places.filter((place) => place.kind !== "handoff" || place.number !== null);
  for (const topic of new Set(shared.map(({ kind }) => LEAK_TOPICS[kind]))) announce(c.env, topic);
  return c.json({ places });
});

webApi.get("/for-you", async (c) => {
  const { memberId } = c.var.actor;
  const [drafts, proposals, news] = await Promise.all([
    listHandoffs(c.env.DB, memberId, { state: "draft" }),
    listDecisions(c.env.DB, ["proposed"]),
    listNews(c.env.DB, memberId),
  ]);
  return c.json({ drafts, proposals: proposals.filter(({ owner }) => owner === c.var.memberName), news });
});

// What someone can go to by name. It is one request because it is asked for each time the switcher opens.
webApi.get("/places", async (c) => {
  const [drafts, current, decisions, knownIssues] = await Promise.all([
    listHandoffs(c.env.DB, c.var.actor.memberId, { state: "draft" }),
    listHandoffs(c.env.DB, c.var.actor.memberId, { state: "current" }),
    listDecisions(c.env.DB, ["proposed", "decided"]),
    listKnownIssues(c.env.DB, { states: ["open"] }),
  ]);
  return c.json({ handoffs: [...drafts, ...current], decisions, knownIssues });
});

webApi.post("/handoffs/:id/publish", announces("handoffs"), async (c) => {
  const { replaces, revision } = parsePublish(await readJson(c.req.raw));
  const result = await publishDraft(c.env.DB, c.var.actor.memberId, c.req.param("id"), replaces, revision);
  switch (result.outcome) {
    case "published":
      return c.json({ handoff: result.handoff });
    case "conflict":
      return c.json({ error: "That is not the current handoff for this branch", current: result.current }, 409);
    case "changed":
      return c.json({ error: "The draft has changed since you read it", draft: result.draft }, 409);
    case "not_found":
      return draftNotFound(c);
  }
});

webApi.delete("/handoffs/:id", async (c) => {
  const discarded = await discardDraft(c.env.DB, c.var.actor.memberId, c.req.param("id"));
  return discarded ? c.body(null, 204) : draftNotFound(c);
});

webApi.post("/channels", announces("messages"), async (c) => {
  const name = await createChannel(c.env.DB, asObject(await readJson(c.req.raw)).name);
  return name ? c.json({ name }, 201) : c.json({ error: NAME_TAKEN }, 409);
});

webApi.patch("/channels/:name", announces("messages"), async (c) => {
  const result = await renameChannel(c.env.DB, c.req.param("name"), asObject(await readJson(c.req.raw)).name);
  switch (result.outcome) {
    case "renamed":
      return c.json({ name: result.name });
    case "taken":
      return c.json({ error: NAME_TAKEN }, 409);
    case "not_found":
      return c.json({ error: "There is no such channel" }, 404);
  }
});

// Agents cannot post images yet, so `/v1` has no such route.
webApi.post("/channels/:name/messages/with-images", announces("messages"), async (c) => {
  const form = await c.req.raw.formData().catch(() => {
    throw new InputError(["send a form with a message and its images"]);
  });
  const { sizes, ...content } = asObject(parseJson(form.get("message")));
  const images = await parseImages(form.getAll("image"), sizes);
  const attached = { bucket: c.env.IMAGES, images };
  return answerPost(c, await postMessage(c.env.DB, c.var.actor, c.req.param("name"), content, attached));
});

// An open page asks for this every few seconds, so one request covers both its channel and the list beside it.
webApi.get("/channels/:name/updates", async (c) => {
  const { after = 0 } = parseRange({ after: c.req.query("after") });
  const [sidebar, changes] = await Promise.all([
    readSidebar(c.env.DB, c.var.actor.memberId),
    listChanges(c.env.DB, c.req.param("name"), after),
  ]);
  return changes ? c.json({ ...sidebar, ...changes }) : c.json({ error: "There is no such channel" }, 404);
});

webApi.get("/channels/:name/search", async (c) => {
  const words = parseSearch(c.req.query("q"));
  const channelId = await findChannelId(c.env.DB, c.req.param("name"));
  if (!channelId) return c.json({ error: "There is no such channel" }, 404);
  return c.json({ messages: await searchMessages(c.env.DB, words, channelId) });
});

webApi.get("/channels/:name/pins", async (c) => {
  const messages = await listPins(c.env.DB, c.req.param("name"));
  return messages ? c.json({ messages }) : c.json({ error: "There is no such channel" }, 404);
});

webApi.on(["PUT", "DELETE"], "/messages/:id/pin", announces("messages"), async (c) => {
  const isPinned = c.req.method === "PUT";
  const result = await setPinned(c.env.DB, c.var.actor.memberId, Number(c.req.param("id")), isPinned);
  switch (result.outcome) {
    case "done":
      return c.json({ message: result.message });
    case "too_many":
      return c.json({ error: `A channel can have ${PIN_LIMIT} pinned messages; unpin one first` }, 409);
    case "not_found":
      return c.json({ error: "There is no message with this id" }, 404);
  }
});

webApi.on(["PUT", "DELETE"], "/messages/:id/reaction", announces("messages"), async (c) => {
  const { memberId } = c.var.actor;
  const id = Number(c.req.param("id"));
  const message =
    c.req.method === "PUT"
      ? await react(c.env.DB, memberId, id, await readJson(c.req.raw))
      : await takeReactionBack(c.env.DB, memberId, id);
  return message ? c.json({ message }) : c.json({ error: "There is no message with this id" }, 404);
});

// Announces nothing: open pages mark what they are told about as read, and would keep setting each other off.
webApi.post("/channels/:name/read", async (c) => {
  const { cursor } = asObject(await readJson(c.req.raw));
  if (!Number.isSafeInteger(cursor)) throw new InputError(["cursor must be a cursor from an earlier read"]);
  await markRead(c.env.DB, c.var.actor.memberId, c.req.param("name"), cursor as number);
  return c.body(null, 204);
});

webApi.patch("/messages/:id", announces("messages"), async (c) => {
  const message = await editMessage(
    c.env.DB,
    c.var.actor.memberId,
    Number(c.req.param("id")),
    await readJson(c.req.raw),
  );
  return message ? c.json({ message }) : c.json({ error: "You wrote no message with this id" }, 404);
});

webApi.delete("/messages/:id", announces("messages"), async (c) => {
  const deleted = await deleteMessage(c.env.DB, c.env.IMAGES, c.var.actor.memberId, Number(c.req.param("id")));
  return deleted ? c.body(null, 204) : c.json({ error: "You have no message with this id" }, 404);
});

function parsePublish(body: unknown): { replaces: string | null; revision: number } {
  const { replaces, revision } = (body ?? {}) as { replaces?: unknown; revision?: unknown };
  if (typeof replaces !== "string" && replaces !== null) {
    throw new InputError(["replaces must be the id of the current handoff, or null if there is none"]);
  }
  if (typeof revision !== "number") throw new InputError(["revision must be the revision of the draft you read"]);
  return { replaces, revision };
}
