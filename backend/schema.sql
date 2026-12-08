-- NCRVS (Coaching Depot Kanpur - Vehicle Safety & Gate Control System)
-- D1 Database Schema (Phase 1 + Phase 2: Roles, Dynamic Form Fields & Users)

CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_key TEXT UNIQUE NOT NULL,
  role_name TEXT NOT NULL,
  description TEXT DEFAULT '',
  default_permissions_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS form_fields (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_key TEXT NOT NULL,
  field_key TEXT NOT NULL,
  label TEXT NOT NULL,
  field_type TEXT NOT NULL DEFAULT 'text',
  placeholder TEXT DEFAULT '',
  options_json TEXT DEFAULT '[]',
  is_required INTEGER NOT NULL DEFAULT 0,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  rules_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(role_key, field_key)
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  admin_plain_pass TEXT DEFAULT '',
  full_name TEXT NOT NULL,
  role TEXT NOT NULL,
  designation TEXT DEFAULT '',
  department TEXT DEFAULT '',
  mobile TEXT DEFAULT '',
  permissions_json TEXT NOT NULL DEFAULT '{}',
  extra_data_json TEXT NOT NULL DEFAULT '{}',
  must_change_password INTEGER NOT NULL DEFAULT 0,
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

CREATE TABLE IF NOT EXISTS vehicles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  vehicle_no TEXT UNIQUE NOT NULL,
  vehicle_type TEXT NOT NULL DEFAULT '2W',
  vehicle_model TEXT DEFAULT '',
  category TEXT DEFAULT '',
  dl_no TEXT DEFAULT '',
  vehicle_photo TEXT DEFAULT '',
  pass_status TEXT NOT NULL DEFAULT 'ACTIVE',
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS firms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  firm_name TEXT UNIQUE NOT NULL,
  section TEXT DEFAULT '',
  contract_no TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS gate_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_no TEXT NOT NULL,
  vehicle_type TEXT DEFAULT '2W',
  user_id INTEGER,
  owner_name TEXT DEFAULT '',
  category TEXT DEFAULT '',
  department TEXT DEFAULT '',
  firm_id INTEGER,
  firm_name TEXT DEFAULT '',
  movement_type TEXT NOT NULL DEFAULT 'ENTRY',
  gate_name TEXT DEFAULT 'Main Gate',
  guard_id INTEGER,
  guard_name TEXT DEFAULT '',
  safety_status TEXT DEFAULT 'PASS',
  safety_notes TEXT DEFAULT '',
  entry_time TEXT NOT NULL DEFAULT (datetime('now')),
  exit_time TEXT,
  duration_minutes INTEGER,
  is_overstay INTEGER NOT NULL DEFAULT 0,
  entry_source TEXT DEFAULT 'GUARD_SCAN',
  gps_lat REAL,
  gps_lng REAL,
  gps_distance_m INTEGER,
  gps_info TEXT DEFAULT '',
  verification_flag TEXT DEFAULT 'NORMAL',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_vehicles_user_id ON vehicles(user_id);
CREATE INDEX IF NOT EXISTS idx_gate_logs_veh_open ON gate_logs(vehicle_no, movement_type, exit_time);
CREATE INDEX IF NOT EXISTS idx_gate_logs_user_id ON gate_logs(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_gate_logs_entry_time ON gate_logs(entry_time DESC);
CREATE INDEX IF NOT EXISTS idx_users_mobile ON users(mobile);
CREATE INDEX IF NOT EXISTS idx_self_reg_status ON self_registration_requests(status, id DESC);
