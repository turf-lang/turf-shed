import type { Status } from "../../src/person.ts";

export const STATUS_LABELS: Record<Status, string> = { online: "Online", away: "Away", busy: "Busy" };

/** Each status has its own shape, because not everyone can tell the colours apart. */
export function StatusMark({ status }: { status: Status | null }) {
  return <span className="status-mark" data-status={status ?? "none"} aria-hidden="true" />;
}
