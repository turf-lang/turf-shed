import { type FormEvent, type KeyboardEvent, useId, useRef, useState } from "react";
import type { Answered } from "../../src/message.ts";
import { ApiError } from "../_lib/api.ts";
import { plainText } from "../_lib/notes.ts";
import { keepUnsent, readUnsent } from "../_lib/unsent.ts";
import { useMentionPicker } from "./mention-picker.tsx";
import { isSendKey } from "./send-key.ts";
import { TypingLine, useTypingNotice } from "./typing-line.tsx";
import type { Answering } from "./use-answering.ts";
import { Icon } from "../_ui/icon.tsx";
import { Writer } from "../_ui/people.tsx";

type Props = {
  channel: string;
  thread?: number;
  label: string;
  answering: Answering;
  send: (body: string, replyTo?: number) => Promise<void>;
  editLast: () => void;
};

export function Composer({ channel, thread, label, answering, send, editLast }: Props) {
  const draftKey = draftKeyOf(channel, thread);
  const { to: answered, field: textarea } = answering;
  const place = { channel, thread: thread ?? null };
  const [text, setText] = useState(() => readUnsent(draftKey));
  const [isSending, setIsSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const waiting = useRef<{ body: string; answered: Answered | null }[]>([]);
  const problemId = useId();
  const notice = useTypingNotice(place);
  const picker = useMentionPicker(textarea, text, change);

  function change(next: string) {
    setText(next);
    setProblem(null);
    keepUnsent(draftKey, next);
    notice.typed(next);
  }

  function cancelReply() {
    answering.set(null);
    textarea.current?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    // The box is free at once, and what is sent from it meanwhile waits its turn.
    change("");
    answering.set(null);
    waiting.current.push({ body, answered });
    if (waiting.current.length > 1) return;
    setIsSending(true);
    try {
      while (waiting.current[0] !== undefined) {
        const { body, answered } = waiting.current[0];
        await send(body, answered?.id);
        waiting.current.shift();
      }
    } catch (error) {
      const unsent = waiting.current.splice(0);
      change([...unsent.map(({ body }) => body), readUnsent(draftKey)].filter(Boolean).join("\n"));
      const lost = unsent.find(({ answered }) => answered)?.answered;
      if (lost) answering.set(lost);
      setProblem(explain(error, unsent[0]!.answered !== null));
    }
    setIsSending(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (picker.takeKey(event)) return;
    if (event.key === "ArrowUp" && !text && !event.nativeEvent.isComposing) {
      event.preventDefault();
      editLast();
    } else if (event.key === "Escape" && answered) {
      // In a thread, Escape would close it.
      event.stopPropagation();
      cancelReply();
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
      {answered && <ReplyingTo answered={answered} cancel={cancelReply} />}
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

export function draftKeyOf(channel: string, thread?: number): string {
  return thread === undefined ? channel : `${channel}/${thread}`;
}

function ReplyingTo({ answered, cancel }: { answered: Answered; cancel: () => void }) {
  return (
    <div className="replying">
      <p>
        Replying to <strong><Writer of={answered} /></strong>
      </p>
      <p className="quiet">{answered.start ? plainText(answered.start) : "Message deleted"}</p>
      <button type="button" className="icon-button" aria-label="Cancel the reply" onClick={cancel}>
        <Icon name="close" />
      </button>
    </div>
  );
}

function explain(error: unknown, isAnswer: boolean): string {
  if (!(error instanceof ApiError)) return "The connection was lost. Check whether it was sent before you try again.";
  if (error.problems.length > 0) return `Not sent: ${error.problems.join("; ").replace(/^body/, "it")}.`;
  if (error.status === 404 && isAnswer) {
    return "Not sent: the message you’re replying to is gone. Cancel the reply to send this on its own.";
  }
  if (error.status === 401) return "Not sent: you’re signed out. Reload to sign in again; your message will still be here.";
  return "Not sent. Try again.";
}
