-- The agents a message mentions, as a JSON list of {"memberId", "agent"}. An agent is its member and its name, so that it
-- stays the same one when it gets a new token.
ALTER TABLE messages ADD COLUMN mentioned_agents TEXT
  CHECK (mentioned_agents IS NULL OR (json_valid(mentioned_agents) AND deleted_at IS NULL));

-- The one session that listens for each agent. A row stays when the session ends, so that the next one can catch up.
CREATE TABLE agent_listeners (
  member_id TEXT NOT NULL REFERENCES members (id),
  agent TEXT NOT NULL,
  session TEXT NOT NULL,
  -- When it last asked, give or take a minute.
  heard_at TEXT NOT NULL,
  -- The id of the newest message it has been told about, or that did not call for it.
  heard_through INTEGER NOT NULL,
  PRIMARY KEY (member_id, agent)
) STRICT, WITHOUT ROWID;
