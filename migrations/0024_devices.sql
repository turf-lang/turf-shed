-- The browsers that a member turned notifications on in. The address and the keys come from the browser, and only its maker's
-- server accepts messages for that address.
CREATE TABLE devices (
  endpoint TEXT PRIMARY KEY CHECK (endpoint GLOB 'https://*'),
  member_id TEXT NOT NULL REFERENCES members (id),
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  saved_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;

CREATE INDEX devices_by_member ON devices (member_id, saved_at);

-- The last message that a member was notified about or had read when Shed looked, so that nobody is told twice.
ALTER TABLE members ADD COLUMN told_through INTEGER NOT NULL DEFAULT 0;
