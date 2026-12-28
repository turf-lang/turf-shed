import { readPreferences } from "./preferences.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export function formatAge(iso: string, now = new Date(), locale?: string): string {
  const then = new Date(iso);
  const elapsed = Math.max(0, now.getTime() - then.getTime());
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

  const days = calendarDay(now) - calendarDay(then);
  if (days > 6) return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(then);
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return relative.format(-Math.floor(elapsed / MINUTE), "minute");
  if (days < 1) return relative.format(-Math.floor(elapsed / HOUR), "hour");
  return relative.format(-days, "day");
}

/** For a day that is still to come, such as "tomorrow" or "in 6 days". */
export function formatDaysUntil(iso: string, now = new Date(), locale?: string): string {
  const days = Math.max(0, calendarDay(new Date(iso)) - calendarDay(now));
  return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(days, "day");
}

export function formatMoment(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", hourCycle: hourCycle() }).format(new Date(iso));
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(iso));
}

export function formatTime(iso: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { timeStyle: "short", hourCycle: hourCycle() }).format(new Date(iso));
}

export function formatDay(iso: string, now = new Date(), locale?: string): string {
  const then = new Date(iso);
  const days = calendarDay(now) - calendarDay(then);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(then);
}

/** The member's choice, or undefined for what the device does. */
function hourCycle(): "h12" | "h23" | undefined {
  return ({ device: undefined, "12": "h12", "24": "h23" } as const)[readPreferences().clock];
}

function calendarDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / (24 * HOUR);
}
