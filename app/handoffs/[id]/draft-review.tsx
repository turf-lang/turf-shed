import { type ReactNode, useEffect, useRef, useState } from "react";
import { branchHistory, changedFields } from "../../_lib/history.ts";
import type { LoadedHandoff } from "../../_lib/load-handoff.ts";
import { BackLink } from "../../_ui/back-link.tsx";
import { HandoffSection } from "../../_ui/handoff-list.tsx";
import { HandoffSheet } from "../../_ui/handoff-sheet.tsx";
import Link from "../../_ui/link.tsx";
import { NotFoundMessage } from "../../_ui/load-result.tsx";
import { Name } from "../../_ui/people.tsx";
import { type Problem, useDraftReview } from "./use-draft-review.ts";

type Props = { loaded: LoadedHandoff; renderPublished: (latest: LoadedHandoff) => ReactNode };

export function DraftReview({ loaded, renderPublished }: Props) {
  const review = useDraftReview(loaded);
  const { shown, seen, phase, problem } = review;
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (phase !== "published" && !problem && shown === seen) return;
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }, [phase === "published", problem, shown, seen]);

  if (phase === "gone") return <NotFoundMessage />;
  if (shown.handoff.state !== "draft") return renderPublished(shown);

  const { current, earlier } = branchHistory(shown.handoff, shown.sameBranch);
  const isPublished = phase === "published";
  return (
    <>
      <div className="stack">
        <BackLink />
        <div className="stack" ref={top} tabIndex={-1}>
          {!isPublished && <Notice problem={problem} shown={shown} seen={seen} />}
          <div>
            <h1>{isPublished ? "Your team can pick this up now" : "Read this before your team does"}</h1>
            <p className="quiet">
              {isPublished
                ? `This is now the current handoff for ${shown.handoff.repo} on ${shown.handoff.branch}.`
                : "Only you can see it. Once published, it can’t be changed or deleted. If something is wrong, ask your agent to change the draft."}
            </p>
          </div>
        </div>
        <HandoffSheet handoff={shown.handoff} before={isPublished ? undefined : seen.handoff} headingLevel="h2" />
      </div>
      {current && <HandoffSection title={isPublished ? "This replaced" : "This will replace"} handoffs={[current]} />}
      <HandoffSection title="Earlier on this branch" handoffs={earlier} />
      <ActionBar review={review} hasChanges={shown !== seen} />
    </>
  );
}

function Notice({ problem, shown, seen }: { problem: Problem | null; shown: LoadedHandoff; seen: LoadedHandoff }) {
  const { current } = branchHistory(shown.handoff, shown.sameBranch);
  const changeCount = changedFields(seen.handoff, shown.handoff).length;
  const replacesAnother = current?.id !== branchHistory(seen.handoff, seen.sameBranch).current?.id;
  if (!problem && changeCount === 0 && !replacesAnother) return null;

  return (
    <div className="note warning" role="alert">
      {problem && <strong>{PROBLEMS[problem].title}</strong>}
      {problem && PROBLEMS[problem].advice && <p>{PROBLEMS[problem].advice}</p>}
      {changeCount > 0 && <p>The draft has changed. What changed is marked below.</p>}
      {replacesAnother && current && (
        <p>
          <Name of={current.author} /> has published a newer handoff for this branch.{" "}
          <Link href={`/handoffs/${current.id}`}>Read it</Link> before you replace it.
        </p>
      )}
      {problem === "signed-out" && (
        <button className="button" onClick={() => location.reload()}>
          Sign in again
        </button>
      )}
    </div>
  );
}

const PROBLEMS: Record<Problem, { title: string; advice?: string }> = {
  refused: { title: "Not published: something changed while you were reading" },
  failed: { title: "That didn’t work", advice: "Nothing was published or discarded. Try again." },
  unknown: {
    title: "The connection was lost",
    advice: "Shed can’t tell whether that went through. Reload this page to check before you try again.",
  },
  "signed-out": {
    title: "You’re signed out",
    advice: "Nothing was published or discarded. Sign in again and you’ll come back to this draft.",
  },
};

type ActionBarProps = { review: ReturnType<typeof useDraftReview>; hasChanges: boolean };

function ActionBar({ review, hasChanges }: ActionBarProps) {
  const [isAsking, setIsAsking] = useState(false);
  const discardButton = useRef<HTMLButtonElement>(null);
  const { phase, isPaused, hasNewerVersion } = review;
  const isBusy = phase !== "reading";

  if (phase === "published") {
    return (
      <div className="action-bar" role="status">
        <strong>Published to the team</strong>
        <Link className="button primary" href="/handoffs">
          All handoffs
        </Link>
      </div>
    );
  }
  if (hasNewerVersion && !isBusy) {
    return (
      <div className="action-bar" role="status">
        <strong>Something changed since you opened this</strong>
        <button className="button primary" onClick={review.showNewerVersion}>
          Show what changed
        </button>
      </div>
    );
  }
  if (isAsking) {
    return (
      <div className="action-bar" role="group" aria-label="Discard this draft">
        <strong>Discard this draft for good?</strong>
        <button
          className="button danger"
          disabled={isBusy}
          onClick={() => review.discardDraft().then(() => setIsAsking(false))}
        >
          {phase === "discarding" ? "Discarding…" : "Discard draft"}
        </button>
        <button
          className="button"
          autoFocus
          disabled={isBusy}
          onClick={() => {
            setIsAsking(false);
            requestAnimationFrame(() => discardButton.current?.focus());
          }}
        >
          Keep it
        </button>
      </div>
    );
  }
  return (
    <div className="action-bar">
      <button className="button primary" disabled={isBusy || isPaused} onClick={review.publishDraft}>
        {phase === "publishing" ? "Publishing…" : hasChanges ? "Publish this version" : "Publish to the team"}
      </button>
      <button className="button" ref={discardButton} disabled={isBusy} onClick={() => setIsAsking(true)}>
        Discard
      </button>
    </div>
  );
}
