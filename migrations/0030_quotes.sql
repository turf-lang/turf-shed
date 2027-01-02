-- Where the words that a reply quotes stand in the message it answers, counted from 1. The words themselves are always read
-- from there, so that nothing erased lives on in a quote.
CREATE TABLE quotes (
  message_id INTEGER PRIMARY KEY REFERENCES messages (id),
  start INTEGER NOT NULL CHECK (start > 0),
  length INTEGER NOT NULL CHECK (length BETWEEN 1 AND 300)
) STRICT;

CREATE TRIGGER quotes_are_part_of_the_answered_message
BEFORE INSERT ON quotes
WHEN NOT EXISTS (
  SELECT 1 FROM messages m JOIN messages o ON o.id = m.reply_to
  WHERE m.id = NEW.message_id AND m.deleted_at IS NULL AND NEW.start + NEW.length - 1 <= length(o.body)
)
BEGIN
  SELECT RAISE(ABORT, 'quotes must be part of the answered message');
END;

-- A quote follows its words to their new place, and goes when they are gone.
CREATE TRIGGER quotes_follow_their_words
AFTER UPDATE OF body ON messages
WHEN NEW.body IS NOT OLD.body
BEGIN
  DELETE FROM quotes WHERE message_id = NEW.id AND NEW.deleted_at IS NOT NULL;
  DELETE FROM quotes
  WHERE message_id IN (SELECT id FROM messages WHERE reply_to = NEW.id)
    AND instr(NEW.body, substr(OLD.body, start, length)) = 0;
  UPDATE quotes SET start = instr(NEW.body, substr(OLD.body, start, length))
  WHERE message_id IN (SELECT id FROM messages WHERE reply_to = NEW.id);
END;
