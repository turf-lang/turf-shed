export const AGENT_TOOLS = ["Claude Code", "T3 Code", "Codex", "Another tool"] as const;
export type AgentTool = (typeof AGENT_TOOLS)[number];

/** The name that Shed has in the tool's own settings. */
export const SERVER_NAME = "turf-shed";
export const LISTEN_COMMAND = "CLAUDE_CODE_EXPERIMENTAL_MCP_EVENTS=1 claude";
/** Claude Code refuses to add a server that it already has. */
export const FORGET_COMMAND = `claude mcp remove --scope user ${SERVER_NAME}`;

/** A guess from the agent's name, since Shed does not keep which tool it runs in. */
export function toolOf(agent: string): AgentTool {
  const name = agent.toLowerCase();
  if (name.startsWith("claude")) return "Claude Code";
  return AGENT_TOOLS.find((tool) => name.startsWith(tool.toLowerCase())) ?? "Another tool";
}

export const nameFor = (tool: AgentTool) => (tool === "Another tool" ? "" : tool);

export const addressOf = (origin: string) => `${origin}/mcp`;

export const claudeCommand = (origin: string, token: string) =>
  `claude mcp add --scope user --transport http ${SERVER_NAME} ${addressOf(origin)} --header "Authorization: Bearer ${token}"`;

export const codexSettings = (origin: string, token: string) =>
  `[mcp_servers.${SERVER_NAME}]\nurl = "${addressOf(origin)}"\nhttp_headers = { Authorization = "Bearer ${token}" }`;
