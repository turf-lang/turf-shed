"use client";

import Link from "next/link";
import { type Handoff, LIST_LIMIT } from "../src/handoff.ts";
import { getJson } from "./_lib/api.ts";
import { groupByRepo } from "./_lib/history.ts";
import { formatAge } from "./_lib/time.ts";
import { useApi } from "./_lib/use-api.ts";
import { HandoffList } from "./_ui/handoff-list.tsx";
import { LoadResult } from "./_ui/load-result.tsx";
import { Message } from "./_ui/message.tsx";

type Home = { drafts: Handoff[]; current: Handoff[] };

async function loadHome(signal: AbortSignal): Promise<Home> {
  const [drafts, current] = await Promise.all(
    ["draft", "current"].map((state) => getJson<{ handoffs: Handoff[] }>(`/handoffs?state=${state}`, signal)),
  );
  return { drafts: drafts!.handoffs, current: current!.handoffs };
}

export default function HomePage() {
  const home = useApi(loadHome);
  return <LoadResult result={home}>{(data) => <HomeContent {...data} />}</LoadResult>;
}

function HomeContent({ drafts, current }: Home) {
  if (drafts.length + current.length === 0) return <NoHandoffs />;
  return (
    <>
      <title>turf-shed</title>
      {drafts.length > 0 && (
        <section className="stack">
          <h1>Waiting for your approval</h1>
          {drafts.map((draft) => (
            <DraftPanel key={draft.id} draft={draft} />
          ))}
        </section>
      )}
      <section className="stack">
        {drafts.length > 0 ? <h2>Where work stands</h2> : <h1>Where work stands</h1>}
        {current.length === 0 && <p className="quiet">Nothing has been published yet.</p>}
        {groupByRepo(current).map(({ repo, handoffs }) => (
          <div className="sheet" key={repo}>
            <h3 className="sheet-title">{repo}</h3>
            <HandoffList handoffs={handoffs} />
          </div>
        ))}
        {current.length === LIST_LIMIT && <p className="quiet">Showing the {LIST_LIMIT} most recent.</p>}
      </section>
    </>
  );
}

function DraftPanel({ draft }: { draft: Handoff }) {
  return (
    <div className="draft-panel">
      <div className="draft-text">
        <p className="draft-next">{draft.next}</p>
        <p>
          Written {draft.agent && `by ${draft.agent} `}for {draft.repo} on {draft.branch}, {formatAge(draft.updatedAt)}
        </p>
      </div>
      <Link className="button" href={`/handoffs/${draft.id}`}>
        Review draft
      </Link>
    </div>
  );
}

function NoHandoffs() {
  return (
    <Message title="No handoffs yet">
      <p>At the end of a session, tell your agent:</p>
      <p className="say">Hand off this work</p>
      <p className="quiet">The draft waits here until you’ve read it. Nobody else sees it before you publish.</p>
    </Message>
  );
}
