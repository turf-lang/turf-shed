import { type FormEvent, type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AGENT_NAME_LIMIT, type AgentToken, type NewToken, TOKEN_DAYS } from "../../src/token.ts";
import { AGENT_TOOLS, type AgentTool, nameFor, toolOf } from "../_lib/agent-tools.ts";
import type { TeamAgent } from "../_lib/agents.ts";
import { ApiError, createToken, getJson, revokeToken } from "../_lib/api.ts";
import { writerOf } from "../_lib/people.ts";
import { formatAge, formatDate, formatDaysUntil } from "../_lib/time.ts";
import { failureReason, useApi } from "../_lib/use-api.ts";
import { Avatar } from "../_ui/avatar.tsx";
import { Icon } from "../_ui/icon.tsx";
import { usePeople, Writer } from "../_ui/people.tsx";
import { ConnectSteps } from "./connect-steps.tsx";

const SOON_MS = 14 * 24 * 60 * 60 * 1000;

export type AgentTask = { kind: "add" } | { kind: "manage"; agent: TeamAgent };

type Step = AgentTask | { kind: "renew"; name: string } | { kind: "connect"; tool: AgentTool; made: NewToken; isRenewal: boolean };

type Props = { task: AgentTask; viewer: string; close: () => void };

/** Adds an agent of the viewer's, or manages the tokens of one. */
export function AgentBox({ task, viewer, close }: Props) {
  const [step, setStep] = useState<Step>(task);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => dialog.current!.showModal(), []);
  const end = () => dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      className="settings agent-box"
      aria-labelledby={titleId}
      onClose={close}
      // A click beside the box must not lose a token that is shown only once.
      onClick={(event) => event.target === event.currentTarget && step.kind !== "connect" && end()}
    >
      <header className="pane-header">
        <h2 id={titleId}>{titleOf(step)}</h2>
        <button className="icon-button pane-end" aria-label="Close" onClick={end}>
          <Icon name="close" />
        </button>
      </header>
      <div className="agent-box-body">
        {step.kind === "manage" && (
          <Manage agent={step.agent} renew={() => setStep({ kind: "renew", name: step.agent.name })} end={end} />
        )}
        {(step.kind === "add" || step.kind === "renew") && (
          <Create
            viewer={viewer}
            existing={step.kind === "renew" ? step.name : null}
            cancel={end}
            done={(tool, made) => setStep({ kind: "connect", tool, made, isRenewal: step.kind === "renew" })}
          />
        )}
        {step.kind === "connect" && (
          <Focused>
            <ConnectSteps tool={step.tool} token={step.made.token} isRenewal={step.isRenewal} />
            <div className="agent-box-actions">
              <button className="button primary" onClick={end}>
                Done
              </button>
            </div>
          </Focused>
        )}
      </div>
    </dialog>
  );
}

function titleOf(step: Step): string {
  switch (step.kind) {
    case "add":
      return "Add an agent";
    case "manage":
      return step.agent.name;
    case "renew":
      return `New token for ${step.name}`;
    case "connect":
      return `Connect ${step.made.agent}`;
  }
}

/** Takes the focus from the button that led here, which is gone. */
function Focused({ children }: { children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => body.current?.focus(), []);
  return (
    <div className="agent-box-step" tabIndex={-1} ref={body}>
      {children}
    </div>
  );
}

type CreateProps = {
  viewer: string;
  /** The agent that gets another token, or null for a new one. */
  existing: string | null;
  cancel: () => void;
  done: (tool: AgentTool, made: NewToken) => void;
};

function Create({ viewer, existing, cancel, done }: CreateProps) {
  const { people } = usePeople();
  const id = useId();
  const [tool, setTool] = useState<AgentTool>(existing === null ? "Claude Code" : toolOf(existing));
  const [typed, setTyped] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const name = existing ?? typed ?? nameFor(tool);

  async function create(event: FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    setProblem(null);
    try {
      done(tool, await createToken(name));
    } catch (error) {
      setProblem(explain(error));
      setIsSaving(false);
    }
  }

  return (
    <form className="agent-box-step" onSubmit={create}>
      <fieldset className="agent-tools">
        <legend>Where does it run?</legend>
        {AGENT_TOOLS.map((option) => (
          <label key={option} className="agent-tool">
            <input
              type="radio"
              name="tool"
              className="visually-hidden"
              checked={tool === option}
              onChange={() => setTool(option)}
            />
            <Avatar name={viewer} agent={option} />
            {option}
          </label>
        ))}
      </fieldset>
      {existing === null && (
        <div className="field">
          <label htmlFor={id}>Name</label>
          <input
            id={id}
            value={name}
            maxLength={AGENT_NAME_LIMIT}
            readOnly={isSaving}
            aria-describedby={`${id}-hint`}
            onChange={(event) => setTyped(event.target.value)}
          />
          <p id={`${id}-hint`} className="quiet">
            {name.trim() ? `Your team sees “${writerOf(people, { author: viewer, agent: name.trim() })}”.` : "Your team sees this name on its messages."}
          </p>
        </div>
      )}
      <div className="agent-rights">
        <p>It can read all of Shed, post, and draft handoffs, decisions and known issues.</p>
        <p>
          It can’t publish or decide for you, or add other agents. Its token works for {TOKEN_DAYS} days, and you can switch it
          off at any time.
        </p>
      </div>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="agent-box-actions">
        <button type="button" className="button" onClick={cancel}>
          Cancel
        </button>
        <button className="button primary" disabled={isSaving || !name.trim()}>
          Create token
        </button>
      </div>
    </form>
  );
}

