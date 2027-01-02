import { type FormEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { ApiError, renameChannel } from "../_lib/api.ts";
import { tidyName } from "../_lib/channels.ts";
import { Icon } from "./icon.tsx";

type Props = {
  channel: string;
  /** Loads the list of channels again. */
  refresh: () => void;
  close: () => void;
};

export function RenameChannel({ channel, refresh, close }: Props) {
  const [name, setName] = useState(channel);
  const [problem, setProblem] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const end = () => dialog.current?.close();

  useLayoutEffect(() => {
    dialog.current!.showModal();
    field.current!.select();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const tidy = tidyName(name);
    if (!tidy || isSaving) return;
    if (tidy === channel) return end();
    setIsSaving(true);
    setProblem(null);
    try {
      await renameChannel(channel, tidy);
      refresh();
      end();
    } catch (error) {
      setProblem(explain(error));
      setIsSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="settings agent-box"
      aria-labelledby={`${id}-title`}
      onClose={close}
      onClick={(event) => event.target === event.currentTarget && end()}
    >
      <header className="pane-header">
        <h2 id={`${id}-title`}>Rename #{channel}</h2>
        <button className="icon-button pane-end" aria-label="Close" onClick={end}>
          <Icon name="close" />
        </button>
      </header>
      <div className="agent-box-body">
        <form className="agent-box-step" onSubmit={submit}>
          <div className="field">
            <label htmlFor={id}>New name</label>
            <input
              ref={field}
              id={id}
              required
              value={name}
              maxLength={41}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-describedby={problem ? `${id}-problem` : `${id}-hint`}
              onChange={(event) => {
                setName(event.target.value);
                setProblem(null);
              }}
            />
            {problem ? (
              <p id={`${id}-problem`} className="problem" role="alert">
                {problem}
              </p>
            ) : (
              <p id={`${id}-hint`} className="quiet">
                It changes for everyone. Links to #{channel} keep working.
              </p>
            )}
          </div>
          <div className="agent-box-actions">
            <button type="button" className="button" onClick={end}>
              Cancel
            </button>
            <button className="button primary" disabled={isSaving || !name.trim()}>
              {isSaving ? "Renaming…" : "Rename"}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

function explain(error: unknown): string {
  const status = error instanceof ApiError ? error.status : null;
  if (status === 409) return "Another channel has this name, or had it before.";
  if (status === 400) return "Use lowercase letters, numbers and hyphens, up to 40 characters.";
  if (status === 401) return "You’re signed out. Reload the page to sign in again.";
  return "The channel wasn’t renamed. Try again.";
}
