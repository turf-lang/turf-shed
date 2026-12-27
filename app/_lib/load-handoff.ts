import type { Handoff } from "../../src/handoff.ts";
import { getJson } from "./api.ts";

export type LoadedHandoff = { handoff: Handoff; sameBranch: Handoff[] };

export async function loadHandoff(id: string, signal?: AbortSignal): Promise<LoadedHandoff> {
  const { handoff } = await getJson<{ handoff: Handoff }>(`/handoffs/${encodeURIComponent(id)}`, signal);
  const branch = new URLSearchParams({ repo: handoff.repo, branch: handoff.branch });
  const { handoffs } = await getJson<{ handoffs: Handoff[] }>(`/handoffs?${branch}`, signal);
  return { handoff, sameBranch: handoffs };
}

export type Handoffs = { drafts: Handoff[]; current: Handoff[] };

export async function loadHandoffs(signal: AbortSignal): Promise<Handoffs> {
  const [drafts, current] = await Promise.all(
    ["draft", "current"].map((state) => getJson<{ handoffs: Handoff[] }>(`/handoffs?state=${state}`, signal)),
  );
  return { drafts: drafts!.handoffs, current: current!.handoffs };
}
