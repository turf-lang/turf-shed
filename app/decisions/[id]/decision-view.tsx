import { useEffect, useRef, useState } from "react";
import type { Decision } from "../../../src/decision.ts";
import type { Message } from "../../../src/message.ts";
import type { Person } from "../../../src/person.ts";
import { ApiError, changeProposal } from "../../_lib/api.ts";
import { lastChangedBy } from "../../_lib/leaks.ts";
import type { LoadedDecision } from "../../_lib/load-decisions.ts";
import { shownName, writerOf } from "../../_lib/people.ts";
import { formatAge, formatDate, formatMoment } from "../../_lib/time.ts";
import { useClock } from "../../_lib/use-preferences.ts";
import { Avatar } from "../../_ui/avatar.tsx";
import { BackLink } from "../../_ui/back-link.tsx";
import { DecisionRow } from "../../_ui/decision-list.tsx";
import { DecisionState } from "../../_ui/decision-state.tsx";
import { KeyRemoved, KeyRemovedWhileWriting, RemoveKeyButton } from "../../_ui/leak-box.tsx";
import Link from "../../_ui/link.tsx";
import { Notes } from "../../_ui/notes.tsx";
import { PageTitle } from "../../_ui/page-title.tsx";
import { Name, Profile, usePeople } from "../../_ui/people.tsx";
import { ThreadSummary } from "../../_ui/thread-summary.tsx";
import { DecisionForm } from "../decision-form.tsx";
import { type Problem, useProposal } from "./use-proposal.ts";

