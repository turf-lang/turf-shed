import type { Decision } from "../../src/decision.ts";
import type { Device, DeviceState } from "../../src/device.ts";
import type { KnownIssue } from "../../src/known-issue.ts";
import type { LeakPlace } from "../../src/leak.ts";
import type { Message, ReactionKind } from "../../src/message.ts";
import type { ChosenStatus, Profile, Status } from "../../src/person.ts";
import type { NewToken } from "../../src/token.ts";
import type { Update } from "../../src/update.ts";
import type { SmallImage } from "./images.ts";

export class ApiError extends Error {
  readonly status: number;
  readonly problems: string[];
  /** The known issue that stands in the way, or as it is now. */
  readonly knownIssue: KnownIssue | null;
  /** The update as it is now. */
  readonly update: Update | null;

  constructor(
    status: number,
    problems: string[],
    { knownIssue = null, update = null }: { knownIssue?: KnownIssue | null; update?: Update | null } = {},
  ) {
    super(`The API answered ${status}`);
    this.status = status;
    this.problems = problems;
    this.knownIssue = knownIssue;
    this.update = update;
  }
}

export async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await request(path, { signal })).json();
}

export async function publish(id: string, choice: { replaces: string | null; revision: number }): Promise<void> {
  await request(`/handoffs/${id}/publish`, { method: "POST", body: JSON.stringify(choice) });
}

export async function discard(id: string): Promise<void> {
  await request(`/handoffs/${id}`, { method: "DELETE" });
}

export type Place = { thread?: number; replyTo?: number; quote?: string };

export async function postMessage(channel: string, body: string, place: Place): Promise<Message> {
  const response = await request(`/channels/${encodeURIComponent(channel)}/messages`, {
    method: "POST",
    body: JSON.stringify({ body, ...place }),
    // The text has left the box already, so closing the page must not stop it.
    keepalive: true,
  });
  return (await response.json()).message;
}

export const imagePath = (id: string) => `/api/images/${id}`;

/** Sends a message with images. The body can be empty. */
export async function postImages(channel: string, body: string, place: Place, images: SmallImage[]): Promise<Message> {
  const form = new FormData();
  form.set("message", JSON.stringify({ body, ...place, sizes: images.map(({ width, height }) => ({ width, height })) }));
  for (const { file } of images) form.append("image", file);
  const path = `/channels/${encodeURIComponent(channel)}/messages/with-images`;
  return (await (await request(path, { method: "POST", body: form })).json()).message;
}

/** The newest messages that answer this one in the same place, oldest first. */
export async function loadAnswers(id: number, signal: AbortSignal): Promise<Message[]> {
  return (await getJson<{ messages: Message[] }>(`/messages/${id}/answers`, signal)).messages;
}

export async function editMessage(id: number, body: string): Promise<Message> {
  const response = await request(`/messages/${id}`, { method: "PATCH", body: JSON.stringify({ body }) });
  return (await response.json()).message;
}

export async function setPinned(id: number, isPinned: boolean): Promise<Message> {
  const response = await request(`/messages/${id}/pin`, { method: isPinned ? "PUT" : "DELETE" });
  return (await response.json()).message;
}

/** Null takes the reaction away. */
export async function setReaction(id: number, kind: ReactionKind | null): Promise<Message> {
  const options = kind === null ? { method: "DELETE" } : { method: "PUT", body: JSON.stringify({ kind }) };
  return (await (await request(`/messages/${id}/reaction`, options)).json()).message;
}

export async function deleteMessage(id: number): Promise<void> {
  await request(`/messages/${id}`, { method: "DELETE" });
}

export async function findLeaks(key: string): Promise<LeakPlace[]> {
  return (await (await request("/leaks/find", { method: "POST", body: JSON.stringify({ key }) })).json()).places;
}

export async function removeLeaks(key: string): Promise<LeakPlace[]> {
  return (await (await request("/leaks/remove", { method: "POST", body: JSON.stringify({ key }) })).json()).places;
}

export async function saveProfile(changes: Partial<Profile>): Promise<Profile> {
  return (await request("/me", { method: "PATCH", body: JSON.stringify(changes) })).json();
}

export const picturePath = (id: string) => `/api/pictures/${id}`;

export async function savePicture(jpeg: Blob): Promise<string> {
  return (await (await request("/me/picture", { method: "PUT", body: jpeg })).json()).picture;
}

export async function removePicture(): Promise<null> {
  await request("/me/picture", { method: "DELETE" });
  return null;
}

export async function saveStatus(status: Status | null): Promise<ChosenStatus> {
  return (await request("/me/status", { method: "PUT", body: JSON.stringify({ status }) })).json();
}

export async function createToken(name: string): Promise<NewToken> {
  return (await request("/me/tokens", { method: "POST", body: JSON.stringify({ name }) })).json();
}

