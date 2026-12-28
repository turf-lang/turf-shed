import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { ENDING_LIMIT, type KnownIssue } from "../../../src/known-issue.ts";
import type { Message } from "../../../src/message.ts";
import type { Person } from "../../../src/person.ts";
import { ApiError, changeKnownIssue, closeKnownIssue, reopenKnownIssue } from "../../_lib/api.ts";
import { githubUrl } from "../../_lib/known-issues.ts";
import { type LoadedKnownIssue, loadKnownIssue } from "../../_lib/load-known-issues.ts";
import { shownName, writerOf } from "../../_lib/people.ts";
import { formatAge, formatMoment } from "../../_lib/time.ts";
import { useClock } from "../../_lib/use-preferences.ts";
import { useNews } from "../../_lib/use-news.ts";
import { Avatar } from "../../_ui/avatar.tsx";
import { BackLink } from "../../_ui/back-link.tsx";
import { KnownIssueState } from "../../_ui/known-issue-state.tsx";
import { KeyRemoved, KeyRemovedWhileWriting, RemoveKeyButton } from "../../_ui/leak-box.tsx";
import { Notes } from "../../_ui/notes.tsx";
import { PageTitle } from "../../_ui/page-title.tsx";
import { Name, Profile, usePeople, Writer } from "../../_ui/people.tsx";
import { ThreadSummary } from "../../_ui/thread-summary.tsx";
import { KnownIssueForm } from "../known-issue-form.tsx";