export function DecisionView({ loaded }: { loaded: LoadedDecision }) {
  const [isEditing, setIsEditing] = useState(false);
  const proposal = useProposal(loaded, isEditing);
  const { decision, thread, problem, settledHere } = proposal;
  const top = useRef<HTMLDivElement>(null);
  const isOpen = decision.state === "proposed";

  useEffect(() => {
    if (!problem && !settledHere) return;
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }, [problem, settledHere, decision]);

  if (isEditing) {
    return (
      <EditProposal
        decision={decision}
        reload={proposal.reload}
        close={(saved) => {
          if (saved) proposal.showSaved(saved);
          setIsEditing(false);
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  return (
    <>
      <PageTitle>{`Decision ${decision.id}`}</PageTitle>
      <div className="stack" ref={top} tabIndex={-1}>
        <BackLink href="/decisions">All decisions</BackLink>
        {problem && <Notice problem={problem} decision={decision} />}
        {isOpen && (
          <div>
            <h1>Not decided yet</h1>
            <p className="quiet">
              Talk it over in the thread. Once it’s decided, it can’t change; only a newer decision can replace it.
            </p>
          </div>
        )}
        {decision.replacedBy && (
          <p className="note">
            <strong>This decision has been replaced.</strong>{" "}
            <Link href={`/decisions/${decision.replacedBy.id}`}>Read decision {decision.replacedBy.id}</Link>
          </p>
        )}
        <DecisionSheet decision={decision} thread={thread} headingLevel={isOpen ? "h2" : "h1"} />
        <RemoveKeyButton />
      </div>
      {isOpen && <ActionBar proposal={proposal} edit={() => setIsEditing(true)} />}
      {settledHere && (
        <div className="action-bar" role="status">
          <strong>{decision.state === "decided" ? "Decided. The thread says so too" : "Dropped"}</strong>
          <Link className="button primary" href="/decisions">
            All decisions
          </Link>
        </div>
      )}
      {!settledHere && decision.state === "decided" && (
        <Link
          className="button propose-replacement"
          href={`/decisions/new?${new URLSearchParams({ replaces: `${decision.id}`, channel: decision.channel })}`}
        >
          Propose a replacement
        </Link>
      )}
    </>
  );
}

type SheetProps = { decision: Decision; thread: Message; headingLevel: "h1" | "h2" };

function DecisionSheet({ decision, thread, headingLevel: Heading }: SheetProps) {
  useClock();
  const { id, outcome, reason, owner, state, replaces } = decision;
  const { people } = usePeople();
  return (
    <article className="sheet">
      <div className="sheet-top">
        <div className="byline">
          <Profile who={{ name: owner, agent: null }}>
            <Avatar name={owner} />
            <span className="visually-hidden">Profile of <Name of={owner} /></span>
          </Profile>
          <p>
            <Name of={owner} /> owns this
            <br />
            <span className="quiet">{describeHistory(decision, people)}</span>
          </p>
        </div>
        <div className="decision-headline">
          <p>
            <DecisionState state={state} />
            <span className="quiet">Decision {id}</span>
          </p>
          <Heading className="next">{outcome}</Heading>
        </div>
        <KeyRemoved from={decision} />
      </div>
      <section className="part">
        <h2>Why</h2>
        <div>
          <Notes text={reason} />
        </div>
      </section>
      <section className="part">
        <h2>Discussion</h2>
        <ThreadSummary thread={thread} />
      </section>
      {replaces && (
        <section className="part">
          <h2>{state === "proposed" ? "Would replace" : "Replaces"}</h2>
          <DecisionRow
            decision={replaces}
            about={`Decision ${replaces.id}, decided ${formatDate(replaces.settledAt!)}`}
            moment={replaces.settledAt!}
          />
        </section>
      )}
    </article>
  );
}

function describeHistory(decision: Decision, people: Person[]): string {
  const { state, createdAt, editedAt, editedBy, editedAgent, settledAt, settledBy } = decision;
  const proposed = `Proposed by ${writerOf(people, decision)}`;
  if (state === "proposed") {
    const editor = editedAt && writerOf(people, { author: editedBy!, agent: editedAgent });
    const edited = editedAt ? `. Last changed by ${editor}, ${formatAge(editedAt)}` : "";
    return `${proposed}, ${formatAge(createdAt)}${edited}`;
  }
  const settled = `${state === "dropped" ? "Dropped" : "Decided"} by ${shownName(people, settledBy!)}, ${formatMoment(settledAt!)}`;
  return createdAt === settledAt ? settled : `${settled}. ${proposed}`;
}

const PROBLEMS: Record<Exclude<Problem, "changed" | "already-replaced">, { title: string; advice: string }> = {
  failed: { title: "That didn’t work", advice: "Nothing was saved. Try again." },
  unknown: {
    title: "The connection was lost",
    advice: "Shed can’t tell whether that went through. Reload this page to check before you try again.",
  },
  "signed-out": {
    title: "You’re signed out",
    advice: "Nothing was saved. Sign in again and you’ll come back to this decision.",
  },
};

function Notice({ problem, decision }: { problem: Problem; decision: Decision }) {
  const { state, settledBy, replaces } = decision;
  const { people } = usePeople();
  if (problem === "changed") {
    const who = shownName(people, (state === "proposed" ? lastChangedBy(decision) : settledBy) ?? "Someone");
    const what = { proposed: `${who} changed this`, dropped: `${who} dropped this`, decided: "", replaced: "" };
    return (
      <div className="note warning" role="alert">
        <strong>{what[state] || `${who} marked this as decided`} while you were reading</strong>
        <p>{state === "proposed" ? "Read it again before you decide. This is how it stands now." : "This is how it stands now."}</p>
      </div>
    );
  }
  if (problem === "already-replaced") {
    return (
      <div className="note warning" role="alert">
        <strong>Not decided: another decision got there first</strong>
        <p>
          <Link href={`/decisions/${replaces?.id}`}>Decision {replaces?.id}</Link> has already been replaced. Read what
          replaced it, then edit this proposal or drop it.
        </p>
      </div>
    );
  }
  return (
    <div className="note warning" role="alert">
      <strong>{PROBLEMS[problem].title}</strong>
      <p>{PROBLEMS[problem].advice}</p>
      {problem === "signed-out" && (
        <button className="button" onClick={() => location.reload()}>
          Sign in again
        </button>
      )}
    </div>
  );
}

function ActionBar({ proposal, edit }: { proposal: ReturnType<typeof useProposal>; edit: () => void }) {
  const [isAsking, setIsAsking] = useState(false);
  const dropButton = useRef<HTMLButtonElement>(null);
  const { isBusy, isPaused, settle } = proposal;

  if (isAsking) {
    return (
      <div className="action-bar" role="group" aria-label="Drop this proposal">
        <strong>Drop this for good? It stays readable.</strong>
        <button
          className="button danger"
          disabled={isBusy || isPaused}
          onClick={() => settle("dropped").then(() => setIsAsking(false))}
        >
          Drop it
        </button>
        <button
          className="button"
          autoFocus
          disabled={isBusy}
          onClick={() => {
            setIsAsking(false);
            requestAnimationFrame(() => dropButton.current?.focus());
          }}
        >
          Keep it
        </button>
      </div>
    );
  }
  return (
    <div className="action-bar">
      <button className="button primary" disabled={isBusy || isPaused} onClick={() => settle("decided")}>
        {isBusy ? "Saving…" : "Mark as decided"}
      </button>
      <button className="button" disabled={isBusy} onClick={edit}>
        Edit
      </button>
      <button className="button" ref={dropButton} disabled={isBusy} onClick={() => setIsAsking(true)}>
        Drop
      </button>
    </div>
  );
}

type EditProps = {
  decision: Decision;
  reload: () => Promise<boolean>;
  close: (saved: Decision | null) => void;
};

function EditProposal({ decision, reload, close }: EditProps) {
  const { id, outcome, reason, owner, replaces, state, editedBy } = decision;
  const [started] = useState(decision);
  const hasChanged = decision.revision !== started.revision;
  return (
    <div className="stack">
      <PageTitle>{`Edit decision ${id}`}</PageTitle>
      <h1>Edit this proposal</h1>
      {state !== "proposed" && (
        <p className="note warning" role="alert">
          <strong>This was settled while you were writing, so it can’t change.</strong> Copy any text you still need.
        </p>
      )}
      {state === "proposed" && hasChanged && (
        <div className="note warning" role="alert">
          {decision.redactedAt === started.redactedAt ? (
            <>
              <strong><Name of={editedBy!} /> changed this while you were writing</strong>
              <p>Your text is still here. If you save it, it takes the place of theirs:</p>
            </>
          ) : (
            <KeyRemovedWhileWriting by={decision.redactedBy} />
          )}
          <p>{outcome}</p>
          <Notes text={reason} />
        </div>
      )}
      <DecisionForm
        start={{ outcome, reason, owner, replaces: replaces?.id ?? null }}
        replaced={replaces}
        save={async (draft) => {
          try {
            close(await changeProposal(id, { ...draft, revision: decision.revision }));
          } catch (error) {
            if (error instanceof ApiError && error.status === 409) await reload();
            throw error;
          }
        }}
        explain={(error) =>
          error instanceof ApiError && error.status === 409 ? "Not saved: it changed while you were writing. See above." : null
        }
        actions={(isSaving) => (
          <>
            <button className="button primary" disabled={isSaving || state !== "proposed"}>
              {hasChanged && state === "proposed" ? "Save over their version" : "Save"}
            </button>
            <button type="button" className="button" disabled={isSaving} onClick={() => close(null)}>
              Cancel
            </button>
          </>
        )}
      />
    </div>
  );
}
