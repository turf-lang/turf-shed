-- A name a channel had before still leads to it, in links and for agents, so no other channel can take it.
CREATE TABLE earlier_channel_names (
  name TEXT PRIMARY KEY,
  channel_id INTEGER NOT NULL REFERENCES channels (id)
) STRICT;

CREATE INDEX earlier_channel_names_by_channel ON earlier_channel_names (channel_id);

CREATE TRIGGER new_channels_leave_earlier_names_alone
BEFORE INSERT ON channels
WHEN EXISTS (SELECT 1 FROM earlier_channel_names WHERE name = NEW.name)
BEGIN
  SELECT RAISE(ABORT, 'this name still leads to a channel that had it before');
END;

CREATE TRIGGER renamed_channels_leave_earlier_names_alone
BEFORE UPDATE OF name ON channels
WHEN EXISTS (SELECT 1 FROM earlier_channel_names WHERE name = NEW.name AND channel_id <> NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'this name still leads to a channel that had it before');
END;

CREATE TRIGGER renamed_channels_keep_their_earlier_name
AFTER UPDATE OF name ON channels
WHEN NEW.name <> OLD.name
BEGIN
  DELETE FROM earlier_channel_names WHERE name = NEW.name;
  INSERT INTO earlier_channel_names (name, channel_id) VALUES (OLD.name, OLD.id);
END;
