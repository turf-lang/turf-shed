-- One row for each person who had written in a thread, for each later reply by someone else. An open page counts these every
-- time it asks for changes, so the triggers list them once instead.
CREATE TABLE thread_news (
  member_id TEXT NOT NULL REFERENCES members (id),
  channel_id INTEGER NOT NULL REFERENCES channels (id),
  message_id INTEGER NOT NULL REFERENCES messages (id),
  thread_id INTEGER NOT NULL REFERENCES messages (id),
  PRIMARY KEY (member_id, channel_id, message_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX thread_news_by_message ON thread_news (member_id, message_id);
CREATE INDEX message_mentions_by_message ON message_mentions (member_id, message_id);

INSERT INTO thread_news (member_id, channel_id, message_id, thread_id)
SELECT DISTINCT earlier.author_id, m.channel_id, m.id, m.thread_id
FROM messages m
JOIN messages earlier ON earlier.id = m.thread_id OR earlier.thread_id = m.thread_id
WHERE m.thread_id IS NOT NULL AND m.deleted_at IS NULL AND earlier.id < m.id AND earlier.agent IS NULL
  AND NOT (earlier.author_id = m.author_id AND m.agent IS NULL);

CREATE TRIGGER replies_are_news_to_the_thread
AFTER INSERT ON messages
WHEN NEW.thread_id IS NOT NULL
BEGIN
  INSERT INTO thread_news (member_id, channel_id, message_id, thread_id)
  SELECT DISTINCT author_id, NEW.channel_id, NEW.id, NEW.thread_id FROM messages
  WHERE (id = NEW.thread_id OR thread_id = NEW.thread_id) AND id < NEW.id AND agent IS NULL
    AND NOT (author_id = NEW.author_id AND NEW.agent IS NULL);
END;

CREATE TRIGGER deleted_replies_are_not_news
AFTER UPDATE OF deleted_at ON messages
WHEN NEW.deleted_at IS NOT NULL AND NEW.thread_id IS NOT NULL
BEGIN
  DELETE FROM thread_news
  WHERE member_id IN (SELECT id FROM members) AND channel_id = OLD.channel_id AND message_id = OLD.id;
END;
