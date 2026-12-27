-- The message that this one answers. Its text is always read from there, so that nothing erased lives on in a reply.
ALTER TABLE messages ADD COLUMN reply_to INTEGER REFERENCES messages (id);

CREATE INDEX messages_by_answered ON messages (reply_to) WHERE reply_to IS NOT NULL;

CREATE TRIGGER replies_answer_a_message_in_the_same_place
BEFORE INSERT ON messages
WHEN NEW.reply_to IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM messages
  WHERE id = NEW.reply_to AND channel_id = NEW.channel_id AND deleted_at IS NULL
    AND (thread_id IS NEW.thread_id OR id = NEW.thread_id)
)
BEGIN
  SELECT RAISE(ABORT, 'replies must answer a message in the same place');
END;

DROP TRIGGER messages_keep_their_origin;

CREATE TRIGGER messages_keep_their_origin
BEFORE UPDATE OF id, channel_id, thread_id, author_id, agent, token_id, created_at, handoff_id, decision_id, known_issue_id, reply_to
  ON messages
BEGIN
  SELECT RAISE(ABORT, 'messages keep their origin');
END;

-- Answering someone speaks to them as a mention does, so message_mentions lists them too. An agent's member is not listed,
-- because the agent hears of it.
DROP TRIGGER new_messages_list_their_mentions;

CREATE TRIGGER new_messages_list_their_mentions
AFTER INSERT ON messages
WHEN NEW.mentions IS NOT NULL OR NEW.reply_to IS NOT NULL
BEGIN
  INSERT INTO message_mentions (member_id, channel_id, message_id)
  SELECT member_id, NEW.channel_id, NEW.id FROM (
    SELECT value AS member_id FROM json_each(NEW.mentions)
    UNION SELECT author_id FROM messages WHERE id = NEW.reply_to AND agent IS NULL
  )
  WHERE NOT (member_id = NEW.author_id AND NEW.agent IS NULL);
END;

DROP TRIGGER changed_messages_list_their_mentions;

CREATE TRIGGER changed_messages_list_their_mentions
AFTER UPDATE OF mentions, deleted_at ON messages
WHEN NEW.mentions IS NOT OLD.mentions OR (OLD.reply_to IS NOT NULL AND NEW.deleted_at IS NOT OLD.deleted_at)
BEGIN
  DELETE FROM message_mentions
  WHERE channel_id = OLD.channel_id AND message_id = OLD.id AND member_id IN (
    SELECT value FROM json_each(OLD.mentions) UNION SELECT author_id FROM messages WHERE id = OLD.reply_to
  );
  INSERT INTO message_mentions (member_id, channel_id, message_id)
  SELECT member_id, NEW.channel_id, NEW.id FROM (
    SELECT value AS member_id FROM json_each(NEW.mentions)
    UNION SELECT author_id FROM messages WHERE id = NEW.reply_to AND agent IS NULL
  )
  WHERE NEW.deleted_at IS NULL AND NOT (member_id = NEW.author_id AND NEW.agent IS NULL);
END;
