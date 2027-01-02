import type { Update } from "../../src/update.ts";
import { getJson } from "./api.ts";

export async function loadUpdates(signal: AbortSignal): Promise<Update[]> {
  return (await getJson<{ updates: Update[] }>("/updates", signal)).updates;
}

export async function loadUpdate(id: string, signal: AbortSignal): Promise<Update> {
  return (await getJson<{ update: Update }>(`/updates/${encodeURIComponent(id)}`, signal)).update;
}
