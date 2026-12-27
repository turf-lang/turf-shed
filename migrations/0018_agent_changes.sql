-- How many drafts and changes a token has saved in the hour that began at changes_since.
ALTER TABLE tokens ADD COLUMN changes_since TEXT;
ALTER TABLE tokens ADD COLUMN changes INTEGER NOT NULL DEFAULT 0;
