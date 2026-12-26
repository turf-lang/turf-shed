CREATE TABLE members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (trim(name) <> ''),
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE handoffs (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES members (id),
  agent TEXT,
  repo TEXT NOT NULL COLLATE NOCASE CHECK (repo GLOB '?*/?*'),
  branch TEXT NOT NULL CHECK (trim(branch) <> ''),
  commit_sha TEXT NOT NULL CHECK (length(commit_sha) IN (40, 64) AND commit_sha NOT GLOB '*[^0-9a-f]*'),
  pushed INTEGER NOT NULL CHECK (pushed IN (0, 1)),
  done TEXT NOT NULL,
  in_progress TEXT NOT NULL,
  next TEXT NOT NULL CHECK (trim(next) <> ''),
  blockers TEXT NOT NULL,
  gotchas TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT,
  -- Worker clocks can disagree, so timestamps cannot decide which handoff is newest.
  publish_order INTEGER UNIQUE,
  CHECK ((published_at IS NULL) = (publish_order IS NULL))
) STRICT;

CREATE INDEX handoffs_by_branch ON handoffs (repo, branch, publish_order);

CREATE TRIGGER published_handoffs_cannot_change
BEFORE UPDATE ON handoffs
WHEN OLD.publish_order IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'published handoffs cannot change');
END;

CREATE TRIGGER published_handoffs_cannot_be_deleted
BEFORE DELETE ON handoffs
WHEN OLD.publish_order IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'published handoffs cannot be deleted');
END;
