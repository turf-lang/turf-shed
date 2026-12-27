ALTER TABLE messages ADD COLUMN edited_at TEXT;

DROP TRIGGER messages_cannot_be_edited;

-- An agent's words and a handoff's post stay as they were. An edit takes the next number, so that every reader sees it.
CREATE TRIGGER only_a_persons_own_words_can_be_edited
BEFORE UPDATE ON messages
WHEN OLD.deleted_at IS NOT NULL OR (
  NEW.deleted_at IS NULL AND (
    NEW.edited_at IS NULL
    OR OLD.agent IS NOT NULL
    OR OLD.handoff_id IS NOT NULL
    OR NEW.change_order <= OLD.change_order
  )
)
BEGIN
  SELECT RAISE(ABORT, 'this message cannot be edited');
END;
