-- The decision or the known issue that a message points to, never both. Foreign keys here would point back at tables that
-- point at this one, and D1 cannot import an export of two tables like that.
ALTER TABLE messages ADD COLUMN mentioned_decision_id INTEGER CHECK (mentioned_decision_id IS NULL OR deleted_at IS NULL);

ALTER TABLE messages ADD COLUMN mentioned_known_issue_id INTEGER
  CHECK (mentioned_known_issue_id IS NULL OR (deleted_at IS NULL AND mentioned_decision_id IS NULL));
