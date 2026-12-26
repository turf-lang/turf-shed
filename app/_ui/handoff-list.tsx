import Link from "next/link";
import type { Handoff } from "../../src/handoff.ts";
import { formatAge } from "../_lib/time.ts";
import { Avatar } from "./avatar.tsx";
import { Chevron } from "./chevron.tsx";

export function HandoffSection({ title, handoffs }: { title: string; handoffs: Handoff[] }) {
  if (handoffs.length === 0) return null;
  return (
    <section className="stack">
      <h2>{title}</h2>
      <div className="sheet">
        <HandoffList handoffs={handoffs} />
      </div>
    </section>
  );
}

export function HandoffList({ handoffs }: { handoffs: Handoff[] }) {
  return (
    <ul>
      {handoffs.map((handoff) => (
        <li key={handoff.id}>
          <HandoffRow handoff={handoff} />
        </li>
      ))}
    </ul>
  );
}

function HandoffRow({ handoff }: { handoff: Handoff }) {
  const { id, author, branch, next, blockers, pushed, updatedAt, publishedAt } = handoff;
  const isCurrent = handoff.state === "current";
  return (
    <Link className="row" href={`/handoffs/${id}`}>
      <Avatar name={author} />
      <span className="row-text">
        <span className="row-next">{next}</span>
        <span className="quiet">
          {author} on {branch}, {formatAge(publishedAt ?? updatedAt)}
        </span>
      </span>
      {isCurrent && (blockers.trim() || !pushed) && (
        <span className="chips">
          {blockers.trim() && <span className="chip">Blocked</span>}
          {!pushed && <span className="chip">Not pushed</span>}
        </span>
      )}
      <Chevron direction="right" />
    </Link>
  );
}
