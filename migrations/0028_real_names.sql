-- The name in `name` is what everyone types to mention a member, and is often a nickname.
ALTER TABLE members ADD COLUMN real_name TEXT CHECK (length(real_name) BETWEEN 1 AND 80);
