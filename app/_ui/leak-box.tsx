import {
  createContext,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { KEY_MIN_LENGTH, LEAK_TOPICS, type LeakPlace, REMOVED, type Redaction } from "../../src/leak.ts";
import { ApiError, findLeaks, removeLeaks } from "../_lib/api.ts";
import { countPlaces, leakRows } from "../_lib/leaks.ts";
import { live } from "../_lib/live.ts";
import { formatAge, formatMoment } from "../_lib/time.ts";
import { failureReason } from "../_lib/use-api.ts";
import { Icon } from "./icon.tsx";
import { Name, usePeople } from "./people.tsx";

/** How much of the key is shown again, to tell a wrong paste from the right one. */
const SHOWN_START = 4;

const LeakBoxContext = createContext<() => void>(() => {});

/** Returns a function that opens the box. */
export const useLeakBox = () => useContext(LeakBoxContext);

export function LeakBoxProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [open] = useState(() => () => setIsOpen(true));
  return (
    <LeakBoxContext value={open}>
      {children}
      {isOpen && <LeakBox close={() => setIsOpen(false)} />}
    </LeakBoxContext>
  );
}

export function RemoveKeyButton() {
  return (
    <button className="button small remove-key" onClick={useLeakBox()}>
      Remove a leaked key
    </button>
  );
}

/** Says who last took a key out of an entry, if anyone did. */
export function KeyRemoved({ from: { redactedAt, redactedBy } }: { from: Redaction }) {
  if (redactedAt === null) return null;
  return (
    <p className="key-removed" title={formatMoment(redactedAt)}>
      <Name of={redactedBy!} /> removed a leaked key from this, {formatAge(redactedAt)}
    </p>
  );
}

/** For someone whose own text can still hold the key that was taken out. */
export function KeyRemovedWhileWriting({ by }: { by: string | null }) {
  return (
    <>
      <strong><Name of={by!} /> removed a leaked key while you were writing</strong>
      <p>Your text is still here, and may hold that key. Take it out before you save. This is how it stands now:</p>
    </>
  );
}

type Step = { kind: "paste"; isMissing: boolean } | { kind: "found"; places: LeakPlace[] } | { kind: "done"; count: number };

