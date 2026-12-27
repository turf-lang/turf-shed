import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { Channel } from "../../src/message.ts";
import { newMentions } from "./mentions.ts";
import { readPreferences } from "./use-preferences.ts";

export function canNotify(): boolean {
  return "Notification" in window && Notification.permission === "granted";
}

/** Tells the reader about a new mention while the page is hidden, if they asked for that. */
export function useMentionAlerts(channels: Channel[] | null) {
  const router = useRouter();
  const before = useRef<Channel[] | null>(null);

  useEffect(() => {
    const known = before.current;
    before.current = channels;
    if (!known || !channels || document.visibilityState === "visible") return;
    if (!readPreferences().notifies || !canNotify()) return;
    for (const { name, mentionId } of newMentions(known, channels)) {
      // Tabs that share a tag replace each other's notification instead of repeating it.
      const alert = new Notification(`You were mentioned in #${name}`, { tag: `mention-${mentionId}` });
      alert.onclick = () => {
        window.focus();
        router.push(`/channels/${name}`);
        alert.close();
      };
    }
  }, [channels, router]);
}
