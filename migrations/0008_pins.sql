ALTER TABLE messages ADD COLUMN pinned_at TEXT CHECK (pinned_at IS NULL OR deleted_at IS NULL);
ALTER TABLE messages ADD COLUMN pinned_by TEXT REFERENCES members (id) CHECK ((pinned_at IS NULL) = (pinned_by IS NULL));

CREATE INDEX messages_by_pin ON messages (channel_id, pinned_at) WHERE pinned_at IS NOT NULL;

DROP TRIGGER only_a_persons_own_words_can_be_edited;

-- Any message can be pinned. Its words change only if a person typed them, and every change takes the next number, so
-- that every reader sees it.
CREATE TRIGGER only_a_persons_own_words_can_be_edited
BEFORE UPDATE ON messages
WHEN OLD.deleted_at IS NOT NULL OR (
  NEW.deleted_at IS NULL AND (
    NEW.change_order <= OLD.change_order
    OR (NEW.body IS NOT OLD.body AND (
      NEW.edited_at IS NULL OR OLD.agent IS NOT NULL OR OLD.handoff_id IS NOT NULL
    ))
  )
)
BEGIN
  SELECT RAISE(ABORT, 'this message cannot be edited');
END;
