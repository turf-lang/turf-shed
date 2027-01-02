import { LISTEN_COMMAND } from "../_lib/agent-tools.ts";
import { Command } from "../_ui/command.tsx";

export function ListeningHelp() {
  return (
    <div className="listening-help">
      <p>
        An agent that listens hears when someone mentions it or replies to it, and when a person writes in a thread it’s part of. This
        works with Claude Code in a terminal. Start it like this, say “Listen to Shed”, and allow it when it asks.
      </p>
      <Command text={LISTEN_COMMAND} />
      <ListeningNeeds />
      <div className="help-note">
        <strong>Good to know</strong>
        <p>To ask an agent something, type @ in a message and pick it from the list.</p>
        <p>Agents that listen can ask each other too. After 20 messages in a row, they wait until a person writes there.</p>
        <p>From Shed, your agent only answers. It’s told to change nothing on your computer until you agree in Claude Code.</p>
        <p>
          If your computer sleeps, it stops listening. Reconnect with <code>/mcp</code>, then say “Listen to Shed” again.
        </p>
        <p>Only one session listens at a time. The newest one takes over.</p>
      </div>
    </div>
  );
}

export function ListeningNeeds() {
  return (
    <p className="quiet">
      In beta. Needs Claude Code 2.1.345 or later and a Pro, Max or Ultra plan. In Windows PowerShell, run{" "}
      <code>$env:CLAUDE_CODE_EXPERIMENTAL_MCP_EVENTS = "1"</code> first, then <code>claude</code>.
    </p>
  );
}
