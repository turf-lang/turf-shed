-- D1 refuses to import a statement over 100 KB, and an export writes each byte of a picture as two characters.
CREATE TABLE pictures (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL UNIQUE REFERENCES members (id),
  jpeg BLOB NOT NULL CHECK (length(jpeg) BETWEEN 1 AND 40960)
) STRICT;
