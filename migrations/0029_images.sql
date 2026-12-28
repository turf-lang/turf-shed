-- The images of a message. Each file is in R2, under its id.
CREATE TABLE images (
  id TEXT PRIMARY KEY,
  message_id INTEGER NOT NULL REFERENCES messages (id),
  place INTEGER NOT NULL CHECK (place BETWEEN 0 AND 3),
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 2000),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 2000),
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 1048576),
  UNIQUE (message_id, place)
) STRICT;

CREATE TRIGGER deleted_messages_take_no_images
BEFORE INSERT ON images
WHEN (SELECT deleted_at FROM messages WHERE id = NEW.message_id) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'a deleted message takes no images');
END;

CREATE TRIGGER deleted_messages_lose_their_images
AFTER UPDATE OF deleted_at ON messages
WHEN NEW.deleted_at IS NOT NULL
BEGIN
  DELETE FROM images WHERE message_id = NEW.id;
END;

-- 1 when nobody typed the body, which then only names the images for places that show text.
ALTER TABLE messages ADD COLUMN is_only_images INTEGER NOT NULL DEFAULT 0 CHECK (is_only_images IN (0, 1));
