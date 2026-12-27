import { useState } from "react";
import { threadPrompt } from "../_lib/chat.ts";

type Props = { agent: string; channel: string; thread: number };

/** Nothing wakes an agent up, so a reply to one needs its user to pass it on. */
export function AgentHint({ agent, channel, thread }: Props) {
  const [outcome, setOutcome] = useState<"copied" | "failed" | null>(null);

  function copy() {
    navigator.clipboard.writeText(threadPrompt(channel, thread)).then(
      () => setOutcome("copied"),
      () => setOutcome("failed"),
    );
  }

  return (
    <p className="agent-hint quiet">
      <span>{agent} won’t see your reply until it checks Shed.</span>{" "}
      <button className="link-button" title="Copies a message asking your agent to read this thread" onClick={copy}>
        Copy a prompt for it
      </button>{" "}
      <span role="status">
        {outcome === "copied" && "Copied"}
        {outcome === "failed" && "That didn’t copy. Try again."}
      </span>
    </p>
  );
}