function explain(error: unknown): string {
  if (error instanceof ApiError && error.problems.length > 0) return `The ${error.problems.join("; ")}.`;
  if (error instanceof ApiError && error.status === 409) return "You have too many tokens that work. Switch one off first.";
  if (failureReason(error) === "signed-out") return "You’re signed out. Reload the page to sign in again.";
  return "That didn’t work. Try again.";
}

type ManageProps = { agent: TeamAgent; renew: () => void; end: () => void };

function Manage({ agent, renew, end }: ManageProps) {
  const load = useCallback((signal: AbortSignal) => getJson<{ tokens: AgentToken[] }>("/me/tokens", signal), []);
  const found = useApi(load);
  const [ended, setEnded] = useState<string[]>([]);
  const tokens =
    found.status === "ready" ? found.data.tokens.filter((token) => token.agent === agent.name && !ended.includes(token.id)) : null;
  return (
    <Focused>
      <p className="quiet">
        Your team sees “<Writer of={{ author: agent.owner, agent: agent.name }} />”. {agent.lastPostAt ? `Last posted ${formatAge(agent.lastPostAt)}.` : "It hasn’t posted yet."}
      </p>
      <section className="agent-tokens">
        <h3>Tokens</h3>
        {found.status === "loading" && (
          <p className="quiet" role="status">
            Loading…
          </p>
        )}
        {found.status === "failed" && <p className="problem">Your tokens didn’t load. Close this and try again.</p>}
        {tokens?.length === 0 && (
          <p className="quiet" role="status">
            No token of this agent works now. Create a new one to use it again.
          </p>
        )}
        {tokens && tokens.length > 0 && (
          <ul>
            {tokens.map((token) => (
              <TokenRow key={token.id} token={token} end={() => setEnded((ids) => [...ids, token.id])} />
            ))}
          </ul>
        )}
      </section>
      <div className="agent-box-actions">
        <button className="button" onClick={renew}>
          New token
        </button>
        <button className="button primary" onClick={end}>
          Done
        </button>
      </div>
    </Focused>
  );
}

function TokenRow({ token: { id, createdAt, expiresAt }, end }: { token: AgentToken; end: () => void }) {
  const [phase, setPhase] = useState<"idle" | "asking" | "ending" | "failed">("idle");
  const isSoon = Date.parse(expiresAt) - Date.now() < SOON_MS;

  async function switchOff() {
    setPhase("ending");
    try {
      await revokeToken(id);
      end();
    } catch (error) {
      // It was switched off somewhere else.
      if (failureReason(error) === "not-found") end();
      else setPhase("failed");
    }
  }

  if (phase === "idle") {
    return (
      <li>
        <div>
          <p>Created {formatDate(createdAt)}</p>
          <p className={isSoon ? "problem" : "quiet"}>
            {isSoon ? `Stops working ${formatDaysUntil(expiresAt)}` : `Works until ${formatDate(expiresAt)}`}
          </p>
        </div>
        <button className="button small" onClick={() => setPhase("asking")}>
          Switch off
        </button>
      </li>
    );
  }
  return (
    <li className="asking">
      <div role="alert">
        <p>Switch off the token from {formatDate(createdAt)}?</p>
        <p className={phase === "failed" ? "problem" : "quiet"}>
          {phase === "failed" ? "That didn’t work. Try again." : "Whatever uses it loses Shed at once. This can’t be undone."}
        </p>
      </div>
      <div className="agent-box-actions">
        <button className="button small" autoFocus disabled={phase === "ending"} onClick={() => setPhase("idle")}>
          Keep
        </button>
        <button className="button small danger" disabled={phase === "ending"} onClick={() => void switchOff()}>
          Switch off
        </button>
      </div>
    </li>
  );
}
