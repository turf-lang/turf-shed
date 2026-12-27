CREATE TABLE known_issues (
  id INTEGER PRIMARY KEY,
  thread_id INTEGER NOT NULL REFERENCES messages (id),
  author_id TEXT NOT NULL REFERENCES members (id),
  agent TEXT,
  -- GitHub ignores capitals in both of these.
  repo TEXT NOT NULL COLLATE NOCASE CHECK (trim(repo) <> ''),
  github TEXT COLLATE NOCASE CHECK (github GLOB '?*/?*#[1-9]*'),
  problem TEXT NOT NULL CHECK (trim(problem) <> ''),
  symptoms TEXT NOT NULL,
  workaround TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'closed')),
  ending TEXT CHECK (trim(ending) <> ''),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  edited_at TEXT,
  edited_by TEXT REFERENCES members (id),
  edited_agent TEXT,
  -- The last time it was closed or reopened.
  state_at TEXT,
  state_by TEXT REFERENCES members (id),
  CHECK ((edited_at IS NULL) = (edited_by IS NULL)),
  CHECK ((state_at IS NULL) = (state_by IS NULL)),
  CHECK ((state = 'closed') = (ending IS NOT NULL)),
  CHECK (state = 'open' OR state_at IS NOT NULL)
) STRICT;

CREATE INDEX known_issues_by_thread ON known_issues (thread_id);

CREATE TRIGGER known_issues_belong_to_a_message_that_is_not_a_reply
BEFORE INSERT ON known_issues
WHEN NOT EXISTS (SELECT 1 FROM messages WHERE id = NEW.thread_id AND thread_id IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'known issues must belong to a message that is not a reply');
END;

CREATE TRIGGER closed_known_issues_can_only_be_reopened
BEFORE UPDATE ON known_issues
WHEN OLD.state = 'closed' AND (NEW.state = 'closed' OR NEW.revision <> OLD.revision)
BEGIN
  SELECT RAISE(ABORT, 'closed known issues can only be reopened');
END;

CREATE TRIGGER known_issues_keep_their_origin
BEFORE UPDATE OF id, thread_id, author_id, agent, created_at ON known_issues
BEGIN
  SELECT RAISE(ABORT, 'known issues keep their origin');
END;

CREATE TRIGGER known_issues_cannot_be_deleted
BEFORE DELETE ON known_issues
BEGIN
  SELECT RAISE(ABORT, 'known issues cannot be deleted');
END;

-- The id of a known issue. A foreign key here would point back at a table that points at this one, and D1 cannot import
-- an export of two tables like that.
ALTER TABLE messages ADD COLUMN known_issue_id INTEGER;

CREATE INDEX messages_by_known_issue ON messages (known_issue_id) WHERE known_issue_id IS NOT NULL;

DROP TRIGGER messages_keep_their_origin;

CREATE TRIGGER messages_keep_their_origin
BEFORE UPDATE OF id, channel_id, thread_id, author_id, agent, token_id, created_at, handoff_id, decision_id, known_issue_id
ON messages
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
      NEW.edited_at IS NULL OR OLD.agent IS NOT NULL OR OLD.handoff_id IS NOT NULL
      OR OLD.decision_id IS NOT NULL OR OLD.known_issue_id IS NOT NULL
    ))
  )
)
BEGIN
  SELECT RAISE(ABORT, 'this message cannot be edited');
END;
