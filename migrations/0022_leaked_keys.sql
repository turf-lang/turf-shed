-- When someone last removed a leaked key from this, and who.
ALTER TABLE handoffs ADD COLUMN redacted_at TEXT;
ALTER TABLE handoffs ADD COLUMN redacted_by TEXT REFERENCES members (id) CHECK ((redacted_at IS NULL) = (redacted_by IS NULL));
ALTER TABLE decisions ADD COLUMN redacted_at TEXT;
ALTER TABLE decisions ADD COLUMN redacted_by TEXT REFERENCES members (id) CHECK ((redacted_at IS NULL) = (redacted_by IS NULL));
ALTER TABLE known_issues ADD COLUMN redacted_at TEXT;
ALTER TABLE known_issues ADD COLUMN redacted_by TEXT REFERENCES members (id) CHECK ((redacted_at IS NULL) = (redacted_by IS NULL));
ALTER TABLE messages ADD COLUMN redacted_at TEXT;
ALTER TABLE messages ADD COLUMN redacted_by TEXT REFERENCES members (id) CHECK ((redacted_at IS NULL) = (redacted_by IS NULL));

-- Removing a key is the one change that settled entries allow. It has to say when, and each text it changes has to show it.
DROP TRIGGER published_handoffs_cannot_change;

CREATE TRIGGER published_handoffs_cannot_change
BEFORE UPDATE ON handoffs
WHEN OLD.publish_order IS NOT NULL AND NOT (
  NEW.redacted_at IS NOT NULL AND NEW.redacted_at IS NOT OLD.redacted_at
  AND (NEW.done = OLD.done OR instr(NEW.done, '[removed]'))
  AND (NEW.in_progress = OLD.in_progress OR instr(NEW.in_progress, '[removed]'))
  AND (NEW.next = OLD.next OR instr(NEW.next, '[removed]'))
  AND (NEW.blockers = OLD.blockers OR instr(NEW.blockers, '[removed]'))
  AND (NEW.gotchas = OLD.gotchas OR instr(NEW.gotchas, '[removed]'))
  AND NEW.id = OLD.id AND NEW.author_id = OLD.author_id AND NEW.agent IS OLD.agent
  AND NEW.repo = OLD.repo COLLATE BINARY AND NEW.branch = OLD.branch
  AND NEW.commit_sha = OLD.commit_sha AND NEW.pushed = OLD.pushed
  AND NEW.created_at = OLD.created_at AND NEW.updated_at = OLD.updated_at
  AND NEW.published_at IS OLD.published_at AND NEW.publish_order IS OLD.publish_order
)
BEGIN
  SELECT RAISE(ABORT, 'published handoffs cannot change');
END;

DROP TRIGGER settled_decisions_cannot_change;

CREATE TRIGGER settled_decisions_cannot_change
BEFORE UPDATE ON decisions
WHEN OLD.state <> 'proposed' AND NOT (
  NEW.redacted_at IS NOT NULL AND NEW.redacted_at IS NOT OLD.redacted_at
  AND (NEW.outcome = OLD.outcome OR instr(NEW.outcome, '[removed]'))
  AND (NEW.reason = OLD.reason OR instr(NEW.reason, '[removed]'))
  AND NEW.owner_id = OLD.owner_id AND NEW.replaces IS OLD.replaces AND NEW.state = OLD.state
  AND NEW.edited_at IS OLD.edited_at AND NEW.edited_by IS OLD.edited_by AND NEW.edited_agent IS OLD.edited_agent
  AND NEW.settled_at IS OLD.settled_at AND NEW.settled_by IS OLD.settled_by
)
BEGIN
  SELECT RAISE(ABORT, 'settled decisions cannot change');
END;

DROP TRIGGER closed_known_issues_can_only_be_reopened;

CREATE TRIGGER closed_known_issues_can_only_be_reopened
BEFORE UPDATE ON known_issues
WHEN OLD.state = 'closed' AND (NEW.state = 'closed' OR NEW.revision <> OLD.revision) AND NOT (
  NEW.redacted_at IS NOT NULL AND NEW.redacted_at IS NOT OLD.redacted_at
  AND (NEW.problem = OLD.problem OR instr(NEW.problem, '[removed]'))
  AND (NEW.symptoms = OLD.symptoms OR instr(NEW.symptoms, '[removed]'))
  AND (NEW.workaround = OLD.workaround OR instr(NEW.workaround, '[removed]'))
  AND (NEW.ending IS OLD.ending OR instr(NEW.ending, '[removed]'))
  AND NEW.repo = OLD.repo COLLATE BINARY AND NEW.github IS OLD.github COLLATE BINARY AND NEW.state = OLD.state
  AND NEW.edited_at IS OLD.edited_at AND NEW.edited_by IS OLD.edited_by AND NEW.edited_agent IS OLD.edited_agent
  AND NEW.state_at IS OLD.state_at AND NEW.state_by IS OLD.state_by
)
BEGIN
  SELECT RAISE(ABORT, 'closed known issues can only be reopened');
END;

DROP TRIGGER only_a_persons_own_words_can_be_edited;

-- Any message can be pinned, and lose a leaked key. Its words change otherwise only if a person typed them, and every
-- change takes the next number, so that every reader sees it.
CREATE TRIGGER only_a_persons_own_words_can_be_edited
BEFORE UPDATE ON messages
WHEN OLD.deleted_at IS NOT NULL OR (
  NEW.deleted_at IS NULL AND (
    NEW.change_order <= OLD.change_order
    OR (NEW.body IS NOT OLD.body
      AND NOT (NEW.redacted_at IS NOT NULL AND NEW.redacted_at IS NOT OLD.redacted_at AND instr(NEW.body, '[removed]'))
      AND (
        NEW.edited_at IS NULL OR OLD.agent IS NOT NULL OR OLD.handoff_id IS NOT NULL
        OR OLD.decision_id IS NOT NULL OR OLD.known_issue_id IS NOT NULL
      ))
  )
)
BEGIN
  SELECT RAISE(ABORT, 'this message cannot be edited');
END;
