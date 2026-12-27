"use client";

import { useState } from "react";
import { type KnownIssue, KNOWN_ISSUE_LIST_LIMIT } from "../../src/known-issue.ts";
import { groupByRepo } from "../_lib/history.ts";
import { loadClosedIssues, loadOpenIssues } from "../_lib/load-known-issues.ts";
import { useLiveApi } from "../_lib/use-news.ts";
import { KnownIssueList } from "../_ui/known-issue-list.tsx";
import { LoadResult } from "../_ui/load-result.tsx";
import { Loading } from "../_ui/loading.tsx";
import { Message } from "../_ui/message.tsx";
import { PageTitle } from "../_ui/page-title.tsx";

export default function KnownIssuesPage() {
  const open = useLiveApi("known-issues", loadOpenIssues);
  return <LoadResult result={open}>{(data) => <Content open={data} />}</LoadResult>;
}

function Content({ open }: { open: KnownIssue[] }) {
  return (
    <>
      <PageTitle>Known issues</PageTitle>
      {open.length === 0 ? (
        <NothingOpen />
      ) : (
        <section className="stack">
          <h1>Open now</h1>
          <Repos knownIssues={open} Heading="h2" />
        </section>
      )}
      <ClosedIssues />
    </>
  );
}

function Repos({ knownIssues, Heading }: { knownIssues: KnownIssue[]; Heading: "h2" | "h3" }) {
  return (
    <>
      {groupByRepo(knownIssues).map(({ repo, items }) => (
        <div className="sheet" key={repo}>
          <Heading className="sheet-title">{repo}</Heading>
          <KnownIssueList knownIssues={items} />
        </div>
      ))}
      {knownIssues.length === KNOWN_ISSUE_LIST_LIMIT && (
        <p className="quiet">Showing the {KNOWN_ISSUE_LIST_LIMIT} most recent.</p>
      )}
    </>
  );
}

function ClosedIssues() {
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) return <LoadedClosed />;
  return (
    <button className="button show-closed" onClick={() => setIsOpen(true)}>
      Show closed
    </button>
  );
}

function LoadedClosed() {
  const closed = useLiveApi("known-issues", loadClosedIssues);
  return (
    <section className="stack">
      <h2>Closed</h2>
      {closed.status === "loading" && (
        <p className="quiet" role="status">
          <Loading />
        </p>
      )}
      {closed.status === "failed" && (
        <p className="quiet" role="status">
          These didn’t load. Reload the page to try again.
        </p>
      )}
      {closed.status === "ready" && closed.data.length === 0 && <p className="quiet">Nothing has been closed yet.</p>}
      {closed.status === "ready" && <Repos knownIssues={closed.data} Heading="h3" />}
    </section>
  );
}

function NothingOpen() {
  return (
    <Message title="No open known issues">
      <p>When a problem will be around for a while, tell your agent:</p>
      <p className="say">Add this as a known issue</p>
      <p className="quiet">
        They’re for problems that are hard to fix, or that affect where the project goes. Other bugs belong on GitHub.
      </p>
    </Message>
  );
}
