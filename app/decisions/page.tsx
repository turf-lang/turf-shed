"use client";

import { useState } from "react";
import { type Decision, DECISION_LIST_LIMIT } from "../../src/decision.ts";
import { groupByMonth } from "../_lib/decisions.ts";
import { loadDecisions, loadPastDecisions } from "../_lib/load-decisions.ts";
import { formatAge } from "../_lib/time.ts";
import { useLiveApi } from "../_lib/use-news.ts";
import { DecisionList } from "../_ui/decision-list.tsx";
import Link from "../_ui/link.tsx";
import { LoadResult } from "../_ui/load-result.tsx";
import { Loading } from "../_ui/loading.tsx";
import { Message } from "../_ui/message.tsx";
import { PageTitle } from "../_ui/page-title.tsx";
import { Writer } from "../_ui/people.tsx";
import { useViewer } from "../_ui/viewer.tsx";

export default function DecisionsPage() {
  const decisions = useLiveApi("decisions", loadDecisions);
  const { name, isLoading } = useViewer();
  return (
    <LoadResult result={isLoading && decisions.status === "ready" ? { status: "loading" } : decisions}>
      {(data) => <Content decisions={data} viewer={name} />}
    </LoadResult>
  );
}

function Content({ decisions, viewer }: { decisions: Decision[]; viewer: string | null }) {
  const proposals = decisions.filter(({ state }) => state === "proposed");
  const decided = decisions.filter(({ state }) => state === "decided");
  const own = proposals.filter(({ owner }) => owner === viewer);
  const others = proposals.filter(({ owner }) => owner !== viewer);
  return (
    <>
      <PageTitle>Decisions</PageTitle>
      {proposals.length > 0 && (
        <section className="stack">
          <h1>Waiting for a decision</h1>
          {own.map((proposal) => (
            <OwnProposal key={proposal.id} proposal={proposal} />
          ))}
          {others.length > 0 && (
            <div className="sheet">
              <DecisionList decisions={others} />
            </div>
          )}
        </section>
      )}
      {decisions.length === 0 ? (
        <NoDecisions />
      ) : (
        <section className="stack">
          {proposals.length > 0 ? <h2>What we decided</h2> : <h1>What we decided</h1>}
          {decided.length === 0 && <p className="quiet">Nothing has been decided yet.</p>}
          <Months decisions={decided} Heading={proposals.length > 0 ? "h3" : "h2"} />
          {decisions.length === DECISION_LIST_LIMIT && (
            <p className="quiet">Showing the {DECISION_LIST_LIMIT} most recent.</p>
          )}
        </section>
      )}
      <PastDecisions />
    </>
  );
}

function OwnProposal({ proposal }: { proposal: Decision }) {
  const { id, outcome, createdAt, channel } = proposal;
  return (
    <div className="draft-panel">
      <div className="draft-text">
        <p className="draft-next">{outcome}</p>
        <p>
          You own this. Decision {id}, proposed by <Writer of={proposal} />, {formatAge(createdAt)}, in #{channel}
        </p>
      </div>
      <Link className="button" href={`/decisions/${id}`}>
        Read and decide
      </Link>
    </div>
  );
}

function Months({ decisions, Heading }: { decisions: Decision[]; Heading: "h2" | "h3" }) {
  return groupByMonth(decisions).map(({ month, decisions }) => (
    <div className="sheet" key={month}>
      <Heading className="sheet-title">{month}</Heading>
      <DecisionList decisions={decisions} />
    </div>
  ));
}

function PastDecisions() {
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) return <LoadedPast />;
  return (
    <button className="button past-decisions" onClick={() => setIsOpen(true)}>
      Show replaced and dropped
    </button>
  );
}

function LoadedPast() {
  const past = useLiveApi("decisions", loadPastDecisions);
  return (
    <section className="stack">
      <h2>Replaced and dropped</h2>
      {past.status === "loading" && (
        <p className="quiet" role="status">
          <Loading />
        </p>
      )}
      {past.status === "failed" && (
        <p className="quiet" role="status">
          These didn’t load. Reload the page to try again.
        </p>
      )}
      {past.status === "ready" && past.data.length === 0 && (
        <p className="quiet">Nothing has been replaced or dropped.</p>
      )}
      {past.status === "ready" && <Months decisions={past.data} Heading="h3" />}
    </section>
  );
}

function NoDecisions() {
  return (
    <Message title="No decisions yet">
      <p>When a thread reaches an outcome, tell your agent:</p>
      <p className="say">Propose what we agreed in this thread as a decision</p>
      <p className="quiet">You can also propose one yourself. It counts once a person marks it as decided.</p>
    </Message>
  );
}
