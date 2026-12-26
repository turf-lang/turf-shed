"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { type ReactNode, useCallback } from "react";
import type { Handoff } from "../../../src/handoff.ts";
import { branchHistory } from "../../_lib/history.ts";
import { formatAge, formatMoment } from "../../_lib/time.ts";
import { getJson, useApi } from "../../_lib/use-api.ts";
import { Avatar } from "../../_ui/avatar.tsx";
import { Chevron } from "../../_ui/chevron.tsx";
import { HandoffList } from "../../_ui/handoff-list.tsx";
import { LoadResult } from "../../_ui/load-result.tsx";

const HEADLINE_LENGTH = 180;

type Loaded = { handoff: Handoff; sameBranch: Handoff[] };

async function loadHandoff(id: string, signal: AbortSignal): Promise<Loaded> {
  const { handoff } = await getJson<{ handoff: Handoff }>(`/handoffs/${encodeURIComponent(id)}`, signal);
  const branch = new URLSearchParams({ repo: handoff.repo, branch: handoff.branch });
  const { handoffs } = await getJson<{ handoffs: Handoff[] }>(`/handoffs?${branch}`, signal);
  return { handoff, sameBranch: handoffs };
}

export default function HandoffPage() {
  const { id } = useParams<{ id: string }>();
  const result = useApi(useCallback((signal) => loadHandoff(decodeURIComponent(id), signal), [id]));
  return <LoadResult result={result}>{(data) => <HandoffContent {...data} />}</LoadResult>;
}

function HandoffContent({ handoff, sameBranch }: Loaded) {
  const { current, earlier } = branchHistory(handoff, sameBranch);
  const isDraft = handoff.state === "draft";
  return (
    <>
      <title>{`${handoff.repo} on ${handoff.branch} | turf-shed`}</title>
      <div className="stack">
        <Link className="back" href="/">
          <Chevron direction="left" />
          All handoffs
        </Link>
        {isDraft && (
          <p className="note">
            <strong>Only you can see this draft.</strong> To change or publish it, ask your agent.
          </p>
        )}
        {handoff.state === "replaced" && (
          <p className="note">
            <strong>This handoff has been replaced.</strong>{" "}
            {current && <Link href={`/handoffs/${current.id}`}>Read the current one</Link>}
          </p>
        )}
        <Sheet handoff={handoff} />
      </div>
      {isDraft && current && <Others title="This will replace" handoffs={[current]} />}
      {earlier.length > 0 && <Others title="Earlier on this branch" handoffs={earlier} />}
    </>
  );
}

function Sheet({ handoff }: { handoff: Handoff }) {
  const { author, agent, repo, branch, next, publishedAt, updatedAt } = handoff;
  const isLong = next.length > HEADLINE_LENGTH || next.includes("\n");
  return (
    <article className="sheet">
      <div className="sheet-top">
        <div className="byline">
          <Avatar name={author} />
          <p>
            {handoff.state === "draft" ? "You" : author}
            {agent && `, with ${agent}`}
            <br />
            <span className="quiet">
              {repo} on {branch}, {publishedAt ? formatMoment(publishedAt) : formatAge(updatedAt)}
            </span>
          </p>
        </div>
        {isLong ? (
          <div>
            <h1>Next</h1>
            <p className="note-text">{next}</p>
          </div>
        ) : (
          <h1>Next: {next}</h1>
        )}
      </div>
      <Part title="Blocked" text={handoff.blockers} isWarning={handoff.blockers.trim() !== ""} />
      <Part title="In progress" text={handoff.inProgress} />
      <Part title="Gotchas" text={handoff.gotchas} />
      <Part title="Done" text={handoff.done} />
      <Part title="Commit">
        <code>{handoff.commit}</code>
        {handoff.pushed ? (
          <span className="quiet">Pushed</span>
        ) : (
          <span>
            <strong>Not pushed.</strong> It may only exist on {author}’s computer.
          </span>
        )}
      </Part>
    </article>
  );
}

type PartProps = { title: string; text?: string; isWarning?: boolean; children?: ReactNode };

function Part({ title, text, isWarning = false, children }: PartProps) {
  return (
    <section className={isWarning ? "part warning" : "part"}>
      <h2>{title}</h2>
      {children ? (
        <div className="commit">{children}</div>
      ) : text?.trim() ? (
        <p className="note-text">{text}</p>
      ) : (
        <p className="quiet">Nothing noted</p>
      )}
    </section>
  );
}

function Others({ title, handoffs }: { title: string; handoffs: Handoff[] }) {
  return (
    <section className="stack">
      <h2>{title}</h2>
      <div className="sheet">
        <HandoffList handoffs={handoffs} />
      </div>
    </section>
  );
}
