CREATE TABLE decisions (
  id INTEGER PRIMARY KEY,
  thread_id INTEGER NOT NULL REFERENCES messages (id),
  author_id TEXT NOT NULL REFERENCES members (id),
  agent TEXT,
  owner_id TEXT NOT NULL REFERENCES members (id),
  outcome TEXT NOT NULL CHECK (trim(outcome) <> ''),
  reason TEXT NOT NULL CHECK (trim(reason) <> ''),
  replaces INTEGER REFERENCES decisions (id) CHECK (replaces <> id),
  state TEXT NOT NULL CHECK (state IN ('proposed', 'decided', 'dropped')),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  edited_at TEXT,
  edited_by TEXT REFERENCES members (id),
  edited_agent TEXT,
  settled_at TEXT,
  settled_by TEXT REFERENCES members (id),
  CHECK ((edited_at IS NULL) = (edited_by IS NULL)),
  CHECK ((state = 'proposed') = (settled_at IS NULL)),
  CHECK ((settled_at IS NULL) = (settled_by IS NULL))
) STRICT;

CREATE INDEX decisions_by_thread ON decisions (thread_id);
CREATE UNIQUE INDEX a_decision_is_replaced_once ON decisions (replaces) WHERE state = 'decided';

CREATE TRIGGER decisions_belong_to_a_message_that_is_not_a_reply
BEFORE INSERT ON decisions
WHEN NOT EXISTS (SELECT 1 FROM messages WHERE id = NEW.thread_id AND thread_id IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'decisions must belong to a message that is not a reply');
END;

CREATE TRIGGER settled_decisions_cannot_change
BEFORE UPDATE ON decisions
WHEN OLD.state <> 'proposed'
BEGIN
  SELECT RAISE(ABORT, 'settled decisions cannot change');
END;

CREATE TRIGGER decisions_keep_their_origin
BEFORE UPDATE OF id, thread_id, author_id, agent, created_at ON decisions
BEGIN
  SELECT RAISE(ABORT, 'decisions keep their origin');
END;

CREATE TRIGGER decisions_cannot_be_deleted
BEFORE DELETE ON decisions
BEGIN
  SELECT RAISE(ABORT, 'decisions cannot be deleted');
END;

-- The id of a decision. A foreign key here would point back at a table that points at this one, and D1 cannot import an
-- export of two tables like that.
ALTER TABLE messages ADD COLUMN decision_id INTEGER;

CREATE INDEX messages_by_decision ON messages (decision_id) WHERE decision_id IS NOT NULL;

DROP TRIGGER messages_keep_their_origin;

CREATE TRIGGER messages_keep_their_origin
BEFORE UPDATE OF id, channel_id, thread_id, author_id, agent, token_id, created_at, handoff_id, decision_id ON messages
BEGIN
  SELECT RAISE(ABORT, 'messages keep their origin');
END;

DROP TRIGGER only_a_persons_own_words_can_be_edited;

-- Any message can be pinned. Its words change only if a person typed them, and every change takes the next number, so
-- that every reader sees it.
CREATE TRIGGER only_a_persons_own_words_can_be_edited
BEFORE UPDATE ON messages
WHEN OLD.deleted_at IS NOT NULL OR (
  NEW.deleted_at IS NULL AND (
    NEW.change_order <= OLD.change_order
    OR (NEW.body IS NOT OLD.body AND (
      NEW.edited_at IS NULL OR OLD.agent IS NOT NULL OR OLD.handoff_id IS NOT NULL OR OLD.decision_id IS NOT NULL
    ))
  )
)
BEGIN
  SELECT RAISE(ABORT, 'this message cannot be edited');
END;