function LeakBox({ close }: { close: () => void }) {
  const { people } = usePeople();
  const [key, setKey] = useState("");
  const [step, setStep] = useState<Step>({ kind: "paste", isMissing: false });
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const end = () => dialog.current?.close();

  useLayoutEffect(() => dialog.current!.showModal(), []);

  // The button that led here is gone, and took the focus with it.
  useEffect(() => {
    if (step.kind !== "paste") body.current!.focus();
  }, [step]);

  async function attempt(run: () => Promise<Step>) {
    if (isBusy) return;
    setIsBusy(true);
    setProblem(null);
    try {
      setStep(await run());
    } catch (error) {
      setProblem(explain(error));
    }
    setIsBusy(false);
  }

  const find = () =>
    attempt(async () => {
      const places = await findLeaks(key);
      return places.length > 0 ? { kind: "found", places } : { kind: "paste", isMissing: true };
    });

  const remove = () =>
    attempt(async () => {
      const places = await removeLeaks(key);
      setKey("");
      for (const topic of new Set(places.map(({ kind }) => LEAK_TOPICS[kind]))) live.tell(topic);
      return { kind: "done", count: places.length };
    });

  return (
    <dialog
      ref={dialog}
      className="settings agent-box"
      aria-labelledby={titleId}
      onClose={close}
      onClick={(event) => event.target === event.currentTarget && end()}
    >
      <header className="pane-header">
        <h2 id={titleId}>Remove a leaked key</h2>
        <button className="icon-button pane-end" aria-label="Close" onClick={end}>
          <Icon name="close" />
        </button>
      </header>
      <div className="agent-box-body">
        {step.kind === "paste" && (
          <PasteKey value={key} change={setKey} isMissing={step.isMissing} isBusy={isBusy} problem={problem} find={find} cancel={end} />
        )}
        {step.kind === "found" && (
          <div className="agent-box-step" ref={body} tabIndex={-1}>
            <div>
              <p className="leak-count">Found in {countPlaces(step.places.length)}</p>
              <p className="quiet">The key that starts with “{key.trim().slice(0, SHOWN_START)}”</p>
            </div>
            <ul className="leak-places">
              {leakRows(step.places, people).map(({ key, kind, name, about, where }) => (
                <li key={key}>
                  <Icon name={kind === "message" ? "thread" : kind} />
                  <div>
                    <strong>{name}</strong> <span className="quiet">{about}</span>
                    <p className="quiet">{where}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p>“{REMOVED}” takes its place, and each one shows your name and today’s date. This can’t be undone.</p>
            <Problem text={problem} />
            <div className="agent-box-actions">
              <button
                className="button"
                disabled={isBusy}
                onClick={() => {
                  setProblem(null);
                  setStep({ kind: "paste", isMissing: false });
                }}
              >
                Back
              </button>
              <button className="button danger" disabled={isBusy} onClick={() => void remove()}>
                {isBusy ? "Removing…" : `Remove from ${countPlaces(step.places.length)}`}
              </button>
            </div>
          </div>
        )}
        {step.kind === "done" && (
          <div className="agent-box-step" ref={body} tabIndex={-1}>
            <div role="status">
              <p className="leak-count">{step.count === 0 ? "It’s gone already" : `Removed from ${countPlaces(step.count)}`}</p>
              <p>{step.count === 0 ? "Nothing you can see holds this key any more." : "Open pages update by themselves."}</p>
            </div>
            <div className="leak-first">
              <strong>Have you replaced the key?</strong>
              <p>If not, do it now. Backups and anyone who read it still have the old one.</p>
            </div>
            <div className="agent-box-actions">
              <button className="button primary" onClick={end}>
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}

type PasteProps = {
  value: string;
  change: (value: string) => void;
  /** The last search found nothing. */
  isMissing: boolean;
  isBusy: boolean;
  problem: string | null;
  find: () => void;
  cancel: () => void;
};

function PasteKey({ value, change, isMissing, isBusy, problem, find, cancel }: PasteProps) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  // Opening the dialog moves the focus to its first button, after `autoFocus` has run.
  useEffect(() => field.current!.focus(), []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (value.trim().length >= KEY_MIN_LENGTH) find();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    form.current!.requestSubmit();
  }

  return (
    <form className="agent-box-step" ref={form} onSubmit={submit}>
      {isMissing ? (
        <div className="leak-first" role="alert">
          <strong>Not found</strong>
          <p>
            No handoff, decision, known issue, update or message holds exactly this text. Copy it again from where you saw it,
            all of it and nothing else.
          </p>
        </div>
      ) : (
        <div className="leak-first">
          <strong>Replace the key first</strong>
          <p>
            Make a new one and switch this one off where it came from. Removing it here doesn’t make it safe: people and agents
            may have read it, and backups still hold it.
          </p>
        </div>
      )}
      <div className="field leak-key">
        <label htmlFor={id}>The leaked key</label>
        {/* A one-line field would drop the line breaks of a key that has them. */}
        <textarea
          ref={field}
          id={id}
          className="one-line"
          rows={1}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={value}
          readOnly={isBusy}
          aria-describedby={`${id}-hint`}
          onChange={(event) => change(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <p id={`${id}-hint`} className="quiet">
          Paste all of it, at least {KEY_MIN_LENGTH} characters. Shed doesn’t keep it.
        </p>
      </div>
      <p className="quiet">Shed looks in every handoff, decision, known issue and message.</p>
      <Problem text={problem} />
      <div className="agent-box-actions">
        <button type="button" className="button" onClick={cancel}>
          Cancel
        </button>
        <button className="button primary" disabled={isBusy || value.trim().length < KEY_MIN_LENGTH}>
          {isBusy ? "Looking…" : "Find it"}
        </button>
      </div>
    </form>
  );
}

function Problem({ text }: { text: string | null }) {
  return (
    text && (
      <p className="problem" role="alert">
        {text}
      </p>
    )
  );
}

function explain(error: unknown): string {
  if (error instanceof ApiError && error.problems.length > 0) return `The ${error.problems.join("; ")}.`;
  if (failureReason(error) === "signed-out") return "You’re signed out. Reload the page to sign in again.";
  return "That didn’t work. It’s safe to try again.";
}
