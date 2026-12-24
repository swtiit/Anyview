export type Page = {
  id: string;
  name: string;
  file: string;
  size: number;
  charset: string;
  charsetNote: string | null;
  missing: string[];
  missingCount: number;
  hasPass: boolean;
  expiresAt: number | null;
  hidden: { at: number; reason: string } | null;
  createdAt: number;
  updatedAt: number | null;
  version: number;
  views: number;
  lastViewAt: number | null;
};
export type Version = { version: number; file: string; size: number; missingCount: number; createdAt: number };
export type ApiKey = { id: string; name: string; hint: string; createdAt: number; lastUsedAt: number | null };
export type Limits = { bytes: number; pages: number | null; perDay: number | null };
export type Me = {
  user: { email: string; name: string | null; picture: string | null; role: "user" | "owner" };
  viewOrigin: string;
  limits: Limits;
  usage: { pages: number; bytes: number; today: number };
  openReports: number;
};
// Rows from the owner-only endpoints, straight from D1.
export type AdminPage = {
  id: string; name: string; file: string; size: number; created_at: number; updated_at: number | null; version: number;
  expires_at: number | null; hidden_at: number | null; hidden_reason: string | null; missing_count: number; has_pass: number; views: number;
  owner_id: string; owner_email: string; owner_banned: number | null; open_reports: number;
};
export type AdminUser = {
  id: string; email: string; name: string | null; picture: string | null; role: "user" | "owner"; banned_at: number | null;
  ban_reason: string | null; created_at: number; last_login_at: number | null; pages: number; bytes: number; open_reports: number;
};
export type Report = {
  id: number; page_id: string; reason: string; note: string | null; created_at: number; page_name: string | null;
  hidden_at: number | null; user_id: string | null; user_email: string | null; banned_at: number | null; page_reports: number;
};
export type AuditEntry = {
  id: number; actor_id: string; actor_email: string; action: string; target_type: "page" | "user" | "report";
  target_id: string; detail: string | null; created_at: number;
};
