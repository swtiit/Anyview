-- Replacing a page's file keeps its link; these record that it happened.
ALTER TABLE pages ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE pages ADD COLUMN updated_at INTEGER;
