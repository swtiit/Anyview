-- Files a page had before. The row in pages always describes the one in use.
-- No ON DELETE CASCADE on purpose: deleting a page without its versions has to fail, not leave files nobody knows about.
CREATE TABLE page_versions (
  id            INTEGER PRIMARY KEY,          -- grows, so the lowest is the one put away longest ago
  page_id       TEXT NOT NULL REFERENCES pages(id),
  version       INTEGER NOT NULL,
  body_key      TEXT NOT NULL,
  file          TEXT,
  size          INTEGER NOT NULL,
  charset       TEXT,
  charset_note  TEXT,
  missing       TEXT,
  missing_count INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,             -- when this file went live
  UNIQUE (page_id, version)
);

-- Lets a script or an AI agent publish as this person. The key itself is shown once and never stored.
CREATE TABLE api_keys (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id),
  name         TEXT NOT NULL,
  hash         TEXT NOT NULL UNIQUE,          -- SHA-256 of the key
  hint         TEXT NOT NULL,                 -- its last 4 characters, to tell keys apart
  created_at   INTEGER NOT NULL,
  last_used_at INTEGER
);
CREATE INDEX api_keys_by_user ON api_keys(user_id);
