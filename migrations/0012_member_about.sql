-- One line that members write about themselves, shown on their profile.
ALTER TABLE members ADD COLUMN about TEXT NOT NULL DEFAULT '' CHECK (length(about) <= 190);
