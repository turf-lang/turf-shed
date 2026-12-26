export class ApiError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`The API answered ${status}`);
    this.status = status;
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

async function request(path: string, init: RequestInit): Promise<Response> {
  const response = await fetch(`/api${path}`, {
    ...init,
    // With this header, Cloudflare Access answers an ended session with 401 instead of a redirect.
    headers: { "X-Requested-With": "XMLHttpRequest" },
  });
  if (!response.ok) throw new ApiError(response.status);
  return response;
}
