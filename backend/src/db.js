// NCRVS Database Helpers & Default Master Taxonomy
import { hashPassword } from "./utils.js";

export const DEFAULT_MASTER_LISTS = {
  categories: ["Railway Staff", "Contractual Staff", "Visitor"],
  departments: ["C&W", "Electrical", "AC", "Mechanical", "Operating", "S&T", "Safety", "Security"],
  designations: ["SSE", "JE", "Technician-I", "Technician-II", "Helper", "Skilled", "Unskilled", "Supervisor"],
  vehicle_types: ["2W", "4W", "EV", "Commercial"]
};

export const DEFAULT_MASTER_TAXONOMY = {
  version: 2,
  root_field_label: "Category",
  root_field_key: "category",
  nodes: [
    {
      id: "cat_railway_staff",
      label: "Railway Staff",
      behavior: "railway",
      sub_fields: [
        {
          id: "sf_rs_dept",
          key: "department",
          label: "Department / Section",
          type: "select",
          items: [
            { id: "dept_cw", label: "C&W (Carriage & Wagon)", sub_fields: [] },
            { id: "dept_elec", label: "Electrical (TL / AC)", sub_fields: [] },
            { id: "dept_mech", label: "Mechanical", sub_fields: [] },
            { id: "dept_op", label: "Operating / Traffic", sub_fields: [] },
            { id: "dept_st", label: "S&T (Signal & Telecom)", sub_fields: [] },
            { id: "dept_eng", label: "Engineering / Works", sub_fields: [] },
            { id: "dept_rpf", label: "RPF / Security", sub_fields: [] },
            { id: "dept_store", label: "Store / Depot", sub_fields: [] },
            { id: "dept_admin", label: "Personnel / Accounts", sub_fields: [] }
          ]
        },
        {
          id: "sf_rs_desig",
          key: "designation",
          label: "Designation",
          type: "select",
          items: [
            { id: "desig_cdo", label: "Coaching Depot Officer (CDO)", sub_fields: [] },
            { id: "desig_sse", label: "Sr. Section Engineer (SSE)", sub_fields: [] },
            { id: "desig_je", label: "Junior Engineer (JE)", sub_fields: [] },
            { id: "desig_t1", label: "Technician-I", sub_fields: [] },
            { id: "desig_t2", label: "Technician-II", sub_fields: [] },
            { id: "desig_t3", label: "Technician-III", sub_fields: [] },
            { id: "desig_hlp", label: "Helper / Khallasi", sub_fields: [] },
            { id: "desig_safai", label: "Safaiwala / Housekeeping", sub_fields: [] },
            { id: "desig_os", label: "Office Superintendent (OS)", sub_fields: [] },
            { id: "desig_rpf", label: "RPF Constable / SI", sub_fields: [] }
          ]
        }
      ]
    },
    {
      id: "cat_contractual_staff",
      label: "Contractual Staff",
      behavior: "contractor",
      sub_fields: [
        {
          id: "sf_cs_firm",
          key: "firm_id",
          label: "Contractor Firm",
          type: "firm_select",
          items: []
        },
        {
          id: "sf_cs_dept",
          key: "department",
          label: "Work Section",
          type: "select",
          items: [
            { id: "cs_cw", label: "C&W Maintenance", sub_fields: [] },
            { id: "cs_obhs", label: "OBHS / Linen", sub_fields: [] },
            { id: "cs_mcc", label: "MCC / Coach Cleaning", sub_fields: [] },
            { id: "cs_elec", label: "Electrical / AC", sub_fields: [] },
            { id: "cs_sec", label: "Private Security", sub_fields: [] },
            { id: "cs_civil", label: "Civil / Works", sub_fields: [] }
          ]
        },
        {
          id: "sf_cs_desig",
          key: "designation",
          label: "Designation",
          type: "select",
          items: [
            { id: "cs_sup", label: "Site Supervisor / In-charge", sub_fields: [] },
            { id: "cs_sk", label: "Skilled Technician", sub_fields: [] },
            { id: "cs_ssk", label: "Semi-Skilled", sub_fields: [] },
            { id: "cs_usk", label: "Unskilled / Safai Karmchari", sub_fields: [] },
            { id: "cs_drv", label: "Driver / Operator", sub_fields: [] },
            { id: "cs_grd", label: "Security Guard", sub_fields: [] }
          ]
        }
      ]
    },
    {
      id: "cat_visitor",
      label: "Visitor",
      behavior: "visitor",
      sub_fields: [
        {
          id: "sf_vis_purpose",
          key: "visit_purpose",
          label: "Purpose of Visit",
          type: "select",
          items: [
            { id: "vp_meet", label: "Official Meeting", sub_fields: [] },
            { id: "vp_insp", label: "Inspection / Audit", sub_fields: [] },
            { id: "vp_del", label: "Material / Spare Delivery", sub_fields: [] },
            { id: "vp_amc", label: "Vendor / AMC Service", sub_fields: [] }
          ]
        },
        {
          id: "sf_vis_dept",
          key: "department",
          label: "Visiting Department",
          type: "select",
          items: [
            { id: "vd_cmd", label: "Depot Command (CDO Office)", sub_fields: [] },
            { id: "vd_cw", label: "C&W", sub_fields: [] },
            { id: "vd_elec", label: "Electrical / AC", sub_fields: [] },
            { id: "vd_store", label: "Store", sub_fields: [] },
            { id: "vd_sec", label: "Security", sub_fields: [] }
          ]
        },
        {
          id: "sf_vis_desig",
          key: "designation",
          label: "Visitor Role / Designation",
          type: "select",
          items: [
            { id: "vd_ven", label: "Vendor / Supplier", sub_fields: [] },
            { id: "vd_eng", label: "Service Engineer", sub_fields: [] },
            { id: "vd_aud", label: "Inspector / Auditor", sub_fields: [] },
            { id: "vd_gst", label: "Official Guest / Visitor", sub_fields: [] }
          ]
        }
      ]
    }
  ],
  vehicle_types: ["2W", "4W", "EV", "Commercial"]
};

