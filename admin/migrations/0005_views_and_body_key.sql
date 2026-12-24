-- How often a link was opened, and when last. No record of who.
ALTER TABLE pages ADD COLUMN views INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pages ADD COLUMN last_view_at INTEGER;
-- Where the page body is stored. Each replaced file gets a new key, so a stored body never changes. NULL = p/<id>.
ALTER TABLE pages ADD COLUMN body_key TEXT;
