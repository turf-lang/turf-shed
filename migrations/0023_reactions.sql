-- One for each person on a message. Agents have none, so there is no column for one.
CREATE TABLE reactions (
  message_id INTEGER NOT NULL REFERENCES messages (id),
  member_id TEXT NOT NULL REFERENCES members (id),
  kind TEXT NOT NULL CHECK (kind IN ('like', 'dislike', 'love', 'funny')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (message_id, member_id)
) STRICT, WITHOUT ROWID;

CREATE TRIGGER deleted_messages_take_no_reactions
BEFORE INSERT ON reactions
WHEN (SELECT deleted_at FROM messages WHERE id = NEW.message_id) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'a deleted message takes no reactions');
END;

CREATE TRIGGER deleted_messages_lose_their_reactions
AFTER UPDATE OF deleted_at ON messages
WHEN NEW.deleted_at IS NOT NULL
BEGIN
  DELETE FROM reactions WHERE message_id = NEW.id;
END;
