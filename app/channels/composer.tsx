import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IMAGE_LIMIT } from "../../src/image.ts";
import type { Answered } from "../../src/message.ts";
import { ApiError, type Place } from "../_lib/api.ts";
import type { SmallImage, WaitingImage } from "../_lib/images.ts";
import { plainText } from "../_lib/notes.ts";
import { keepUnsent, readUnsent } from "../_lib/unsent.ts";
import { waitingImages } from "../_lib/waiting-images.ts";
import { ImageButton } from "./image-button.tsx";
import { useMentionPicker } from "./mention-picker.tsx";
import { isSendKey } from "./send-key.ts";
import { TypingLine, useTypingNotice } from "./typing-line.tsx";
import type { Answering } from "./use-answering.ts";
import { useDrop, useImages } from "./use-images.ts";
import { WaitingImages } from "./waiting-images.tsx";
import { Icon } from "../_ui/icon.tsx";
import { Writer } from "../_ui/people.tsx";

type Props = {
  channel: string;
  thread?: number;
  label: string;
  answering: Answering;
  send: (body: string, answers: Pick<Place, "replyTo" | "quote">, images: SmallImage[]) => Promise<void>;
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
  const waiting = useRef<{ body: string; answered: Answered | null; images: WaitingImage[] }[]>([]);
  const problemId = useId();
  const notice = useTypingNotice(place);
  const picker = useMentionPicker(textarea, text, change);
  const refuse = useCallback((why: string) => setProblem(`Not added: ${why}`), []);
  const { images, add, remove, onPaste } = useImages(draftKey, refuse);
  const addAndWrite = useCallback(
    (files: File[]) => {
      setProblem(null);
      add(files);
      textarea.current?.focus();
    },
    [add, textarea],
  );
  const dropTarget = useDrop(form, addAndWrite);

  // The box is empty by then, so nothing else would show that leaving the page loses the message.
  useEffect(() => {
    if (!isSending) return;
    const warn = (event: BeforeUnloadEvent) => waiting.current.some(({ images }) => images.length > 0) && event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [isSending]);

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
    if (!body && images.length === 0) return;
    // The box is free at once, and what is sent from it meanwhile waits its turn.
    change("");
    answering.set(null);
    waiting.current.push({ body, answered, images: waitingImages.take(draftKey) });
    if (waiting.current.length > 1) return;
    setIsSending(true);
    try {
      while (waiting.current[0] !== undefined) {
        const { body, answered, images } = waiting.current[0];
        const answers = { replyTo: answered?.id, quote: answered?.quote ?? undefined };
        await send(body, answers, await Promise.all(images.map(({ small }) => small)));
        waitingImages.forget(images);
        waiting.current.shift();
      }
    } catch (error) {
      const unsent = waiting.current.splice(0);
      change([...unsent.map(({ body }) => body), readUnsent(draftKey)].filter(Boolean).join("\n"));
      waitingImages.giveBack(draftKey, unsent.flatMap(({ images }) => images), refuse);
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
      {dropTarget && createPortal(<DropHint />, dropTarget)}
      {answered && <ReplyingTo answered={answered} cancel={cancelReply} />}
      <div className="composer-box">
        <WaitingImages
          images={images}
          remove={(id) => {
            remove(id);
            setProblem(null);
            textarea.current?.focus();
          }}
        />
        <ImageButton add={addAndWrite} />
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
          onPaste={onPaste}
          placeholder={label}
          aria-label={label}
          aria-describedby={problem ? problemId : undefined}
        />
        <button
          className="icon-button composer-send"
          aria-label="Send"
          disabled={!text.trim() && images.length === 0}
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

function DropHint() {
  return (
    <div className="drop-hint">
      <Icon name="image" />
      <strong>Drop to add to your message</strong>
      <span className="quiet">Up to {IMAGE_LIMIT} images, in the order you drop them</span>
    </div>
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
      {answered.quote ? (
        <p className="quiet quoted">{plainText(answered.quote)}</p>
      ) : (
        <p className="quiet">{answered.start ? plainText(answered.start) : "Message deleted"}</p>
      )}
      <button type="button" className="icon-button" aria-label="Cancel the reply" onClick={cancel}>
        <Icon name="close" />
      </button>
    </div>
  );
}

function explain(error: unknown, isAnswer: boolean): string {
  if (!(error instanceof ApiError)) return "The connection was lost. Check whether it was sent before you try again.";
  if (error.problems.length > 0) return `Not sent: ${error.problems.join("; ").replace(/^body/, "it")}.`;
  if (error.status === 409) return "Not sent: Shed has no room for more images. Deleting messages with images makes some.";
  if (error.status === 404 && isAnswer) {
    return "Not sent: the message you’re replying to is gone. Cancel the reply to send this on its own.";
  }
  if (error.status === 401) return "Not sent: you’re signed out. Reload to sign in again; your message will still be here.";
  return "Not sent. Try again.";
}
