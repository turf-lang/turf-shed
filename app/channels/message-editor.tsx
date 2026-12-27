import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { ApiError } from "../_lib/api.ts";
import { Floating } from "../_ui/floating.tsx";
import { useMentionPicker } from "./mention-picker.tsx";
import { isSendKey } from "./send-key.ts";

type Props = { body: string; save: (body: string) => Promise<void>; close: () => void };

export function MessageEditor({ body, save, close }: Props) {
  const [text, setText] = useState(body);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const problemId = useId();
  const picker = useMentionPicker(textarea, text, setText);

  useEffect(() => {
    form.current!.scrollIntoView({ block: "nearest" });
  }, []);

  function finish() {
    form.current?.closest(".pane")?.querySelector<HTMLElement>(".composer textarea")?.focus();
    close();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next = text.trim();
    if (!next || isSaving) return;
    if (next === body) return finish();
    setIsSaving(true);
    setProblem(null);
    try {
      await save(next);
      finish();
    } catch (error) {
      setProblem(explain(error));
      setIsSaving(false);
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    if (picker.takeKey(event)) return;
    if (event.key === "Escape" && !event.nativeEvent.isComposing) {
      // In a thread, Escape would also close the thread.
      event.stopPropagation();
      if (!isSaving) finish();
    } else if (isSendKey(event)) {
      event.preventDefault();
      form.current?.requestSubmit();
    }
  }

  return (
    <form className="post-editor" ref={form} onSubmit={submit} onKeyDown={onKeyDown}>
      <div className="composer-box" ref={box}>
        <textarea
          {...picker.field}
          ref={textarea}
          autoFocus
          rows={1}
          value={text}
          maxLength={4_000}
          readOnly={isSaving}
          onFocus={(event) => event.target.setSelectionRange(text.length, text.length)}
          onChange={(event) => {
            setText(event.target.value);
            picker.track(event.target);
          }}
          aria-label="Edit message"
          aria-describedby={problem ? problemId : undefined}
        />
      </div>
      {picker.list && <Floating anchor={box}>{picker.list}</Floating>}
      {problem && (
        <p id={problemId} className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="post-editor-actions">
        <button className="button primary" disabled={isSaving || !text.trim()}>
          {isSaving ? "Saving…" : "Save"}
        </button>
        <button type="button" className="button" disabled={isSaving} onClick={finish}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function explain(error: unknown): string {
  if (!(error instanceof ApiError)) return "The connection was lost. Try saving again.";
  if (error.problems.length > 0) return `Not saved: ${error.problems.join("; ").replace(/^body/, "it")}.`;
  if (error.status === 401) return "Not saved: you’re signed out. Copy your text, then reload to sign in again.";
  if (error.status === 404) return "Not saved: this message can’t be edited any more.";
  return "Not saved. Try again.";
}
