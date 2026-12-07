-- NCRVS (Coaching Depot Kanpur - Vehicle Safety & Gate Control System)
-- D1 Database Schema (Phase 1: Auth, RBAC Foundation & Self-Registration)

CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_key TEXT UNIQUE NOT NULL,
  role_name TEXT NOT NULL,
  description TEXT DEFAULT '',
  default_permissions_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL,
  designation TEXT DEFAULT '',
  department TEXT DEFAULT '',
  mobile TEXT DEFAULT '',
  permissions_json TEXT NOT NULL DEFAULT '{}',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS self_registration_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_code TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  vehicle_no TEXT NOT NULL,
  vehicle_type TEXT NOT NULL DEFAULT '2W',
  mobile TEXT NOT NULL,
  department TEXT DEFAULT '',
  designation TEXT DEFAULT '',
  supervisor_id INTEGER,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  remarks TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT,
  reviewed_by INTEGER
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  actor_username TEXT DEFAULT '',
  action TEXT NOT NULL,
  target TEXT DEFAULT '',
  details_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed default roles
INSERT OR IGNORE INTO roles (role_key, role_name, description, default_permissions_json) VALUES
  ('SUPER_ADMIN', 'Super Admin', 'Full system control including users, roles, permissions, and safety rules', '{"all":true}'),
  ('SUPERVISOR', 'Supervisor (SSE / OS / Ch.OS)', 'Section in-charge with approval and monitoring permissions', '{"view_dashboard":true,"approve_requests":true,"view_logs":true,"manage_section_vehicles":true}'),
  ('GUARD', 'Security Guard', 'Gate entry/exit scanning and safety inspection permissions', '{"gate_scan":true,"issue_visitor_pass":true,"safety_check":true}'),
  ('STAFF', 'Staff / Employee', 'Registered depot staff with vehicle pass and self check-in access', '{"view_own_pass":true,"self_checkin":true}');