export function deriveMasterListsFromTaxonomy(tax, fallbackMap = {}) {
  const cats = (tax.nodes || []).map((n) => n.label).filter(Boolean);
  const depts = new Set();
  const desigs = new Set();
  const walk = (subFields) => {
    for (const sf of subFields || []) {
      const k = String(sf.key || "").toLowerCase();
      for (const it of sf.items || []) {
        if (k === "department" || k === "dept" || k === "section") depts.add(it.label);
        if (k === "designation") desigs.add(it.label);
        if (Array.isArray(it.sub_fields) && it.sub_fields.length) walk(it.sub_fields);
      }
    }
  };
  for (const n of tax.nodes || []) walk(n.sub_fields);
  return {
    categories: cats.length ? cats : parseMasterListArr(fallbackMap.master_categories_json, DEFAULT_MASTER_LISTS.categories),
    departments: depts.size ? [...depts] : parseMasterListArr(fallbackMap.master_departments_json, DEFAULT_MASTER_LISTS.departments),
    designations: desigs.size ? [...desigs] : parseMasterListArr(fallbackMap.master_designations_json, DEFAULT_MASTER_LISTS.designations),
    vehicle_types: Array.isArray(tax.vehicle_types) && tax.vehicle_types.length
      ? tax.vehicle_types
      : parseMasterListArr(fallbackMap.master_vehicle_types_json, DEFAULT_MASTER_LISTS.vehicle_types)
  };
}

export async function getMasterTaxonomyFromSettings(settingsObj) {
  let tax = null;
  try {
    if (settingsObj.master_taxonomy_json) {
      const parsed = JSON.parse(settingsObj.master_taxonomy_json);
      if (parsed && Array.isArray(parsed.nodes)) tax = parsed;
    }
  } catch {}
  if (!tax) {
    tax = JSON.parse(JSON.stringify(DEFAULT_MASTER_TAXONOMY));
    if (settingsObj.master_vehicle_types_json) {
      tax.vehicle_types = parseMasterListArr(settingsObj.master_vehicle_types_json, DEFAULT_MASTER_LISTS.vehicle_types);
    }
  }
  return tax;
}

