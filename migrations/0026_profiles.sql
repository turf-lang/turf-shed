-- What members choose for their profile. Without a hue, they keep the colour that follows from when they joined.
ALTER TABLE members ADD COLUMN hue INTEGER CHECK (hue BETWEEN 0 AND 359);
ALTER TABLE members ADD COLUMN github TEXT CHECK (length(github) BETWEEN 1 AND 39 AND github NOT GLOB '*[^A-Za-z0-9_-]*');
