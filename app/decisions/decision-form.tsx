import { type FormEvent, type ReactNode, useId, useState } from "react";
import { type Decision, type DecisionLink, OUTCOME_LIMIT, REASON_LIMIT } from "../../src/decision.ts";
import { ApiError, type DecisionDraft, getJson } from "../_lib/api.ts";
import { useApi } from "../_lib/use-api.ts";
import { Chevron } from "../_ui/chevron.tsx";
import { usePeople } from "../_ui/people.tsx";

const loadDecided = async (signal: AbortSignal) =>
  (await getJson<{ decisions: Decision[] }>("/decisions?state=decided", signal)).decisions;

type Props = {
  start: DecisionDraft;
  /** What `start` replaces, for when it is not among the latest decisions. */
  replaced?: Pick<DecisionLink, "id" | "outcome"> | null;
  /** Fields that only some forms have. */
  children?: ReactNode;
  save: (draft: DecisionDraft, submitter: string) => Promise<void>;
  explain: (error: unknown) => string | null;
  /** Receives whether the form is saving. The clicked button's value reaches `save`. */
  actions: (isSaving: boolean) => ReactNode;
};

export function DecisionForm({ start, replaced, children, save, explain, actions }: Props) {
  const id = useId();
  const { people } = usePeople();
  const decided = useApi(loadDecided);
  const [draft, setDraft] = useState(start);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const found: Pick<DecisionLink, "id" | "outcome">[] = decided.status === "ready" ? decided.data : [];
  const replaceable = replaced && !found.some((one) => one.id === replaced.id) ? [replaced, ...found] : found;
  const owners = people.some(({ name }) => name === draft.owner) ? people.map(({ name }) => name) : [draft.owner];

  function change(part: Partial<DecisionDraft>) {
    setDraft((before) => ({ ...before, ...part }));
    setProblem(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    setIsSaving(true);
    setProblem(null);
    try {
      await save({ ...draft, outcome: draft.outcome.trim(), reason: draft.reason.trim() }, submitter?.value ?? "");
    } catch (error) {
      setProblem(explain(error) ?? explainFailure(error));
      setIsSaving(false);
    }
  }

  return (
    <form className="decision-form" onSubmit={submit} aria-describedby={problem ? `${id}-problem` : undefined}>
      {children}
      <div className="field">
        <label htmlFor={`${id}-outcome`}>What was decided, or should be?</label>
        <textarea
          id={`${id}-outcome`}
          className="one-line"
          rows={1}
          required
          maxLength={OUTCOME_LIMIT}
          value={draft.outcome}
          aria-describedby={`${id}-outcome-hint`}
          onChange={(event) => change({ outcome: event.target.value.replace(/\n/g, " ") })}
          onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.preventDefault()}
        />
        <p id={`${id}-outcome-hint`} className="quiet">
          One sentence that makes sense without the thread.
        </p>
      </div>
      <div className="field">
        <label htmlFor={`${id}-reason`}>Why?</label>
        <textarea
          id={`${id}-reason`}
          required
          maxLength={REASON_LIMIT}
          value={draft.reason}
          onChange={(event) => change({ reason: event.target.value })}
        />
      </div>
      <div className="field-pair">
        <div className="field">
          <label htmlFor={`${id}-owner`}>Who owns it?</label>
          <Select
            id={`${id}-owner`}
            value={draft.owner}
            onChange={(owner) => change({ owner })}
            options={owners.map((name) => [name, name])}
            describedBy={`${id}-owner-hint`}
          />
          <p id={`${id}-owner-hint`} className="quiet">
            They see it through and answer questions about it.
          </p>
        </div>
        <div className="field">
          <label htmlFor={`${id}-replaces`}>Does it replace one?</label>
          <Select
            id={`${id}-replaces`}
            value={`${draft.replaces ?? ""}`}
            onChange={(value) => change({ replaces: value === "" ? null : Number(value) })}
            options={[["", "No"], ...replaceable.map(({ id, outcome }): [string, string] => [`${id}`, `${id}: ${outcome}`])]}
          />
          {decided.status === "failed" && <p className="quiet">The decisions didn’t load. Reload the page to pick one.</p>}
        </div>
      </div>
      {problem && (
        <p id={`${id}-problem`} className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="form-actions">{actions(isSaving)}</div>
    </form>
  );
}

type SelectProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: [value: string, label: string][];
  describedBy?: string;
};

export function Select({ id, value, onChange, options, describedBy }: SelectProps) {
  return (
    <div className="select">
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-describedby={describedBy}>
        {options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <Chevron direction="right" />
    </div>
  );
}

function explainFailure(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "The connection was lost. Look in Decisions to see whether it was saved before you try again.";
  }
  if (error.problems.length > 0) return `Not saved: ${error.problems.join("; ")}.`;
  if (error.status === 401) return "Not saved: you’re signed out. Copy your text, then reload to sign in again.";
  return "Not saved. Try again.";
}
