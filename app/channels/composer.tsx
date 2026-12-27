import { type FormEvent, type KeyboardEvent, useId, useRef, useState } from "react";
import { ApiError } from "../_lib/api.ts";
import { keepUnsent, readUnsent } from "../_lib/unsent.ts";
import { useMentionPicker } from "./mention-picker.tsx";
import { isSendKey } from "./send-key.ts";
import { TypingLine, useTypingNotice } from "./typing-line.tsx";
import { Icon } from "../_ui/icon.tsx";

type Props = {
  channel: string;
  thread?: number;
  label: string;
  send: (body: string) => Promise<void>;
  editLast: () => void;
};

export function Composer({ channel, thread, label, send, editLast }: Props) {
  const draftKey = thread === undefined ? channel : `${channel}/${thread}`;
  const place = { channel, thread: thread ?? null };
  const [text, setText] = useState(() => readUnsent(draftKey));
  const [isSending, setIsSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const waiting = useRef<string[]>([]);
  const problemId = useId();
  const notice = useTypingNotice(place);
  const picker = useMentionPicker(textarea, text, change);

  function change(next: string) {
    setText(next);
    setProblem(null);
    keepUnsent(draftKey, next);
    notice.typed(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    // The box is free at once, and what is sent from it meanwhile waits its turn.
    change("");
    waiting.current.push(body);
    if (waiting.current.length > 1) return;
    setIsSending(true);
    try {
      while (waiting.current[0] !== undefined) {
        await send(waiting.current[0]);
        waiting.current.shift();
      }
    } catch (error) {
      change([...waiting.current.splice(0), readUnsent(draftKey)].filter(Boolean).join("\n"));
      setProblem(explain(error));
    }
    setIsSending(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (picker.takeKey(event)) return;
    if (event.key === "ArrowUp" && !text && !event.nativeEvent.isComposing) {
      event.preventDefault();
      editLast();
    } else if (isSendKey(event)) {
      event.preventDefault();
      form.current?.requestSubmit();
    }
  }

  return (
    <form className="composer" ref={form} onSubmit={submit}>
      {problem && (
        <p id={problemId} className="problem" role="alert">
          {problem}
        </p>
      )}
      {picker.list}
      <div className="composer-box">
        <textarea
          {...picker.field}
          ref={textarea}
          rows={1}
          value={text}
          maxLength={4_000}
          onChange={(event) => {
            change(event.target.value);
            picker.track(event.target);
          }}
          onKeyDown={onKeyDown}
          placeholder={label}
          aria-label={label}
          aria-describedby={problem ? problemId : undefined}
        />
        <button
          className="icon-button composer-send"
          aria-label="Send"
          disabled={!text.trim()}
          data-sending={isSending || undefined}
          // The text field has to keep the focus.
          onMouseDown={(event) => event.preventDefault()}
        >
          <Icon name="send" />
        </button>
      </div>
      <TypingLine {...place} />
    </form>
  );
}

function explain(error: unknown): string {
  if (!(error instanceof ApiError)) return "The connection was lost. Check whether it was sent before you try again.";
  if (error.problems.length > 0) return `Not sent: ${error.problems.join("; ").replace(/^body/, "it")}.`;
  if (error.status === 401) return "Not sent: you’re signed out. Reload to sign in again; your message will still be here.";
  return "Not sent. Try again.";
}
