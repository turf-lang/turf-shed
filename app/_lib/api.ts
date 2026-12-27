import type { Message } from "../../src/message.ts";

export class ApiError extends Error {
  readonly status: number;
  readonly problems: string[];

  constructor(status: number, problems: string[]) {
    super(`The API answered ${status}`);
    this.status = status;
    this.problems = problems;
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

export async function postMessage(channel: string, body: string, thread?: number): Promise<Message> {
  const response = await request(`/channels/${encodeURIComponent(channel)}/messages`, {
    method: "POST",
    body: JSON.stringify({ body, thread }),
  });
  return (await response.json()).message;
}

export async function editMessage(id: number, body: string): Promise<Message> {
  const response = await request(`/messages/${id}`, { method: "PATCH", body: JSON.stringify({ body }) });
  return (await response.json()).message;
}

export async function setPinned(id: number, isPinned: boolean): Promise<Message> {
  const response = await request(`/messages/${id}/pin`, { method: isPinned ? "PUT" : "DELETE" });
  return (await response.json()).message;
}

export async function deleteMessage(id: number): Promise<void> {
  await request(`/messages/${id}`, { method: "DELETE" });
}

export async function saveAbout(about: string): Promise<string> {
  const response = await request("/me", { method: "PATCH", body: JSON.stringify({ about }) });
  return (await response.json()).about;
}

export async function markRead(channel: string, cursor: number): Promise<void> {
  await request(`/channels/${encodeURIComponent(channel)}/read`, { method: "POST", body: JSON.stringify({ cursor }) });
}

export async function createChannel(name: string): Promise<void> {
  await request("/channels", { method: "POST", body: JSON.stringify({ name }) });
}

async function request(path: string, init: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, {
    ...init,
    // With this header, Cloudflare Access answers an ended session with 401 instead of a redirect.
    headers: { "X-Requested-With": "XMLHttpRequest" },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.problems ?? []);
  }
  return response;
}
