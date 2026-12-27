-- One row per member a message mentions, so that finding a member's own mentions never reads anyone else's.
-- The triggers fill it from messages.mentions, which stays the only place the app writes.
CREATE TABLE message_mentions (
  member_id TEXT NOT NULL REFERENCES members (id),
  channel_id INTEGER NOT NULL REFERENCES channels (id),
  message_id INTEGER NOT NULL REFERENCES messages (id),
  PRIMARY KEY (member_id, channel_id, message_id)
) STRICT, WITHOUT ROWID;

-- People are not told about mentions of themselves, but their agents can mention them.
INSERT INTO message_mentions (member_id, channel_id, message_id)
SELECT DISTINCT j.value, m.channel_id, m.id FROM messages m JOIN json_each(m.mentions) j
WHERE m.mentions IS NOT NULL AND NOT (j.value = m.author_id AND m.agent IS NULL);

CREATE TRIGGER new_messages_list_their_mentions
AFTER INSERT ON messages
WHEN NEW.mentions IS NOT NULL
BEGIN
  INSERT INTO message_mentions (member_id, channel_id, message_id)
  SELECT DISTINCT value, NEW.channel_id, NEW.id FROM json_each(NEW.mentions)
  WHERE NOT (value = NEW.author_id AND NEW.agent IS NULL);
END;

CREATE TRIGGER changed_messages_list_their_mentions
AFTER UPDATE OF mentions ON messages
WHEN NEW.mentions IS NOT OLD.mentions
BEGIN
  DELETE FROM message_mentions
  WHERE channel_id = OLD.channel_id AND message_id = OLD.id
    AND member_id IN (SELECT value FROM json_each(OLD.mentions));
  INSERT INTO message_mentions (member_id, channel_id, message_id)
  SELECT DISTINCT value, NEW.channel_id, NEW.id FROM json_each(NEW.mentions)
  WHERE NOT (value = NEW.author_id AND NEW.agent IS NULL);
END;

DROP INDEX messages_by_mention;
