import { useState } from "react";
import { readGithubLink, type Update } from "../../src/update.ts";
import { ApiError, changeUpdate, deleteUpdate } from "../_lib/api.ts";
import { withoutOwner } from "../_lib/known-issues.ts";
import { live } from "../_lib/live.ts";
import { formatAge, formatMoment } from "../_lib/time.ts";
import { KIND_LABELS } from "../_lib/updates.ts";
import { useClock } from "../_lib/use-preferences.ts";
import { copyLink, openInNewTab, useContextMenu } from "../_ui/context-menu.tsx";
import { Icon } from "../_ui/icon.tsx";
import { KeyRemoved, KeyRemovedWhileWriting } from "../_ui/leak-box.tsx";
import Link from "../_ui/link.tsx";
import { Notes } from "../_ui/notes.tsx";
import { WithGaps } from "../_ui/parts.tsx";
import { Author } from "../_ui/people.tsx";
import { useViewer } from "../_ui/viewer.tsx";
import { UpdateForm } from "./update-form.tsx";

type Props = { update: Update; Heading: "h1" | "h3"; onDeleted?: () => void };

export function UpdateCard({ update: loaded, Heading, onDeleted }: Props) {
  useClock();
  const { name } = useViewer();
  const openMenu = useContextMenu();
  const [saved, setSaved] = useState<Update | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleted, setIsDeleted] = useState(false);
  // What was just saved shows at once, until the page has loaded it too.
  const update = saved && saved.revision > loaded.revision ? saved : loaded;
  const { id, kind, title, summary, repo, links, createdAt, editedAt } = update;
  const path = `/updates/${id}`;

  if (isDeleted) return null;
  if (isEditing) {
    return (
      <EditUpdate
        update={update}
        show={setSaved}
        close={() => setIsEditing(false)}
        onDeleted={() => {
          setIsDeleted(true);
          live.tell("updates");
          onDeleted?.();
        }}
      />
    );
  }
  return (
    <article
      className="update"
      onContextMenu={(event) =>
        openMenu(event, {
          label: `Update ${id}`,
          header: (
            <p>
              <strong>Update {id}</strong>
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
              run: () => navigator.clipboard.writeText(`${title}\n${summary}`),
              done: "Text copied",
            },
          ],
        })
      }
    >
      <p className="update-top">
        <span className="update-kind" data-kind={kind}>
          <Icon name={kind} />
          {KIND_LABELS[kind]}
        </span>
        <span>{repo}</span>
      </p>
      <Heading className="update-title">
        <Link href={path}>
          <WithGaps text={title} />
        </Link>
      </Heading>
      <Notes className="notes update-summary" text={summary} />
      {links.length > 0 && (
        <ul className="github-links" aria-label="Pull requests and issues">
          {links.map((link) => (
            <li key={link}>
              <a className="github-link" href={link} target="_blank" rel="noreferrer">
                <GithubLabel link={link} repo={repo} />
              </a>
            </li>
          ))}
        </ul>
      )}
      <KeyRemoved from={update} />
      <div className="update-by">
        <p>
          <Author author={update.author} agent={update.agent} />
          <span title={formatMoment(createdAt)}>, {formatAge(createdAt)}</span>
          {editedAt && <span title={formatMoment(editedAt)}>, edited</span>}
        </p>
        {name === update.author && (
          <button className="update-edit" onClick={() => setIsEditing(true)}>
            Edit
          </button>
        )}
      </div>
    </article>
  );
}

/** Names the repo only when it is another one than that of the update. */
export function GithubLabel({ link, repo }: { link: string; repo: string }) {
  const { kind, repo: linked, number } = readGithubLink(link)!;
  const isSame = linked.toLowerCase() === repo.trim().toLowerCase();
  return (
    <>
      <Icon name={kind} />
      <span>
        {kind === "pull" ? "Pull request" : "Issue"} {number}
        {!isSame && ` in ${withoutOwner(linked)}`}
      </span>
    </>
  );
}

type EditProps = { update: Update; show: (latest: Update) => void; close: () => void; onDeleted: () => void };

function EditUpdate({ update, show, close, onDeleted }: EditProps) {
  const [started] = useState(update);
  const [deleting, setDeleting] = useState<"no" | "asking" | "busy" | "failed">("no");
  const { id, title, summary, revision } = update;

  async function remove() {
    setDeleting("busy");
    try {
      await deleteUpdate(id);
      onDeleted();
    } catch {
      setDeleting("failed");
    }
  }

  return (
    <div className="update">
      {revision !== started.revision && (
        <div className="note warning" role="alert">
          {update.redactedAt === started.redactedAt ? (
            <>
              <strong>This changed while you were writing</strong>
              <p>Your text is still here. If you save it, it takes the place of this:</p>
            </>
          ) : (
            <KeyRemovedWhileWriting by={update.redactedBy} />
          )}
          <p>{title}</p>
          <p>{summary}</p>
        </div>
      )}
      <UpdateForm
        start={started}
        save={async (draft) => {
          try {
            show(await changeUpdate(id, { ...draft, revision }));
          } catch (error) {
            if (error instanceof ApiError && error.update) show(error.update);
            throw error;
          }
          live.tell("updates");
          close();
        }}
        actions={(isSaving) =>
          deleting === "no" ? (
            <>
              <button className="button primary" disabled={isSaving}>
                {isSaving ? "Saving…" : "Save"}
              </button>
              <button type="button" className="button" disabled={isSaving} onClick={close}>
                Cancel
              </button>
              <button type="button" className="button" disabled={isSaving} onClick={() => setDeleting("asking")}>
                Delete
              </button>
            </>
          ) : (
            <>
              <p className="update-asking" role="status">
                {deleting === "failed" ? "That didn’t work." : "Delete this update for everyone?"}
              </p>
              <button type="button" className="button danger" disabled={deleting === "busy"} onClick={() => void remove()}>
                {deleting === "failed" ? "Try again" : "Delete"}
              </button>
              <button type="button" className="button" autoFocus disabled={deleting === "busy"} onClick={() => setDeleting("no")}>
                Keep it
              </button>
            </>
          )
        }
      />
    </div>
  );
}
