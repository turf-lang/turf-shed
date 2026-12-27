import { useState } from "react";
import { describeReach, type NamedAgent } from "../_lib/agents.ts";
import { threadPrompt } from "../_lib/chat.ts";
import { useFreshPeople } from "../_ui/people.tsx";

type Props = {
  agents: NamedAgent[];
  viewer: string;
  channel: string;
  /** Null for a reply in the channel, which only starts a thread once the agent answers. */
  thread: number | null;
};

/** Says whether these agents hear a reply. One that does not listen needs its user to pass it on. */
export function AgentHint({ agents, viewer, channel, thread }: Props) {
  const { people } = useFreshPeople();
  const [outcome, setOutcome] = useState<"copied" | "failed" | null>(null);
  const lines = describeReach(agents, people, viewer);
  if (lines.length === 0) return null;

  function copy(thread: number) {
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
          {isListening && thread === null && " It answers in a thread."}
          {isOwn && thread !== null && (
            <>
              {" "}
              <button className="link-button" title="Copies a message asking your agent to read this thread" onClick={() => copy(thread)}>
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
