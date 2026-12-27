import type { Decision } from "../../src/decision.ts";
import { formatAge, formatDate, formatMoment } from "../_lib/time.ts";
import { Avatar } from "./avatar.tsx";
import { Chevron } from "./chevron.tsx";
import { copyLink, openInNewTab, useContextMenu } from "./context-menu.tsx";
import Link from "./link.tsx";

type Row = Pick<Decision, "id" | "outcome" | "owner">;

export function DecisionList({ decisions }: { decisions: Decision[] }) {
  return (
    <ul>
      {decisions.map((decision) => (
        <li key={decision.id}>
          <DecisionRow decision={decision} about={describe(decision)} moment={decision.settledAt ?? decision.createdAt} />
        </li>
      ))}
    </ul>
  );
}

export function DecisionRow({ decision, about, moment }: { decision: Row; about: string; moment: string }) {
  const { id, outcome, owner } = decision;
  const openMenu = useContextMenu();
  const path = `/decisions/${id}`;
  return (
    <Link
      className="row"
      href={path}
      onContextMenu={(event) =>
        openMenu(event, {
          label: `Decision ${id}`,
          header: (
            <>
              <Avatar name={owner} />
              <p>
                <strong>Decision {id}</strong>
                <br />
                <span className="quiet">{formatMoment(moment)}</span>
              </p>
            </>
          ),
          items: [
            { label: "Open in new tab", shortcut: "o", icon: "open", run: () => openInNewTab(path) },
            { label: "Copy link", shortcut: "l", icon: "link", run: () => copyLink(path), done: "Link copied" },
            {
              label: "Copy text",
              shortcut: "c",
              icon: "copy",
              run: () => navigator.clipboard.writeText(outcome),
              done: "Text copied",
            },
          ],
        })
      }
    >
      <Avatar name={owner} />
      <span className="row-text">
        <span className="row-next">{outcome}</span>
        <span className="quiet">{about}</span>
      </span>
      <Chevron direction="right" />
    </Link>
  );
}

function describe({ id, state, owner, channel, createdAt, settledAt, settledBy, replacedBy }: Decision): string {
  switch (state) {
    case "proposed":
      return `Decision ${id}, owned by ${owner}, proposed ${formatAge(createdAt)} in #${channel}`;
    case "decided":
      return `Decision ${id}, owned by ${owner}, ${formatDate(settledAt!)}`;
    case "replaced":
      return `Decision ${id}, replaced by decision ${replacedBy!.id}`;
    case "dropped":
      return `Decision ${id}, dropped by ${settledBy}, ${formatDate(settledAt!)}`;
  }
}
