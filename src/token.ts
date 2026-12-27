export const AGENT_NAME_LIMIT = 40;
export const TOKEN_DAYS = 90;
export const TOKEN_LIMIT = 10;

/** What its owner sees of a token that works. */
export type AgentToken = { id: string; agent: string; createdAt: string; expiresAt: string };

/** Only the answer to creating one holds the token itself, because Shed keeps just its hash. */
export type NewToken = AgentToken & { token: string };
