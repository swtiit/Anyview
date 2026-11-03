-- Who did what in the admin area, so a take-down or a ban can be looked up later.
CREATE TABLE audit (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id    TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action      TEXT NOT NULL,   -- 'go-trang' | 'hien-lai' | 'xoa-trang' | 'khoa' | 'mo-khoa' | 'xu-ly-bao-cao' | 'xoa-het-trang'
  target_type TEXT NOT NULL,   -- 'page' | 'user' | 'report'
  target_id   TEXT NOT NULL,
  detail      TEXT,            -- short human-readable note: page name, reason, owner email
  created_at  INTEGER NOT NULL
);
CREATE INDEX audit_recent ON audit(created_at DESC);
CREATE INDEX audit_target ON audit(target_type, target_id);
