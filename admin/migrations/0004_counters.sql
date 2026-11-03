-- Running totals, changed only by conditional UPDATEs, so parallel uploads can't all pass the same quota check.
CREATE TABLE usage (
  user_id TEXT PRIMARY KEY,
  bytes   INTEGER NOT NULL DEFAULT 0,
  pages   INTEGER NOT NULL DEFAULT 0
);
INSERT INTO usage (user_id, bytes, pages) SELECT owner_id, SUM(size), COUNT(*) FROM pages GROUP BY owner_id;

CREATE TABLE totals (id INTEGER PRIMARY KEY CHECK (id = 1), bytes INTEGER NOT NULL);
INSERT INTO totals (id, bytes) SELECT 1, COALESCE(SUM(size), 0) FROM pages;

-- Attempt counters for the page-password screen (replaces the R2 counters: no R2 write per wrong guess).
CREATE TABLE attempts (
  key          TEXT PRIMARY KEY,
  n            INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

-- One open report per page per reporter.
CREATE UNIQUE INDEX reports_once ON reports(page_id, ip_hash) WHERE resolved_at IS NULL;
