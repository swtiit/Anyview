-- 1 when the file came in with an API key. Such files are counted apart among the earlier versions, so a leaked key
-- can't push out what the person put there.
ALTER TABLE pages ADD COLUMN by_key INTEGER NOT NULL DEFAULT 0;
ALTER TABLE page_versions ADD COLUMN by_key INTEGER NOT NULL DEFAULT 0;