export async function revokeToken(id: string): Promise<void> {
  await request(`/me/tokens/${id}`, { method: "DELETE" });
}

/** `endpoint` is null in a browser that has no subscription. The key is null when nobody has set notifications up. */
export async function findDevice(endpoint: string | null): Promise<DeviceState & { key: string | null }> {
  return (await request("/me/devices/find", { method: "POST", body: JSON.stringify({ endpoint }) })).json();
}

export async function saveDevice(device: Device): Promise<DeviceState> {
  return (await request("/me/devices", { method: "PUT", body: JSON.stringify(device) })).json();
}

export async function removeDevice(endpoint: string): Promise<void> {
  await request("/me/devices/remove", { method: "POST", body: JSON.stringify({ endpoint }) });
}

export async function removeOtherDevices(endpoint: string | null): Promise<void> {
  await request("/me/devices/remove-others", { method: "POST", body: JSON.stringify({ endpoint }) });
}

export async function markRead(channel: string, cursor: number): Promise<void> {
  await request(`/channels/${encodeURIComponent(channel)}/read`, { method: "POST", body: JSON.stringify({ cursor }) });
}

export async function createChannel(name: string): Promise<void> {
  await request("/channels", { method: "POST", body: JSON.stringify({ name }) });
}

export async function renameChannel(channel: string, name: string): Promise<void> {
  await request(`/channels/${encodeURIComponent(channel)}`, { method: "PATCH", body: JSON.stringify({ name }) });
}

export type DecisionDraft = { outcome: string; reason: string; owner: string; replaces: number | null };

/** `isDecided` skips the proposal, for what the team has already agreed. */
export async function createDecision(
  channel: string,
  draft: DecisionDraft & { thread?: number },
  isDecided: boolean,
): Promise<Decision> {
  const path = `/channels/${encodeURIComponent(channel)}/decisions${isDecided ? "/decided" : ""}`;
  return (await (await request(path, { method: "POST", body: JSON.stringify(draft) })).json()).decision;
}

export async function changeProposal(id: number, draft: DecisionDraft & { revision: number }): Promise<Decision> {
  const response = await request(`/decisions/${id}`, { method: "PATCH", body: JSON.stringify(draft) });
  return (await response.json()).decision;
}

export async function settleProposal(id: number, state: "decided" | "dropped", revision: number): Promise<Decision> {
  const response = await request(`/decisions/${id}/settle`, { method: "POST", body: JSON.stringify({ state, revision }) });
  return (await response.json()).decision;
}

/** `separate` adds it although another known issue names the same GitHub issue. */
export type KnownIssueDraft = Pick<KnownIssue, "repo" | "github" | "problem" | "symptoms" | "workaround"> & {
  separate: boolean;
};

export async function createKnownIssue(
  channel: string,
  draft: KnownIssueDraft & { thread?: number },
): Promise<KnownIssue> {
  return sendKnownIssue(`/channels/${encodeURIComponent(channel)}/known-issues`, "POST", draft);
}

export async function changeKnownIssue(id: number, draft: KnownIssueDraft & { revision: number }): Promise<KnownIssue> {
  return sendKnownIssue(`/known-issues/${id}`, "PATCH", draft);
}

export async function closeKnownIssue(id: number, ending: string): Promise<KnownIssue> {
  return sendKnownIssue(`/known-issues/${id}/close`, "POST", { ending });
}

export async function reopenKnownIssue(id: number): Promise<KnownIssue> {
  return sendKnownIssue(`/known-issues/${id}/reopen`, "POST", {});
}

async function sendKnownIssue(path: string, method: string, body: object): Promise<KnownIssue> {
  return (await (await request(path, { method, body: JSON.stringify(body) })).json()).knownIssue;
}

export type UpdateDraft = Pick<Update, "kind" | "title" | "summary" | "repo" | "links">;

export async function postUpdate(draft: UpdateDraft): Promise<void> {
  await request("/updates", { method: "POST", body: JSON.stringify(draft) });
}

export async function changeUpdate(id: number, draft: UpdateDraft & { revision: number }): Promise<Update> {
  return (await (await request(`/updates/${id}`, { method: "PATCH", body: JSON.stringify(draft) })).json()).update;
}

export async function deleteUpdate(id: number): Promise<void> {
  await request(`/updates/${id}`, { method: "DELETE" });
}

/** Marks those up to this one as read. */
export async function markUpdatesRead(id: number): Promise<void> {
  await request("/updates/read", { method: "POST", body: JSON.stringify({ id }) });
}

async function request(path: string, init: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, {
    ...init,
    // With this header, Cloudflare Access answers an ended session with 401 instead of a redirect.
    headers: { "X-Requested-With": "XMLHttpRequest" },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.problems ?? [], body ?? {});
  }
  return response;
}