export async function getMasterData(db) {
  const map = {};
  try {
    const { results } = await db.prepare("SELECT key, value FROM app_settings WHERE key LIKE 'master_%'").all();
    for (const r of results || []) map[r.key] = r.value;
  } catch {}
  const master_taxonomy = await getMasterTaxonomyFromSettings(map);
  const master_lists = deriveMasterListsFromTaxonomy(master_taxonomy, map);
  return { master_lists, master_taxonomy };
}

export function parseMasterListArr(raw, fallback) {
  try {
    const arr = JSON.parse(raw || "[]");
    if (Array.isArray(arr) && arr.length) {
      return [...new Set(arr.map((x) => String(x || "").trim()).filter(Boolean))];
    }
  } catch {}
  return [...fallback];
}

export async function getMasterListsFromSettings(settingsObj) {
  return {
    categories: parseMasterListArr(settingsObj.master_categories_json, DEFAULT_MASTER_LISTS.categories),
    departments: parseMasterListArr(settingsObj.master_departments_json, DEFAULT_MASTER_LISTS.departments),
    designations: parseMasterListArr(settingsObj.master_designations_json, DEFAULT_MASTER_LISTS.designations),
    vehicle_types: parseMasterListArr(settingsObj.master_vehicle_types_json, DEFAULT_MASTER_LISTS.vehicle_types)
  };
}

export async function getMasterLists(db) {
  const map = {};
  try {
    const { results } = await db.prepare("SELECT key, value FROM app_settings WHERE key LIKE 'master_%'").all();
    for (const r of results || []) map[r.key] = r.value;
  } catch {}
  return getMasterListsFromSettings(map);
}

let gateLogSchemaReady = false;
export async function ensureGateLogExtensions(db) {
  if (gateLogSchemaReady || !db) return;
  const alters = [
    "ALTER TABLE gate_logs ADD COLUMN entry_source TEXT DEFAULT 'GUARD_SCAN'",
    "ALTER TABLE gate_logs ADD COLUMN gps_lat REAL",
    "ALTER TABLE gate_logs ADD COLUMN gps_lng REAL",
    "ALTER TABLE gate_logs ADD COLUMN gps_distance_m INTEGER",
    "ALTER TABLE gate_logs ADD COLUMN gps_info TEXT DEFAULT ''",
    "ALTER TABLE gate_logs ADD COLUMN verification_flag TEXT DEFAULT 'NORMAL'",
    "CREATE INDEX IF NOT EXISTS idx_vehicles_user_id ON vehicles(user_id)",
    "CREATE INDEX IF NOT EXISTS idx_gate_logs_veh_open ON gate_logs(vehicle_no, movement_type, exit_time)",
    "CREATE INDEX IF NOT EXISTS idx_gate_logs_user_id ON gate_logs(user_id, id DESC)",
    "CREATE INDEX IF NOT EXISTS idx_gate_logs_entry_time ON gate_logs(entry_time DESC)",
    "CREATE INDEX IF NOT EXISTS idx_users_mobile ON users(mobile)",
    "CREATE INDEX IF NOT EXISTS idx_self_reg_status ON self_registration_requests(status, id DESC)"
  ];
  for (const sql of alters) {
    try { await db.prepare(sql).run(); } catch {}
  }
  gateLogSchemaReady = true;
}

