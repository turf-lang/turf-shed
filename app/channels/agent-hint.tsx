import { useState } from "react";
import type { Message } from "../../src/message.ts";
import { agentsIn, describeReach } from "../_lib/agents.ts";
import { threadPrompt } from "../_lib/chat.ts";
import { useFreshPeople } from "../_ui/people.tsx";

type Props = { messages: Message[]; viewer: string; channel: string; thread: number };

/** Says whether the agents in a thread hear a reply. One that does not listen needs its user to pass it on. */
export function AgentHint({ messages, viewer, channel, thread }: Props) {
  const { people } = useFreshPeople();
  const [outcome, setOutcome] = useState<"copied" | "failed" | null>(null);
  const lines = describeReach(agentsIn(messages), people, viewer);
  if (lines.length === 0) return null;

  function copy() {
    navigator.clipboard.writeText(threadPrompt(channel, thread)).then(
      () => setOutcome("copied"),
      () => setOutcome("failed"),
    );
  }

  return (
    <div className="agent-hint quiet">
      {lines.map(({ text, isListening, isOwn }) => (
        <p key={text} data-on={isListening || undefined}>
          {text}
          {isOwn && (
            <>
              {" "}
              <button className="link-button" title="Copies a message asking your agent to read this thread" onClick={copy}>
                Copy a prompt for it
              </button>{" "}
              <span role="status">
                {outcome === "copied" && "Copied"}
                {outcome === "failed" && "That didn’t copy. Try again."}
              </span>
            </>
          )}
        </p>
      ))}
    </div>
  );
}
