-- Set by the member alone, and null until they choose one.
ALTER TABLE members ADD COLUMN status TEXT CHECK (status IN ('online', 'away', 'busy'));
ALTER TABLE members ADD COLUMN status_at TEXT CHECK ((status_at IS NULL) = (status IS NULL));
