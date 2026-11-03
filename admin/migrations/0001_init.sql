-- Treo: people sign in with Google; each page belongs to one person. Page bodies live in R2 at p/<id>.
CREATE TABLE users (
  id            TEXT PRIMARY KEY,           -- our own id, never the Google sub
  google_sub    TEXT NOT NULL UNIQUE,
  email         TEXT NOT NULL,
  name          TEXT,
  picture       TEXT,
  role          TEXT NOT NULL DEFAULT 'user', -- 'user' | 'owner'
  banned_at     INTEGER,
  ban_reason    TEXT,
  session_ver   INTEGER NOT NULL DEFAULT 1,   -- bumped to sign someone out everywhere
  created_at    INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE pages (
  id            TEXT PRIMARY KEY,
  owner_id      TEXT NOT NULL REFERENCES users(id),
  name          TEXT NOT NULL,
  file          TEXT,
  size          INTEGER NOT NULL,
  charset       TEXT,
  charset_note  TEXT,
  missing       TEXT,                         -- JSON array, first 50 relative paths the page asks for
  missing_count INTEGER NOT NULL DEFAULT 0,
  pass_salt     TEXT,
  pass_check    TEXT,                         -- SHA-256 of the PBKDF2 result the browser computes
  expires_at    INTEGER,
  hidden_at     INTEGER,                      -- taken down by the owner after a report
  hidden_reason TEXT,
  created_at    INTEGER NOT NULL
);
CREATE INDEX pages_by_owner ON pages(owner_id, created_at DESC);

CREATE TABLE reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  page_id     TEXT NOT NULL,
  reason      TEXT NOT NULL,                  -- 'lua-dao' | 'ma-doc' | 'vi-pham' | 'khac'
  note        TEXT,
  ip_hash     TEXT,
  created_at  INTEGER NOT NULL,
  resolved_at INTEGER,
  resolution  TEXT                            -- 'go-trang' | 'khoa-tai-khoan' | 'bo-qua'
);
CREATE INDEX reports_open ON reports(resolved_at, created_at DESC);
CREATE INDEX reports_by_ip ON reports(ip_hash, created_at);

-- Uploads per person per day (UTC), so delete-and-reupload can't dodge the daily limit.
CREATE TABLE upload_days (
  user_id TEXT NOT NULL,
  day     TEXT NOT NULL,
  n       INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);
