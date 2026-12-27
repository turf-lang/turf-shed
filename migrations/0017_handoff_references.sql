-- The published handoff that a message points to, by its publish_order. A message points to one thing at most.
ALTER TABLE messages ADD COLUMN mentioned_handoff INTEGER
  CHECK (mentioned_handoff IS NULL
    OR (deleted_at IS NULL AND mentioned_decision_id IS NULL AND mentioned_known_issue_id IS NULL));
