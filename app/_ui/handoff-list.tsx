import type { Handoff } from "../../src/handoff.ts";
import { plainText } from "../_lib/notes.ts";
import { formatAge, formatMoment } from "../_lib/time.ts";
import { useClock } from "../_lib/use-preferences.ts";
import { Avatar } from "./avatar.tsx";
import { Chevron } from "./chevron.tsx";
import { copyLink, openInNewTab, useContextMenu } from "./context-menu.tsx";
import Link from "./link.tsx";
import { Name } from "./people.tsx";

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
  useClock();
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
  const { id, number, author, branch, commit, next, blockers, pushed, updatedAt, publishedAt } = handoff;
  const isCurrent = handoff.state === "current";
  const openMenu = useContextMenu();
  const path = `/handoffs/${id}`;
  const copy = (text: string) => navigator.clipboard.writeText(text);
  return (
    <Link
      className="row"
      href={path}
      onContextMenu={(event) =>
        openMenu(event, {
          label: `Handoff for ${branch}`,
          header: (
            <>
              <Avatar name={author} />
              <p>
                <strong>{branch}</strong>
                <br />
                <span className="quiet">{formatMoment(publishedAt ?? updatedAt)}</span>
              </p>
            </>
          ),
          items: [
            { label: "Open in new tab", shortcut: "o", icon: "open", run: () => openInNewTab(path) },
            { label: "Copy link", shortcut: "l", icon: "link", run: () => copyLink(path), done: "Link copied" },
            { label: "Copy branch", shortcut: "b", icon: "branch", run: () => copy(branch), done: "Branch copied" },
            { label: "Copy commit", shortcut: "c", icon: "commit", run: () => copy(commit), done: "Commit copied" },
          ],
        })
      }
    >
      <Avatar name={author} />
      <span className="row-text">
        <span className="row-next">{plainText(next)}</span>
        <span className="quiet">
          {number !== null && `Handoff ${number}, `}
          <Name of={author} /> on {branch}, {formatAge(publishedAt ?? updatedAt)}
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