export function KnownIssueView({ loaded }: { loaded: LoadedKnownIssue }) {
  const [{ knownIssue, thread }, setShown] = useState(loaded);
  const [mode, setMode] = useState<"reading" | "closing" | "editing">("reading");
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [turned, setTurned] = useState(0);
  const { people } = usePeople();
  const top = useRef<HTMLDivElement>(null);
  const { id, state } = knownIssue;

  const show = (latest: KnownIssue) => setShown((before) => ({ ...before, knownIssue: latest }));

  async function load(signal: AbortSignal) {
    const latest = await loadKnownIssue(id, signal);
    if (!signal.aborted) setShown(latest);
  }
  useNews("known-issues", load, isBusy || mode !== "reading");

  useEffect(() => {
    if (turned === 0) return;
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }, [turned]);

  async function turn(send: () => Promise<KnownIssue>) {
    if (isBusy) return;
    setIsBusy(true);
    setProblem(null);
    try {
      show(await send());
      setMode("reading");
      setTurned((count) => count + 1);
    } catch (error) {
      const latest = error instanceof ApiError ? error.knownIssue : null;
      if (latest) {
        show(latest);
        setMode("reading");
      }
      setProblem(latest ? `${shownName(people, latest.stateBy!)} got there first. This is how it stands now.` : explain(error));
    }
    setIsBusy(false);
  }

  if (mode === "editing") {
    return (
      <EditKnownIssue
        knownIssue={knownIssue}
        show={show}
        close={() => {
          setMode("reading");
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  const trouble = problem && (
    <p className="problem" role="alert">
      {problem}
    </p>
  );
  return (
    <>
      <PageTitle>{`Known issue ${id}`}</PageTitle>
      <div className="stack" ref={top} tabIndex={-1}>
        <BackLink href="/known-issues">All known issues</BackLink>
        <KnownIssueSheet knownIssue={knownIssue} thread={thread} />
        <RemoveKeyButton />
      </div>
      {state === "closed" && (
        <div className="reopen">
          <button className="button" disabled={isBusy} onClick={() => turn(() => reopenKnownIssue(id))}>
            Reopen
          </button>
          {trouble}
        </div>
      )}
      {state === "open" && mode === "closing" && (
        <ClosingForm
          isBusy={isBusy}
          close={(ending) => turn(() => closeKnownIssue(id, ending))}
          cancel={() => {
            setProblem(null);
            setMode("reading");
          }}
        >
          {trouble}
        </ClosingForm>
      )}
      {state === "open" && mode === "reading" && (
        <div className="action-bar">
          {trouble}
          <button className="button" onClick={() => setMode("closing")}>
            Mark as closed
          </button>
          <button className="button" onClick={() => setMode("editing")}>
            Edit
          </button>
        </div>
      )}
    </>
  );
}

function KnownIssueSheet({ knownIssue, thread }: { knownIssue: KnownIssue; thread: Message }) {
  useClock();
  const { id, repo, github, problem, symptoms, workaround, state, ending, author } = knownIssue;
  const { people } = usePeople();
  const latest = describeLatest(knownIssue, people);
  return (
    <article className="sheet">
      <div className="sheet-top">
        <div className="byline">
          <Profile who={{ name: author, agent: null }}>
            <Avatar name={author} />
            <span className="visually-hidden">Profile of <Name of={author} /></span>
          </Profile>
          <p>
            Added by <Writer of={knownIssue} />, {formatAge(knownIssue.createdAt)}
            {latest && (
              <>
                <br />
                <span className="quiet">{latest}</span>
              </>
            )}
          </p>
        </div>
        <div className="decision-headline">
          <p>
            <KnownIssueState state={state} />
            <span className="quiet">Known issue {id}</span>
            <span className="quiet">{repo}</span>
          </p>
          <h1 className="next">{problem}</h1>
        </div>
        <KeyRemoved from={knownIssue} />
      </div>
      {ending !== null && <Part title="How it ended"><Notes text={ending} /></Part>}
      <Part title="Workaround">{workaround ? <Notes text={workaround} /> : <p className="quiet">None yet</p>}</Part>
      {symptoms && (
        <Part title="How to recognise it">
          <Notes text={symptoms} />
        </Part>
      )}
      <Part title="GitHub">
        {github === null ? (
          <p className="quiet">No issue tracks this.</p>
        ) : (
          <p>
            <a className="thread-link" href={githubUrl(github)} target="_blank" rel="noreferrer">
              {github}
            </a>
            <br />
            <span className="quiet">Shed doesn’t follow its status. Look there to see whether it’s fixed.</span>
          </p>
        )}
      </Part>
      <Part title="Discussion">
        <ThreadSummary thread={thread} />
      </Part>
    </article>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="part">
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  );
}

function describeLatest({ state, stateAt, stateBy, editedAt, editedBy, editedAgent }: KnownIssue, people: Person[]): string | null {
  if (state === "closed") return `Closed by ${shownName(people, stateBy!)}, ${formatMoment(stateAt!)}`;
  if (editedAt !== null && editedAt > (stateAt ?? "")) {
    return `Last changed by ${writerOf(people, { author: editedBy!, agent: editedAgent })}, ${formatAge(editedAt)}`;
  }
  return stateAt === null ? null : `Reopened by ${shownName(people, stateBy!)}, ${formatAge(stateAt)}`;
}

type ClosingProps = { isBusy: boolean; close: (ending: string) => void; cancel: () => void; children: ReactNode };

function ClosingForm({ isBusy, close, cancel, children }: ClosingProps) {
  const id = useId();
  const [ending, setEnding] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (ending.trim()) close(ending);
  }

  return (
    <form
      className="action-bar closing"
      aria-label="Close this known issue"
      onSubmit={submit}
      onKeyDown={(event) => event.key === "Escape" && !isBusy && cancel()}
    >
      <div className="field">
        <label htmlFor={id}>How did it end?</label>
        <input
          id={id}
          autoFocus
          required
          autoComplete="off"
          maxLength={ENDING_LIMIT}
          value={ending}
          aria-describedby={`${id}-hint`}
          onChange={(event) => setEnding(event.target.value)}
        />
        <p id={`${id}-hint`} className="quiet">
          For example the version with the fix, or why it won’t be fixed.
        </p>
      </div>
      {children}
      <div className="form-actions">
        <button className="button primary" disabled={isBusy}>
          {isBusy ? "Saving…" : "Close it"}
        </button>
        <button type="button" className="button" disabled={isBusy} onClick={cancel}>
          Keep it open
        </button>
      </div>
    </form>
  );
}

type EditProps = { knownIssue: KnownIssue; show: (latest: KnownIssue) => void; close: () => void };

function EditKnownIssue({ knownIssue, show, close }: EditProps) {
  const { id, repo, github, problem, symptoms, workaround, state, revision, editedBy, stateBy } = knownIssue;
  const [started] = useState(knownIssue);
  const hasChanged = revision !== started.revision;
  const isOpen = state === "open";
  return (
    <div className="stack">
      <PageTitle>{`Edit known issue ${id}`}</PageTitle>
      <h1>Edit this known issue</h1>
      {!isOpen && (
        <p className="note warning" role="alert">
          <strong><Name of={stateBy!} /> closed this while you were writing, so it can’t change.</strong> Copy any text you still need.
        </p>
      )}
      {isOpen && hasChanged && (
        <div className="note warning" role="alert">
          {knownIssue.redactedAt === started.redactedAt ? (
            <>
              <strong><Name of={editedBy!} /> changed this while you were writing</strong>
              <p>Your text is still here. If you save it, it takes the place of theirs:</p>
            </>
          ) : (
            <KeyRemovedWhileWriting by={knownIssue.redactedBy} />
          )}
          <p>{problem}</p>
          {symptoms && <Notes text={symptoms} />}
          {workaround && <Notes text={`Workaround: ${workaround}`} />}
          <p>
            {repo}
            {github && `, tracked by ${github}`}
          </p>
        </div>
      )}
      <KnownIssueForm
        start={{ ...started, github: started.github ?? "" }}
        save={async ({ repo, github, problem, symptoms, workaround, separate }) => {
          const draft = { repo, github, problem, symptoms, workaround, separate, revision };
          try {
            show(await changeKnownIssue(id, draft));
          } catch (error) {
            if (error instanceof ApiError && error.knownIssue?.id === id) show(error.knownIssue);
            throw error;
          }
          close();
        }}
        explain={(error) =>
          error instanceof ApiError && error.knownIssue?.id === id
            ? "Not saved: it changed while you were writing. See above."
            : null
        }
        actions={(isSaving, isDuplicate) => (
          <>
            <button className="button primary" disabled={isSaving || !isOpen}>
              {isDuplicate ? "Save it separately" : hasChanged && isOpen ? "Save over their version" : "Save"}
            </button>
            <button type="button" className="button" disabled={isSaving} onClick={close}>
              Cancel
            </button>
          </>
        )}
      />
    </div>
  );
}

function explain(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "The connection was lost. Reload this page to see whether that went through before you try again.";
  }
  if (error.problems.length > 0) return `Not saved: ${error.problems.join("; ")}.`;
  if (error.status === 401) return "Not saved: you’re signed out. Reload the page to sign in again.";
  return "Not saved. Try again.";
}
