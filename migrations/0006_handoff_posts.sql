CREATE TABLE handoff_channel (
  only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
  channel_id INTEGER NOT NULL REFERENCES channels (id)
) STRICT;

ALTER TABLE messages ADD COLUMN handoff_id TEXT REFERENCES handoffs (id);

CREATE UNIQUE INDEX messages_by_handoff ON messages (handoff_id) WHERE handoff_id IS NOT NULL;

DROP TRIGGER messages_keep_their_origin;

CREATE TRIGGER messages_keep_their_origin
BEFORE UPDATE OF id, channel_id, thread_id, author_id, agent, token_id, created_at, handoff_id ON messages
BEGIN
  SELECT RAISE(ABORT, 'messages keep their origin');
END;
