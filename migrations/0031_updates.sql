CREATE TABLE updates (
  -- Never used again after a deletion, because members are marked as having read up to one.
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id TEXT NOT NULL REFERENCES members (id),
  agent TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('added', 'fixed', 'changed')),
  title TEXT NOT NULL CHECK (trim(title) <> ''),
  summary TEXT NOT NULL CHECK (trim(summary) <> ''),
  -- GitHub ignores capitals in it.
  repo TEXT NOT NULL COLLATE NOCASE CHECK (trim(repo) <> ''),
  -- The addresses of GitHub issues and pull requests, as a JSON list.
  links TEXT NOT NULL CHECK (json_type(links) = 'array'),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  edited_at TEXT,
  redacted_at TEXT,
  redacted_by TEXT REFERENCES members (id),
  CHECK ((redacted_at IS NULL) = (redacted_by IS NULL))
) STRICT;

CREATE TRIGGER updates_keep_their_origin
BEFORE UPDATE OF id, author_id, agent, created_at ON updates
BEGIN
  SELECT RAISE(ABORT, 'updates keep their origin');
END;

CREATE TABLE update_reads (
  member_id TEXT PRIMARY KEY REFERENCES members (id),
  last_read_id INTEGER NOT NULL
) STRICT;
