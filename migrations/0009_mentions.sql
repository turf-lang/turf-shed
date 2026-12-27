-- The ids of the members a message mentions, as a JSON list. It is part of the message, so both are always saved together.
ALTER TABLE messages ADD COLUMN mentions TEXT CHECK (mentions IS NULL OR (json_valid(mentions) AND deleted_at IS NULL));
