import { type FormEvent, type ReactNode, useEffect, useId, useState } from "react";
import { DETAILS_LIMIT, type KnownIssue, PROBLEM_LIMIT, shortenGithubLink } from "../../src/known-issue.ts";
import { ApiError, type KnownIssueDraft } from "../_lib/api.ts";
import { findSimilar } from "../_lib/known-issues.ts";
import Link from "../_ui/link.tsx";

const PAUSE_MS = 300;

type Fields = Omit<KnownIssueDraft, "separate" | "github"> & { github: string };

type Props = {
  start: Fields;
  /** Known issues that the new one might repeat. */
  open?: KnownIssue[];
  /** Fields that only some forms have. */
  children?: ReactNode;
  save: (draft: KnownIssueDraft) => Promise<void>;
  explain: (error: unknown) => string | null;
  /** Receives whether the form is saving, and whether another known issue has the same GitHub issue. */
  actions: (isSaving: boolean, isDuplicate: boolean) => ReactNode;
};

export function KnownIssueForm({ start, open = [], children, save, explain, actions }: Props) {
  const id = useId();
  const [draft, setDraft] = useState(start);
  const [duplicate, setDuplicate] = useState<KnownIssue | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function change(part: Partial<Fields>) {
    setDraft((before) => ({ ...before, ...part }));
    setProblem(null);
  }

  function changeGithub(github: string) {
    const repo = /^([^/]+\/[^/]+)#\d+$/.exec(shortenGithubLink(github))?.[1];
    change({ github, ...(repo && !draft.repo.trim() && { repo }) });
    setDuplicate(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setProblem(null);
    try {
      await save({ ...draft, github: draft.github.trim() || null, separate: duplicate !== null });
    } catch (error) {
      const reason = explain(error);
      if (reason === null && error instanceof ApiError && error.knownIssue) setDuplicate(error.knownIssue);
      else setProblem(reason ?? explainFailure(error));
      setIsSaving(false);
    }
  }

  return (
    <form className="decision-form" onSubmit={submit} aria-describedby={problem ? `${id}-problem` : undefined}>
      {children}
      <div className="field">
        <label htmlFor={`${id}-wrong`}>What goes wrong?</label>
        <textarea
          id={`${id}-wrong`}
          className="one-line"
          rows={1}
          required
          maxLength={PROBLEM_LIMIT}
          value={draft.problem}
          aria-describedby={`${id}-wrong-hint`}
          onChange={(event) => change({ problem: event.target.value.replace(/\n/g, " ") })}
          onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.preventDefault()}
        />
        <p id={`${id}-wrong-hint`} className="quiet">
          One sentence, as someone who runs into it would say it.
        </p>
      </div>
      <Similar typed={draft.problem} open={open} />
      <div className="field">
        <label htmlFor={`${id}-symptoms`}>How do you recognise it?</label>
        <textarea
          id={`${id}-symptoms`}
          maxLength={DETAILS_LIMIT}
          value={draft.symptoms}
          aria-describedby={`${id}-symptoms-hint`}
          onChange={(event) => change({ symptoms: event.target.value })}
        />
        <p id={`${id}-symptoms-hint`} className="quiet">
          Optional. The exact error text helps others find this.
        </p>
      </div>
      <div className="field">
        <label htmlFor={`${id}-workaround`}>Is there a workaround?</label>
        <textarea
          id={`${id}-workaround`}
          maxLength={DETAILS_LIMIT}
          value={draft.workaround}
          aria-describedby={`${id}-workaround-hint`}
          onChange={(event) => change({ workaround: event.target.value })}
        />
        <p id={`${id}-workaround-hint`} className="quiet">
          Leave it empty if there is none yet.
        </p>
      </div>
      <div className="field-pair">
        <div className="field">
          <label htmlFor={`${id}-github`}>Which GitHub issue tracks it?</label>
          <input
            id={`${id}-github`}
            value={draft.github}
            placeholder="Link or owner/name#123"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={`${id}-github-hint`}
            onChange={(event) => changeGithub(event.target.value)}
          />
          <p id={`${id}-github-hint`} className="quiet">
            Optional.
          </p>
        </div>
        <div className="field">
          <label htmlFor={`${id}-repo`}>Which repo has the problem?</label>
          <input
            id={`${id}-repo`}
            required
            value={draft.repo}
            placeholder="owner/name"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => change({ repo: event.target.value })}
          />
        </div>
      </div>
      {duplicate && (
        <div className="note warning" role="alert">
          <strong>Not saved: that GitHub issue is already here</strong>
          <Existing knownIssue={duplicate} />
          <p>If yours is a different problem that the same GitHub issue covers, save it separately.</p>
        </div>
      )}
      {problem && (
        <p id={`${id}-problem`} className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="form-actions">{actions(isSaving, duplicate !== null)}</div>
    </form>
  );
}

function Similar({ typed, open }: { typed: string; open: KnownIssue[] }) {
  const [settled, setSettled] = useState("");
  // The fields below would jump at every letter otherwise.
  useEffect(() => {
    const timer = setTimeout(() => setSettled(typed), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const similar = findSimilar(settled, open);
  return (
    <div role="status" className={similar.length > 0 ? "similar" : "visually-hidden"}>
      {similar.length > 0 && <strong>Is it one of these?</strong>}
      {similar.map((knownIssue) => (
        <Existing key={knownIssue.id} knownIssue={knownIssue} />
      ))}
    </div>
  );
}

/** Opens in a new tab, because the form would lose what was typed. */
function Existing({ knownIssue: { id, problem, state } }: { knownIssue: KnownIssue }) {
  return (
    <p>
      <Link className="thread-link" href={`/known-issues/${id}`} target="_blank">
        {problem}
      </Link>
      <br />
      <span className="quiet">
        Known issue {id}, {state}
      </span>
    </p>
  );
}

function explainFailure(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "The connection was lost. Look in Known issues to see whether it was saved before you try again.";
  }
  if (error.problems.length > 0) return `Not saved: ${error.problems.join("; ")}.`;
  if (error.status === 401) return "Not saved: you’re signed out. Copy your text, then reload to sign in again.";
  return "Not saved. Try again.";
}
