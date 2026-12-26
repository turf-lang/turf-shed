CREATE TABLE channels (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (name <> '' AND name NOT GLOB '*[^a-z0-9-]*'),
  created_at TEXT NOT NULL
) STRICT;

INSERT INTO channels (name, created_at)
SELECT value, strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM json_each('["general", "decisions", "known-issues"]');

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id INTEGER NOT NULL REFERENCES channels (id),
  thread_id INTEGER REFERENCES messages (id),
  author_id TEXT NOT NULL REFERENCES members (id),
  agent TEXT,
  token_id TEXT REFERENCES tokens (id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  -- Posting and deleting both take the next number, so a reader can ask for everything after the last one it saw.
  change_order INTEGER NOT NULL UNIQUE,
  CHECK ((agent IS NULL) = (token_id IS NULL)),
  CHECK ((deleted_at IS NULL) = (trim(body) <> ''))
) STRICT;

CREATE INDEX messages_by_channel ON messages (channel_id, id);
CREATE INDEX messages_by_change ON messages (channel_id, change_order);
CREATE INDEX messages_by_thread ON messages (thread_id, id) WHERE thread_id IS NOT NULL;
CREATE INDEX messages_by_token ON messages (token_id, created_at) WHERE token_id IS NOT NULL;

CREATE TRIGGER replies_belong_to_a_message_in_the_same_channel
BEFORE INSERT ON messages
WHEN NEW.thread_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM messages WHERE id = NEW.thread_id AND channel_id = NEW.channel_id AND thread_id IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'replies must belong to a message in the same channel');
END;

CREATE TRIGGER messages_cannot_be_edited
BEFORE UPDATE ON messages
WHEN OLD.deleted_at IS NOT NULL OR NEW.deleted_at IS NULL
BEGIN
  SELECT RAISE(ABORT, 'messages cannot be edited');
END;

CREATE TRIGGER messages_keep_their_origin
BEFORE UPDATE OF id, channel_id, thread_id, author_id, agent, token_id, created_at ON messages
BEGIN
  SELECT RAISE(ABORT, 'messages keep their origin');
END;

CREATE TRIGGER messages_keep_their_place
BEFORE DELETE ON messages
BEGIN
  SELECT RAISE(ABORT, 'messages keep their place');
END;

CREATE TABLE channel_reads (
  member_id TEXT NOT NULL REFERENCES members (id),
  channel_id INTEGER NOT NULL REFERENCES channels (id),
  last_read_id INTEGER NOT NULL REFERENCES messages (id),
  PRIMARY KEY (member_id, channel_id)
) STRICT, WITHOUT ROWID;
