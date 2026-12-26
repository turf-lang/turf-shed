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

export function formatMoment(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

function calendarDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / (24 * HOUR);
}
