import { type ClipboardEvent, type FormEvent, type ReactNode, useId, useState } from "react";
import { LINK_LIMIT, readGithubLink, SUMMARY_LIMIT, TITLE_LIMIT, UPDATE_KINDS } from "../../src/update.ts";
import { ApiError, type UpdateDraft } from "../_lib/api.ts";
import { addLinks, KIND_LABELS } from "../_lib/updates.ts";
import { Icon } from "../_ui/icon.tsx";
import { GithubLabel } from "./update-card.tsx";

type Props = {
  start: UpdateDraft;
  save: (draft: UpdateDraft) => Promise<void>;
  /** Receives whether the form is saving. */
  actions: (isSaving: boolean) => ReactNode;
};

export function UpdateForm({ start, save, actions }: Props) {
  const id = useId();
  const [draft, setDraft] = useState<UpdateDraft>(() => {
    const { kind, title, summary, repo, links } = start;
    return { kind, title, summary, repo, links };
  });
  const [link, setLink] = useState("");
  const [linkProblem, setLinkProblem] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { kind, title, summary, repo, links } = draft;

  function change(part: Partial<UpdateDraft>) {
    setDraft((before) => ({ ...before, ...part }));
    setProblem(null);
  }

  /** Returns the draft with the links in the text, or null when it holds anything else. */
  function take(text: string): UpdateDraft | null {
    const added = addLinks(links, text);
    if ("problem" in added) {
      setLinkProblem(added.problem);
      return null;
    }
    const next = { ...draft, links: added.links, repo: repo.trim() ? repo : readGithubLink(added.links[0]!)!.repo };
    setDraft(next);
    setLink("");
    setLinkProblem(null);
    setProblem(null);
    return next;
  }

  function onPaste(event: ClipboardEvent) {
    const text = event.clipboardData.getData("text");
    // Anything else goes into the field, where it can be put right.
    if (link || !text.trim() || "problem" in addLinks(links, text)) return;
    event.preventDefault();
    take(text);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isSaving) return;
    const finished = link.trim() ? take(link) : draft;
    if (!finished) return document.getElementById(`${id}-link`)?.focus();
    setIsSaving(true);
    setProblem(null);
    try {
      await save(finished);
    } catch (error) {
      setProblem(explainFailure(error));
      setIsSaving(false);
    }
  }

  return (
    <form className="decision-form" onSubmit={submit} aria-describedby={problem ? `${id}-problem` : undefined}>
      <fieldset className="field">
        <legend>What is it?</legend>
        <div className="kinds">
          {UPDATE_KINDS.map((value) => (
            <label key={value} className="kind">
              <input
                type="radio"
                name={`${id}-kind`}
                className="visually-hidden"
                checked={value === kind}
                onChange={() => change({ kind: value })}
              />
              <Icon name={value} />
              {KIND_LABELS[value]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor={`${id}-title`}>Title</label>
        <input
          id={`${id}-title`}
          required
          autoComplete="off"
          maxLength={TITLE_LIMIT}
          value={title}
          aria-describedby={`${id}-title-hint`}
          onChange={(event) => change({ title: event.target.value })}
        />
        <p id={`${id}-title-hint`} className="quiet">
          What is different now, in one line.
        </p>
      </div>
      <div className="field">
        <label htmlFor={`${id}-summary`}>Short summary</label>
        <textarea
          id={`${id}-summary`}
          className="short"
          required
          maxLength={SUMMARY_LIMIT}
          value={summary}
          aria-describedby={`${id}-summary-hint`}
          onChange={(event) => change({ summary: event.target.value.replace(/\n/g, " ") })}
        />
        <p id={`${id}-summary-hint`} className="quiet hint-row">
          <span>Two or three sentences. The details belong in the pull request.</span>
          <span>{SUMMARY_LIMIT - summary.length} left</span>
        </p>
      </div>
      <div className="field">
        <label htmlFor={`${id}-link`}>Pull requests and issues</label>
        {links.length > 0 && (
          <ul className="github-links">
            {links.map((url) => (
              <li key={url} className="github-link">
                <GithubLabel link={url} repo={repo} />
                <button
                  type="button"
                  aria-label={`Take out ${url}`}
                  onClick={() => change({ links: links.filter((other) => other !== url) })}
                >
                  <Icon name="close" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <input
          id={`${id}-link`}
          value={link}
          disabled={links.length === LINK_LIMIT}
          placeholder="Paste a GitHub link"
          inputMode="url"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={linkProblem !== null}
          aria-describedby={`${id}-link-hint`}
          onPaste={onPaste}
          onChange={(event) => {
            setLink(event.target.value);
            setLinkProblem(null);
          }}
          onBlur={() => link.trim() && take(link)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing || !link.trim()) return;
            event.preventDefault();
            take(link);
          }}
        />
        <p id={`${id}-link-hint`} className={linkProblem ? "problem" : "quiet"} role={linkProblem ? "alert" : undefined}>
          {linkProblem ?? `Optional, up to ${LINK_LIMIT}.`}
        </p>
      </div>
      <div className="field">
        <label htmlFor={`${id}-repo`}>Repo</label>
        <input
          id={`${id}-repo`}
          required
          value={repo}
          placeholder="owner/name"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change({ repo: event.target.value })}
        />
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

function explainFailure(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "The connection was lost. Look in Updates to see whether it was saved before you try again.";
  }
  if (error.problems.length > 0) return `Not saved: ${error.problems.join("; ")}.`;
  if (error.status === 401) return "Not saved: you’re signed out. Copy your text, then reload to sign in again.";
  if (error.status === 404) return "Not saved: this update was deleted.";
  if (error.status === 409) return "Not saved: it changed while you were writing. See above.";
  return "Not saved. Try again.";
}
