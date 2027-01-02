import type { Channel } from "../../src/message.ts";

export type ChannelNames = Pick<Channel, "name" | "earlierNames">;

/** The channel that has this name, or had it before. */
export function findChannel<T extends ChannelNames>(channels: T[], name: string | null): T | undefined {
  if (name === null) return undefined;
  return channels.find((channel) => channel.name === name) ?? channels.find(({ earlierNames }) => earlierNames.includes(name));
}

/** Turns what someone typed into a name, as far as that is clear. */
export function tidyName(typed: string): string {
  return typed.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
}
