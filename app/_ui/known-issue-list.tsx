import type { KnownIssue } from "../../src/known-issue.ts";
import { withoutOwner } from "../_lib/known-issues.ts";
import { formatAge, formatDate, formatMoment } from "../_lib/time.ts";
import { useClock } from "../_lib/use-preferences.ts";
import { Chevron } from "./chevron.tsx";
import { copyLink, openInNewTab, useContextMenu } from "./context-menu.tsx";
import { KnownIssueState } from "./known-issue-state.tsx";
import Link from "./link.tsx";

export function KnownIssueList({ knownIssues }: { knownIssues: KnownIssue[] }) {
  useClock();
  return (
    <ul className="known-issues">
      {knownIssues.map((knownIssue) => (
        <li key={knownIssue.id}>
          <KnownIssueRow knownIssue={knownIssue} />
        </li>
      ))}
    </ul>
  );
}

function KnownIssueRow({ knownIssue }: { knownIssue: KnownIssue }) {
  const { id, problem, state, workaround, createdAt } = knownIssue;
  const openMenu = useContextMenu();
  const path = `/known-issues/${id}`;
  return (
    <Link
      className="row"
      href={path}
      onContextMenu={(event) =>
        openMenu(event, {
          label: `Known issue ${id}`,
          header: (
            <p>
              <strong>Known issue {id}</strong>
              <br />
              <span className="quiet">{formatMoment(createdAt)}</span>
            </p>
          ),
          items: [
            { label: "Open in new tab", shortcut: "o", icon: "open", run: () => openInNewTab(path) },
            { label: "Copy link", shortcut: "l", icon: "link", run: () => copyLink(path), done: "Link copied" },
            {
              label: "Copy text",
              shortcut: "c",
              icon: "copy",
              run: () => navigator.clipboard.writeText(problem),
              done: "Text copied",
            },
          ],
        })
      }
    >
      <span className="row-text">
        <span className="row-next">{problem}</span>
        <span className="quiet">{describe(knownIssue)}</span>
      </span>
      {state === "open" && <KnownIssueState state={workaround ? "workaround" : "no-workaround"} />}
      <Chevron direction="right" />
    </Link>
  );
}

function describe({ id, github, state, ending, createdAt, stateAt }: KnownIssue): string {
  if (state === "closed") return `Known issue ${id}, closed ${formatDate(stateAt!)}: ${ending}`;
  return `Known issue ${id}, ${github ? withoutOwner(github) : "not on GitHub"}, added ${formatAge(createdAt)}`;
}
