ALTER TABLE members ADD COLUMN email TEXT COLLATE NOCASE CHECK (email LIKE '%_@_%');

CREATE UNIQUE INDEX members_by_email ON members (email);