export async function getGatePolicyMap(db) {
  const map = {};
  try {
    const { results } = await db.prepare(
      "SELECT key, value FROM app_settings WHERE key LIKE 'gate_%'"
    ).all();
    for (const r of results || []) map[r.key] = r.value;
  } catch {}
  const latNum = parseFloat(map.gate_gps_lat);
  const lngNum = parseFloat(map.gate_gps_lng);
  const gateConfigured = !Number.isNaN(latNum) && !Number.isNaN(lngNum) && map.gate_gps_lat !== "" && map.gate_gps_lng !== "";
  return {
    gps_enabled: map.gate_gps_enabled === "1",
    gps_strict: map.gate_gps_strict === "1",
    gps_require_coords: map.gate_gps_require_coords !== "0",
    gps_max_accuracy_m: Math.min(Math.max(parseInt(map.gate_gps_max_accuracy_m || "0", 10) || 0, 0), 5000),
    gate_lat: gateConfigured ? latNum : null,
    gate_lng: gateConfigured ? lngNum : null,
    gate_configured: gateConfigured,
    gps_radius_m: Math.min(Math.max(parseInt(map.gate_gps_radius_m || "150", 10) || 150, 5), 10000),
    dynamic_qr_enabled: map.gate_dyn_qr_enabled !== "0",
    dyn_interval_sec: Math.min(Math.max(parseInt(map.gate_dyn_interval_sec || "60", 10) || 60, 10), 3600),
    dyn_grace_steps: Math.min(Math.max(parseInt(map.gate_dyn_grace_steps ?? "1", 10) || 0, 0), 3),
    dyn_qr_kiosk: map.gate_dyn_qr_kiosk !== "0",
    static_qr_enabled: map.gate_static_qr_enabled !== "0",
    anti_passback: map.gate_anti_passback !== "0",
    allow_rider_override: map.gate_allow_rider_override !== "0",
    scan_cooldown_sec: Math.min(Math.max(parseInt(map.gate_scan_cooldown_sec || "0", 10) || 0, 0), 3600),
    require_guard_verify: map.gate_require_guard_verify === "1",
    require_exit_permission: map.gate_require_exit_permission === "1",
    default_scan_mode: ["AUTO_TOGGLE", "ENTRY_FIRST", "EXIT_FIRST"].includes(map.gate_default_scan_mode) ? map.gate_default_scan_mode : "AUTO_TOGGLE",
    gate_qr_secret: map.gate_qr_secret || ""
  };
}

export async function getOrCreateGateQrSecret(db, existingSecret) {
  if (existingSecret) return existingSecret;
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const sec = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  try {
    await db.prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES ('gate_qr_secret', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
    ).bind(sec).run();
  } catch {}
  return sec;
}

export async function ensureSuperAdmin(env) {
  const existing = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind("admin").first();
  if (!existing) {
    const hash = await hashPassword("1234");
    await env.DB.prepare(
      `INSERT INTO users (username, password_hash, full_name, role, designation, department, permissions_json, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    )
      .bind("admin", hash, "Super Admin", "SUPER_ADMIN", "Depot Super Admin", "Coaching Depot Kanpur", JSON.stringify({ all: true }))
      .run();
  }
}

export function slugKey(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

export async function logAudit(env, actorId, actorUsername, action, target = "", details = {}) {
  try {
    await env.DB.prepare(
      "INSERT INTO audit_logs (actor_id, actor_username, action, target, details_json) VALUES (?, ?, ?, ?, ?)"
    )
      .bind(actorId || null, String(actorUsername || ""), String(action), String(target || ""), JSON.stringify(details || {}))
      .run();
  } catch {
    // Non-blocking audit log
  }
}

let earlyExitSchemaReady = false;
export async function ensureEarlyExitSchema(db) {
  if (earlyExitSchemaReady || !db) return;
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS early_exit_passes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pass_code TEXT NOT NULL DEFAULT '',
        vehicle_id INTEGER,
        vehicle_no TEXT NOT NULL,
        owner_user_id INTEGER,
        owner_name TEXT DEFAULT '',
        authorized_rider_id INTEGER,
        driver_name TEXT DEFAULT '',
        driver_mobile TEXT DEFAULT '',
        is_proxy INTEGER DEFAULT 0,
        reason TEXT DEFAULT '',
        approver_remarks TEXT DEFAULT '',
        status TEXT DEFAULT 'PENDING',
        requested_by INTEGER,
        approved_by INTEGER,
        approver_name TEXT DEFAULT '',
        approver_designation TEXT DEFAULT '',
        used_at TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `).run();
    earlyExitSchemaReady = true;
  } catch {}
}
