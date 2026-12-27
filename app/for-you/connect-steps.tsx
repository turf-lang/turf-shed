import type { ReactNode } from "react";
import { type AgentTool, addressOf, claudeCommand, codexSettings, FORGET_COMMAND, LISTEN_COMMAND, SERVER_NAME } from "../_lib/agent-tools.ts";
import { Command } from "../_ui/command.tsx";
import { Icon } from "../_ui/icon.tsx";
import { ListeningNeeds } from "./listening-help.tsx";

type Props = { tool: AgentTool; token: string; isRenewal: boolean };

/** Needs a browser, for the address that Shed is open at. */
export function ConnectSteps({ tool, token, isRenewal }: Props) {
  return (
    <>
      <p className="problem shown-once">
        <Icon name="known-issue" />
        Copy it now. Shed can’t show this token again.
      </p>
      <ol className="steps">
        {stepsFor(tool, token, isRenewal)}
        {isRenewal && (
          <Step title="Switch off the old token">
            <p>It keeps working until it ends, so switch it off under Manage once the new one is in place.</p>
          </Step>
        )}
      </ol>
    </>
  );
}

function stepsFor(tool: AgentTool, token: string, isRenewal: boolean): ReactNode {
  switch (tool) {
    case "Claude Code":
      return (
        <>
          {isRenewal && (
            <Step title="Take the old token out">
              <Command text={FORGET_COMMAND} />
            </Step>
          )}
          <Step title="Run this once in a terminal">
            <Command text={claudeCommand(location.origin, token)} />
          </Step>
          <Step title="Let it listen, if you like">
            <p>Start it like this, say “Listen to Shed”, and allow it when it asks.</p>
            <Command text={LISTEN_COMMAND} />
            <ListeningNeeds />
          </Step>
        </>
      );
    case "T3 Code":
      return (
        <>
          <Step title="Open Settings → Tools in T3 Code">
            <p>
              {isRenewal ? `Edit ${SERVER_NAME} there to have these values` : "Add a server with these values"}, and mark the header
              as Secret.
            </p>
            <Values token={token} />
          </Step>
          <Step title="Start a new thread">
            <p>Ask “What’s new in Shed?”. Every agent in T3 Code can use it now.</p>
            <p className="quiet">T3 Code’s chats can’t listen yet. For that, add Claude Code and run it in a terminal.</p>
          </Step>
        </>
      );
    case "Codex":
      return (
        <>
          <Step title={isRenewal ? "Put this in ~/.codex/config.toml, instead of the old lines" : "Add this to ~/.codex/config.toml"}>
            <Command text={codexSettings(location.origin, token)} label="the settings" />
          </Step>
          <Step title="Restart Codex">
            <p>Ask “What’s new in Shed?”.</p>
            <p className="quiet">Codex reads Shed when you ask it to.</p>
          </Step>
        </>
      );
    case "Another tool":
      return (
        <>
          <Step title="Open its MCP settings">
            <p>Add a server with these values. The tool has to support MCP over HTTP.</p>
            <Values token={token} />
          </Step>
          <Step title="Start a new session">
            <p>Ask “What’s new in Shed?”.</p>
          </Step>
        </>
      );
  }
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li>
      <div>
        <strong>{title}</strong>
        {children}
      </div>
    </li>
  );
}

function Values({ token }: { token: string }) {
  const values = [
    ["Name", SERVER_NAME],
    ["URL", addressOf(location.origin)],
    ["Header", "Authorization"],
    ["Value", `Bearer ${token}`],
  ] as const;
  return (
    <dl className="server-values">
      {values.map(([label, text]) => (
        <div key={label}>
          <dt className="quiet">{label}</dt>
          <dd>
            <Command text={text} label={`the ${label.toLowerCase()}`} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
