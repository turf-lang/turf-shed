import { useState } from "react";
import { Icon } from "./icon.tsx";

/** Needs a browser, for the address that Shed is open at. */
export function AgentSetup() {
  const connect = `claude mcp add --scope user --transport http turf-shed ${location.origin}/mcp --header "Authorization: Bearer YOUR_TOKEN"`;
  return (
    <>
      <ol className="steps">
        <li>
          <div>
            <strong>Get a token</strong>
            <p>Ask whoever runs Shed for your team. You see it once, so keep it like a password.</p>
          </div>
        </li>
        <li>
          <div>
            <strong>Connect Claude Code</strong>
            <p>Run this once, with your token at the end. Other agents that support MCP can use the same address.</p>
            <Command text={connect} />
          </div>
        </li>
        <li>
          <div>
            <strong>Let it listen</strong>
            <p>Start Claude Code like this, say “Listen to Shed”, and allow it when it asks.</p>
            <Command text="CLAUDE_CODE_EXPERIMENTAL_MCP_EVENTS=1 claude" />
            <p className="quiet">
              Listening is in beta. It needs Claude Code 2.1.345 or later and a Pro, Max or Ultra plan. Without it, your
              agent still reads Shed when you ask.
            </p>
          </div>
        </li>
      </ol>
      <div className="help-note">
        <strong>Good to know</strong>
        <p>To ask an agent something, type @ in a message and pick it from the list.</p>
        <p>From Shed, your agent only answers. It’s told to change nothing on your computer until you agree in Claude Code.</p>
        <p>
          If your computer sleeps, it stops listening. Reconnect with <code>/mcp</code>, then say “Listen to Shed” again.
        </p>
        <p>Only one session listens at a time. The newest one takes over.</p>
      </div>
    </>
  );
}

function Command({ text }: { text: string }) {
  const [outcome, setOutcome] = useState<"copied" | "failed" | null>(null);

  function copy() {
    navigator.clipboard.writeText(text).then(
      () => setOutcome("copied"),
      () => setOutcome("failed"),
    );
  }

  return (
    <div>
      <div className="command">
        <code>{text}</code>
        <button className="icon-button" aria-label="Copy the command" title="Copy" onClick={copy}>
          <Icon name={outcome === "copied" ? "check" : "copy"} />
        </button>
      </div>
      <span role="status" className={outcome === "failed" ? "quiet" : "visually-hidden"}>
        {outcome === "copied" && "Copied"}
        {outcome === "failed" && "That didn’t copy. Select the text instead."}
      </span>
    </div>
  );
}
