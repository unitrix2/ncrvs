// NCRVS Backend API - Cloudflare Worker + D1
// Coaching Depot Kanpur - Vehicle Safety & Gate Control System

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400"
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS
    }
  });
}

async function hashPassword(password, salt = "ncrvs-salt-v1") {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function base64UrlEncode(str) {
  return btoa(unescape(encodeURIComponent(str)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  return decodeURIComponent(escape(atob(padded)));
}

function bytesToBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getPassKeystream(secret) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`NCRVS_ENC:${secret}`));
  return new Uint8Array(buf);
}

async function encodeDigitalPassToken(vehNo, secret) {
  const clean = String(vehNo || "").replace(/\s+/g, "").toUpperCase();
  const plainBytes = new TextEncoder().encode(clean);
  const keystream = await getPassKeystream(secret);
  const cipher = new Uint8Array(plainBytes.length);
  for (let i = 0; i < plainBytes.length; i++) cipher[i] = plainBytes[i] ^ keystream[i % keystream.length];

  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sigFull = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`PASS:${clean}`)));
  return `${bytesToBase64Url(cipher)}.${bytesToBase64Url(sigFull.slice(0, 8))}`;
}

async function encodeCompactIdToken(vehId, secret) {
  const n = Number(vehId) >>> 0;
  const idBytes = new Uint8Array([n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff]);
  const keystream = await getPassKeystream(secret);
  const cipher = new Uint8Array(3);
  for (let i = 0; i < 3; i++) cipher[i] = idBytes[i] ^ keystream[i];

  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sigFull = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`VID:${n}`)));
  return `${bytesToBase64Url(cipher)}_${bytesToBase64Url(sigFull.slice(0, 4))}`;
}

const DEFAULT_MASTER_LISTS = {
  categories: ["Railway Staff", "Contractual Staff", "Visitor"],
  departments: ["C&W", "Electrical", "AC", "Mechanical", "Operating", "S&T", "Safety", "Security"],
  designations: ["SSE", "JE", "Technician-I", "Technician-II", "Helper", "Skilled", "Unskilled", "Supervisor"],
  vehicle_types: ["2W", "4W", "EV", "Commercial"]
};

const DEFAULT_MASTER_TAXONOMY = {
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

function deriveMasterListsFromTaxonomy(tax, fallbackMap = {}) {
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

async function getMasterTaxonomyFromSettings(settingsObj) {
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

async function getMasterData(db) {
  const map = {};
  try {
    const { results } = await db.prepare("SELECT key, value FROM app_settings WHERE key LIKE 'master_%'").all();
    for (const r of results || []) map[r.key] = r.value;
  } catch {}
  const master_taxonomy = await getMasterTaxonomyFromSettings(map);
  const master_lists = deriveMasterListsFromTaxonomy(master_taxonomy, map);
  return { master_lists, master_taxonomy };
}

function parseMasterListArr(raw, fallback) {
  try {
    const arr = JSON.parse(raw || "[]");
    if (Array.isArray(arr) && arr.length) {
      return [...new Set(arr.map((x) => String(x || "").trim()).filter(Boolean))];
    }
  } catch {}
  return [...fallback];
}

async function getMasterListsFromSettings(settingsObj) {
  return {
    categories: parseMasterListArr(settingsObj.master_categories_json, DEFAULT_MASTER_LISTS.categories),
    departments: parseMasterListArr(settingsObj.master_departments_json, DEFAULT_MASTER_LISTS.departments),
    designations: parseMasterListArr(settingsObj.master_designations_json, DEFAULT_MASTER_LISTS.designations),
    vehicle_types: parseMasterListArr(settingsObj.master_vehicle_types_json, DEFAULT_MASTER_LISTS.vehicle_types)
  };
}

async function getMasterLists(db) {
  const map = {};
  try {
    const { results } = await db.prepare("SELECT key, value FROM app_settings WHERE key LIKE 'master_%'").all();
    for (const r of results || []) map[r.key] = r.value;
  } catch {}
  return getMasterListsFromSettings(map);
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function computeGateHmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()
    .slice(0, 12);
}

let gateLogSchemaReady = false;
async function ensureGateLogExtensions(db) {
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

async function getGatePolicyMap(db) {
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
    default_scan_mode: ["AUTO_TOGGLE", "ENTRY_FIRST", "EXIT_FIRST"].includes(map.gate_default_scan_mode) ? map.gate_default_scan_mode : "AUTO_TOGGLE",
    gate_qr_secret: map.gate_qr_secret || ""
  };
}

async function getOrCreateGateQrSecret(db, existingSecret) {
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

async function decodeDigitalPassToken(token, secret) {
  try {
    const raw = String(token || "").trim();
    if (raw.includes("_")) {
      const [cStr, sStr] = raw.split("_");
      if (!cStr || !sStr) return null;
      const cipher = base64UrlToBytes(cStr);
      if (cipher.length !== 3) return null;
      const keystream = await getPassKeystream(secret);
      const id = (cipher[0] ^ keystream[0]) | ((cipher[1] ^ keystream[1]) << 8) | ((cipher[2] ^ keystream[2]) << 16);
      const expected = await encodeCompactIdToken(id, secret);
      return expected === raw ? { type: "id", value: id } : null;
    }
    const parts = raw.split(".");
    if (parts.length !== 2) return null;
    const cipher = base64UrlToBytes(parts[0]);
    const keystream = await getPassKeystream(secret);
    const plain = new Uint8Array(cipher.length);
    for (let i = 0; i < cipher.length; i++) plain[i] = cipher[i] ^ keystream[i % keystream.length];
    const vehNo = new TextDecoder().decode(plain).replace(/\s+/g, "").toUpperCase();
    if (!vehNo) return null;
    const expected = await encodeDigitalPassToken(vehNo, secret);
    return expected === raw ? { type: "veh", value: vehNo } : null;
  } catch {
    return null;
  }
}

async function signToken(payload, secret) {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${header}.${body}`));
  const sigStr = btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${header}.${body}.${sigStr}`;
}

async function verifyToken(token, secret) {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const sigBytes = Uint8Array.from(
    atob(sig.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((sig.length + 3) % 4)),
    (c) => c.charCodeAt(0)
  );
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes,
    new TextEncoder().encode(`${header}.${body}`)
  );
  if (!valid) return null;
  const payload = JSON.parse(base64UrlDecode(body));
  if (payload.exp && Date.now() > payload.exp) return null;
  return payload;
}

async function requireAuth(request, env, secret) {
  const authHeader = request.headers.get("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const payload = await verifyToken(token, secret);
  if (!payload) return { error: jsonResponse({ ok: false, error: "Unauthorized" }, 401) };

  const user = await env.DB.prepare(
    "SELECT id, username, full_name, role, designation, department, permissions_json, is_active FROM users WHERE id = ?"
  )
    .bind(payload.sub)
    .first();

  if (!user || !user.is_active) {
    return { error: jsonResponse({ ok: false, error: "Session invalid or account disabled" }, 401) };
  }
  return { user };
}

async function requireSuperAdmin(request, env, secret) {
  const auth = await requireAuth(request, env, secret);
  if (auth.error) return auth;
  if (auth.user.role !== "SUPER_ADMIN") {
    return { error: jsonResponse({ ok: false, error: "Super Admin access required." }, 403) };
  }
  return auth;
}

async function ensureSuperAdmin(env) {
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

function slugKey(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

async function logAudit(env, actorId, actorUsername, action, target = "", details = {}) {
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

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const secret = env.AUTH_SECRET || "ncrvs-kanpur-depot-2026-hmac-key";

    try {
      if (path === "/api/health" && request.method === "GET") {
        await env.DB.prepare("SELECT 1").first();
        return jsonResponse({ ok: true, service: "ncrvs-api", time: new Date().toISOString() });
      }

      if (path === "/api/public/supervisors" && request.method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT id, full_name, designation, department FROM users WHERE role = 'SUPERVISOR' AND is_active = 1 ORDER BY full_name ASC"
        ).all();
        return jsonResponse({ ok: true, supervisors: results || [] });
      }

      if (path === "/api/public/self-reg-config" && request.method === "GET") {
        const { results: setRows } = await env.DB.prepare("SELECT key, value FROM app_settings").all();
        const settings = {};
        for (const r of setRows || []) settings[r.key] = r.value;

        const { results: fields } = await env.DB.prepare(
          "SELECT * FROM form_fields WHERE role_key = 'SELF_REG' AND is_enabled = 1 ORDER BY sort_order ASC, id ASC"
        ).all();

        const { results: firms } = await env.DB.prepare(
          "SELECT id, firm_name, section, contract_no FROM firms WHERE is_active = 1 ORDER BY firm_name ASC"
        ).all();

        const { results: allUsers } = await env.DB.prepare(
          "SELECT id, full_name, designation, department, firm_id, role, permissions_json FROM users WHERE is_active = 1 ORDER BY full_name ASC"
        ).all();

        const approvers = (allUsers || [])
          .filter((u) => {
            if (u.role === "SUPERVISOR") return true;
            try {
              const p = JSON.parse(u.permissions_json || "{}");
              return !!p.approve_requests;
            } catch {
              return false;
            }
          })
          .map(({ id, full_name, designation, department, firm_id, role }) => ({
            id, full_name, designation, department, firm_id, role
          }));

        const master_taxonomy = await getMasterTaxonomyFromSettings(settings);
        const masterLists = deriveMasterListsFromTaxonomy(master_taxonomy, settings);
        return jsonResponse({
          ok: true,
          settings: {
            self_reg_enabled: settings.self_reg_enabled !== "0",
            self_reg_title: settings.self_reg_title || "Register Vehicle",
            self_reg_subtitle: settings.self_reg_subtitle || "Submit your vehicle & staff details for Depot Command / Supervisor approval.",
            self_reg_show_supervisor: settings.self_reg_show_supervisor !== "0",
            self_reg_approver_admin_mode: settings.self_reg_approver_admin_mode || "none"
          },
          fields: fields || [],
          firms: firms || [],
          master_lists: masterLists,
          master_taxonomy,
          approvers,
          supervisors: approvers
        });
      }

      if (path === "/api/public/pass" && request.method === "GET") {
        const rawParam = String(url.searchParams.get("v") || "").trim();
        if (!rawParam) return jsonResponse({ ok: false, error: "Vehicle pass token is required." }, 400);

        const { results: setRows } = await env.DB.prepare(
          "SELECT key, value FROM app_settings WHERE key IN ('digital_pass_fields_json', 'digital_pass_aadhaar', 'digital_pass_url_mode')"
        ).all();
        const cfg = {};
        for (const r of setRows || []) cfg[r.key] = r.value;
        const urlMode = cfg.digital_pass_url_mode || "encrypted";

        const decoded = await decodeDigitalPassToken(rawParam, secret);
        let vehicle = null;
        if (decoded?.type === "id") {
          vehicle = await env.DB.prepare("SELECT * FROM vehicles WHERE id = ? LIMIT 1").bind(decoded.value).first();
        } else {
          let vehQuery = decoded?.value || "";
          if (!vehQuery) {
            if (urlMode === "encrypted") {
              return jsonResponse({ ok: false, error: "Invalid or unverified encrypted QR pass." }, 403);
            }
            vehQuery = rawParam.replace(/\s+/g, "").toUpperCase();
          }
          vehicle = await env.DB.prepare(
            "SELECT * FROM vehicles WHERE upper(vehicle_no) = ? LIMIT 1"
          ).bind(vehQuery).first();
        }
        if (!vehicle) return jsonResponse({ ok: false, error: `No NCRVS pass found.` }, 404);

        const owner = await env.DB.prepare(
          `SELECT u.id, u.username, u.full_name, u.role, u.designation, u.department, u.firm_id, f.firm_name, u.mobile, u.extra_data_json, u.is_active
           FROM users u LEFT JOIN firms f ON u.firm_id = f.id WHERE u.id = ?`
        ).bind(vehicle.user_id).first();

        let extra = {};
        try { extra = JSON.parse(owner?.extra_data_json || "{}"); } catch { extra = {}; }

        let allowed = ["rider_photo", "vehicle_photo", "full_name", "vehicle_no", "vehicle_type", "category", "dept", "pass_status", "inside_status"];
        try {
          if (cfg.digital_pass_fields_json) {
            const parsed = JSON.parse(cfg.digital_pass_fields_json);
            if (Array.isArray(parsed)) allowed = parsed;
          }
        } catch {}
        const allowSet = new Set(allowed);
        const aadMode = cfg.digital_pass_aadhaar || "HIDDEN";

        const openEntry = await env.DB.prepare(
          "SELECT id, gate_name, entry_time FROM gate_logs WHERE upper(vehicle_no) = ? AND movement_type = 'ENTRY' AND exit_time IS NULL ORDER BY id DESC LIMIT 1"
        ).bind((vehicle.vehicle_no || "").toUpperCase()).first();

        const rawAad = String(extra.aadhaar_no || "").replace(/\D/g, "");
        let aadhaarVal = "";
        if (rawAad && aadMode === "FULL") aadhaarVal = rawAad;
        else if (rawAad && aadMode === "MASKED") aadhaarVal = rawAad.length >= 4 ? `XXXX-XXXX-${rawAad.slice(-4)}` : "XXXX-XXXX";

        const { results: formFieldRows } = await env.DB.prepare(
          "SELECT field_key, label, field_type FROM form_fields ORDER BY sort_order ASC, id ASC"
        ).all();
        const fieldMetaMap = new Map();
        for (const ff of formFieldRows || []) {
          if (ff.field_key && !fieldMetaMap.has(ff.field_key)) {
            fieldMetaMap.set(ff.field_key, { label: ff.label || ff.field_key, field_type: ff.field_type || "text" });
          }
        }

        const handledKeys = new Set([
          "rider_photo", "vehicle_photo", "full_name", "vehicle_no", "vehicle_type",
          "category", "dept", "department", "firm_id", "designation", "mobile",
          "dl_no", "pass_status", "inside_status", "aadhaar_no", "password", "approver_id"
        ]);
        const extraFields = [];
        const extraPhotos = [];
        for (const key of allowed) {
          if (handledKeys.has(key) || String(key).startsWith("_")) continue;
          let val = extra[key];
          if (val === undefined || val === null || String(val).trim() === "") {
            if (key === "username") val = owner?.username;
            else if (key === "role") val = owner?.role;
            else if (key === "vehicle_model") val = vehicle.vehicle_model;
            else if (vehicle[key] !== undefined) val = vehicle[key];
          }
          if (val === undefined || val === null || String(val).trim() === "") continue;
          const strVal = String(val).trim();
          const meta = fieldMetaMap.get(key) || {};
          const label = meta.label || key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
          if (meta.field_type === "photo" || strVal.startsWith("data:image/")) {
            extraPhotos.push({ key, label, value: strVal });
          } else {
            extraFields.push({ key, label, value: strVal });
          }
        }

        const passData = {
          vehicle_no: allowSet.has("vehicle_no") ? vehicle.vehicle_no : "",
          pass_status: allowSet.has("pass_status") ? (vehicle.pass_status || "ACTIVE") : undefined,
          vehicle_type: allowSet.has("vehicle_type") ? (vehicle.vehicle_type || "2W") : undefined,
          vehicle_model: allowSet.has("vehicle_type") ? (vehicle.vehicle_model || "") : undefined,
          category: allowSet.has("category") ? (vehicle.category || extra.category || "") : undefined,
          dl_no: allowSet.has("dl_no") ? (vehicle.dl_no || extra.dl_no || "") : undefined,
          vehicle_photo: allowSet.has("vehicle_photo") ? (vehicle.vehicle_photo || extra.vehicle_photo || "") : undefined,
          full_name: allowSet.has("full_name") ? (owner?.full_name || "") : undefined,
          role: allowSet.has("full_name") ? (owner?.role || "") : undefined,
          designation: allowSet.has("designation") ? (owner?.designation || "") : undefined,
          dept: allowSet.has("dept") ? (owner?.firm_name || owner?.department || "") : undefined,
          mobile: allowSet.has("mobile") ? (owner?.mobile || "") : undefined,
          rider_photo: allowSet.has("rider_photo") ? (extra.rider_photo || "") : undefined,
          aadhaar_no: aadhaarVal || undefined,
          inside_status: allowSet.has("inside_status") ? (openEntry ? "INSIDE DEPOT" : "OUTSIDE") : undefined,
          entry_time: (allowSet.has("inside_status") && openEntry) ? openEntry.entry_time : undefined,
          extra_fields: extraFields.length ? extraFields : undefined,
          extra_photos: extraPhotos.length ? extraPhotos : undefined,
          user_active: owner ? Number(owner.is_active) === 1 : true
        };

        return jsonResponse({ ok: true, pass: passData });
      }

      // ==================== REPORTS & LOGS (GATE MOVEMENT + SYSTEM AUDIT) ====================
      if (path === "/api/reports/export-settings" && request.method === "GET") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const { results } = await env.DB.prepare(
          "SELECT key, value FROM app_settings WHERE key LIKE 'export_%'"
        ).all();
        const s = {};
        for (const r of results || []) s[r.key] = r.value;
        let selectedFields = [];
        try { selectedFields = JSON.parse(s.export_selected_fields || "[]"); } catch { selectedFields = []; }
        return jsonResponse({
          ok: true,
          settings: {
            export_include_user: s.export_include_user !== "0",
            export_include_datetime: s.export_include_datetime !== "0",
            export_filename_template: s.export_filename_template || "NCRVS_{report}_{date}_{time}",
            export_aadhaar_format: s.export_aadhaar_format || "masked",
            export_selected_fields: Array.isArray(selectedFields) ? selectedFields : []
          }
        });
      }

      if (path === "/api/stickers/policy" && request.method === "GET") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const { results } = await env.DB.prepare(
          "SELECT key, value FROM app_settings WHERE key IN ('sticker_policy_json', 'sticker_category_colors_json', 'digital_pass_fields_json', 'digital_pass_aadhaar', 'digital_pass_url_mode')"
        ).all();
        const s = {};
        for (const r of results || []) s[r.key] = r.value;
        let policy = null;
        let catColors = null;
        let digitalPassFields = null;
        try { if (s.sticker_policy_json) policy = JSON.parse(s.sticker_policy_json); } catch {}
        try { if (s.sticker_category_colors_json) catColors = JSON.parse(s.sticker_category_colors_json); } catch {}
        try { if (s.digital_pass_fields_json) digitalPassFields = JSON.parse(s.digital_pass_fields_json); } catch {}
        return jsonResponse({
          ok: true,
          policy,
          category_colors: catColors,
          digital_pass_fields: digitalPassFields,
          digital_pass_aadhaar: s.digital_pass_aadhaar || "HIDDEN",
          digital_pass_url_mode: s.digital_pass_url_mode || "encrypted"
        });
      }

      if (path === "/api/reports/gate-logs" && request.method === "GET") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        const canViewGate = isSuper || !!perms.view_gate_logs || !!perms.view_logs_reports || u.role === "SUPERVISOR" || u.role === "GUARD";
        if (!canViewGate) {
          return jsonResponse({ ok: false, error: "Gate logs permission required." }, 403);
        }

        const fromDate = String(url.searchParams.get("from") || "").trim();
        const toDate = String(url.searchParams.get("to") || "").trim();
        const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
        const mv = String(url.searchParams.get("movement_type") || "").trim().toUpperCase();

        let sql = "SELECT * FROM gate_logs";
        const where = [];
        const params = [];

        if (!isSuper && u.role !== "GUARD") {
          const fullUser = await env.DB.prepare("SELECT firm_id, department FROM users WHERE id = ?").bind(u.id).first();
          if (fullUser?.firm_id) {
            where.push("firm_id = ?");
            params.push(fullUser.firm_id);
          } else if (fullUser?.department) {
            where.push("lower(department) = lower(?)");
            params.push(fullUser.department);
          }
        }
        if (fromDate) {
          where.push("date(entry_time) >= date(?)");
          params.push(fromDate);
        }
        if (toDate) {
          where.push("date(entry_time) <= date(?)");
          params.push(toDate);
        }
        if (mv && mv !== "ALL") {
          where.push("movement_type = ?");
          params.push(mv);
        }
        if (q) {
          where.push("(lower(vehicle_no) LIKE ? OR lower(owner_name) LIKE ? OR lower(guard_name) LIKE ? OR lower(firm_name) LIKE ? OR lower(department) LIKE ?)");
          const like = `%${q}%`;
          params.push(like, like, like, like, like);
        }

        if (where.length) sql += " WHERE " + where.join(" AND ");
        sql += " ORDER BY id DESC LIMIT 500";

        const stmt = env.DB.prepare(sql);
        const { results } = params.length ? await stmt.bind(...params).all() : await stmt.all();
        return jsonResponse({ ok: true, logs: results || [] });
      }

      if (path === "/api/reports/directory" && request.method === "GET") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        const canViewGate = isSuper || !!perms.view_gate_logs || !!perms.view_logs_reports || u.role === "SUPERVISOR" || u.role === "GUARD";
        if (!canViewGate) {
          return jsonResponse({ ok: false, error: "Reports permission required." }, 403);
        }

        let sql = "SELECT u.id, u.username, u.full_name, u.role, u.designation, u.department, u.firm_id, f.firm_name, u.mobile, u.extra_data_json, u.is_active, u.created_at FROM users u LEFT JOIN firms f ON u.firm_id = f.id";
        const where = [];
        const params = [];

        if (!isSuper && u.role !== "GUARD") {
          const fullUser = await env.DB.prepare("SELECT firm_id, department FROM users WHERE id = ?").bind(u.id).first();
          if (fullUser?.firm_id) {
            where.push("u.firm_id = ?");
            params.push(fullUser.firm_id);
          } else if (fullUser?.department) {
            where.push("lower(u.department) = lower(?)");
            params.push(fullUser.department);
          }
        }
        if (where.length) sql += " WHERE " + where.join(" AND ");
        sql += " ORDER BY u.id DESC";

        const stmt = env.DB.prepare(sql);
        const { results: userRows } = params.length ? await stmt.bind(...params).all() : await stmt.all();
        const { results: vehRows } = await env.DB.prepare(
          "SELECT id, user_id, vehicle_no, vehicle_type, vehicle_model, category, dl_no, pass_status, is_primary, CASE WHEN vehicle_photo != '' THEN 1 ELSE 0 END as has_vehicle_photo, created_at FROM vehicles ORDER BY is_primary DESC, id ASC"
        ).all();

        const vehMap = {};
        for (const v of vehRows || []) {
          v.digital_token = await encodeCompactIdToken(v.id, secret);
          if (!vehMap[v.user_id]) vehMap[v.user_id] = [];
          vehMap[v.user_id].push(v);
        }

        const users = (userRows || []).map((row) => ({
          ...row,
          vehicles: vehMap[row.id] || []
        }));

        return jsonResponse({ ok: true, users });
      }

      if (path === "/api/reports/audit-logs" && request.method === "GET") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        if (!isSuper && !perms.view_audit_logs) {
          return jsonResponse({ ok: false, error: "System Audit Logs permission required." }, 403);
        }

        const fromDate = String(url.searchParams.get("from") || "").trim();
        const toDate = String(url.searchParams.get("to") || "").trim();
        const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
        const actionFilter = String(url.searchParams.get("action") || "").trim().toUpperCase();

        let sql = "SELECT * FROM audit_logs";
        const where = [];
        const params = [];
        if (fromDate) {
          where.push("date(created_at) >= date(?)");
          params.push(fromDate);
        }
        if (toDate) {
          where.push("date(created_at) <= date(?)");
          params.push(toDate);
        }
        if (actionFilter && actionFilter !== "ALL") {
          where.push("action = ?");
          params.push(actionFilter);
        }
        if (q) {
          where.push("(lower(actor_username) LIKE ? OR lower(action) LIKE ? OR lower(target) LIKE ? OR lower(details_json) LIKE ?)");
          const like = `%${q}%`;
          params.push(like, like, like, like);
        }
        if (where.length) sql += " WHERE " + where.join(" AND ");
        sql += " ORDER BY id DESC LIMIT 500";

        const stmt = env.DB.prepare(sql);
        const { results } = params.length ? await stmt.bind(...params).all() : await stmt.all();
        return jsonResponse({ ok: true, logs: results || [] });
      }

      // ==================== GATE CONTROL & QR SCANNER ====================
      if (path === "/api/gate/lookup" && request.method === "GET") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        const canGateScan = isSuper || !!perms.gate_scan || !!perms.view_gate_logs || u.role === "GUARD" || u.role === "SUPERVISOR";
        if (!canGateScan) {
          return jsonResponse({ ok: false, error: "Gate Control permission required." }, 403);
        }

        const rawInput = String(url.searchParams.get("q") || "").trim();
        if (!rawInput) return jsonResponse({ ok: false, error: "Please scan a QR code or enter a Vehicle Number." }, 400);

        const decoded = await decodeDigitalPassToken(rawInput, secret);
        let vehicle = null;
        if (decoded?.type === "id") {
          vehicle = await env.DB.prepare("SELECT * FROM vehicles WHERE id = ? LIMIT 1").bind(decoded.value).first();
        } else {
          let vehNo = decoded?.value || rawInput.toUpperCase();
          if (!decoded) {
            if (vehNo.startsWith("NCRVS:VEH:")) {
              const parts = vehNo.split(":");
              vehNo = (parts[2] || "").replace(/\s+/g, "").toUpperCase();
            } else {
              vehNo = vehNo.replace(/\s+/g, "").toUpperCase();
            }
          }
          vehicle = await env.DB.prepare(
            "SELECT * FROM vehicles WHERE upper(vehicle_no) = ? LIMIT 1"
          ).bind(vehNo).first();

          if (!vehicle && !decoded && !rawInput.toUpperCase().startsWith("NCRVS:VEH:")) {
            const cleanQ = rawInput.trim();
            const compactUpper = cleanQ.replace(/\s+/g, "").toUpperCase();
            const digitsOnly = cleanQ.replace(/\D/g, "");
            const textLike = `%${cleanQ.toLowerCase()}%`;
            const vehLike = `%${compactUpper}%`;
            const digitLike = digitsOnly.length >= 4 ? `%${digitsOnly}%` : "__no_digits__";

            const { results: matchedRows } = await env.DB.prepare(
              `SELECT v.*, u.username, u.full_name, u.role, u.designation, u.department, u.firm_id, f.firm_name, u.mobile, u.extra_data_json, u.is_active
               FROM vehicles v
               JOIN users u ON v.user_id = u.id
               LEFT JOIN firms f ON u.firm_id = f.id
               WHERE upper(v.vehicle_no) LIKE ?
                  OR lower(u.full_name) LIKE ?
                  OR lower(u.username) LIKE ?
                  OR (u.mobile != '' AND u.mobile LIKE ?)
                  OR (? != '__no_digits__' AND COALESCE(json_extract(u.extra_data_json, '$.aadhaar_no'), '') LIKE ?)
               ORDER BY v.id DESC
               LIMIT 15`
            )
              .bind(vehLike, textLike, textLike, digitLike, digitLike, digitLike)
              .all();

            if (!matchedRows || matchedRows.length === 0) {
              return jsonResponse({ ok: false, error: `No registered vehicle or user found for '${cleanQ}'.` }, 404);
            }
            if (matchedRows.length === 1) {
              vehicle = matchedRows[0];
            } else {
              const matches = matchedRows.map((r) => {
                let ex = {};
                try { ex = JSON.parse(r.extra_data_json || "{}"); } catch { ex = {}; }
                return {
                  vehicle_id: r.id,
                  vehicle_no: r.vehicle_no,
                  vehicle_type: r.vehicle_type || "2W",
                  vehicle_model: r.vehicle_model || "",
                  category: r.category || "",
                  pass_status: r.pass_status || "ACTIVE",
                  full_name: r.full_name || "Unknown",
                  username: r.username || "",
                  mobile: r.mobile || "",
                  dept: r.firm_name || r.department || "",
                  rider_photo: ex.rider_photo || ""
                };
              });
              return jsonResponse({ ok: true, multiple: true, query: cleanQ, matches });
            }
          }

          if (!vehicle) {
            return jsonResponse({ ok: false, error: `Vehicle ${vehNo} is not registered in NCRVS.` }, 404);
          }
        }
        if (!vehicle) {
          return jsonResponse({ ok: false, error: "Vehicle QR pass not found in NCRVS." }, 404);
        }

        const owner = await env.DB.prepare(
          `SELECT u.id, u.username, u.full_name, u.role, u.designation, u.department, u.firm_id, f.firm_name, u.mobile, u.extra_data_json, u.is_active
           FROM users u LEFT JOIN firms f ON u.firm_id = f.id WHERE u.id = ?`
        ).bind(vehicle.user_id).first();

        let extra = {};
        try { extra = JSON.parse(owner?.extra_data_json || "{}"); } catch { extra = {}; }

        const openEntry = await env.DB.prepare(
          "SELECT * FROM gate_logs WHERE upper(vehicle_no) = ? AND movement_type = 'ENTRY' AND exit_time IS NULL ORDER BY id DESC LIMIT 1"
        ).bind((vehicle.vehicle_no || "").toUpperCase()).first();

        return jsonResponse({
          ok: true,
          vehicle,
          owner: owner ? {
            id: owner.id,
            username: owner.username,
            full_name: owner.full_name,
            role: owner.role,
            designation: owner.designation,
            department: owner.department,
            firm_id: owner.firm_id,
            firm_name: owner.firm_name,
            mobile: owner.mobile,
            is_active: owner.is_active,
            rider_photo: extra.rider_photo || ""
          } : null,
          inside: !!openEntry,
          open_entry: openEntry || null
        });
      }

      if (path === "/api/gate/inside" && request.method === "GET") {
        await ensureGateLogExtensions(env.DB);
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        const canGateScan = isSuper || !!perms.gate_scan || !!perms.view_gate_logs || u.role === "GUARD" || u.role === "SUPERVISOR";
        if (!canGateScan) {
          return jsonResponse({ ok: false, error: "Gate Control permission required." }, 403);
        }

        const { results: insideRows } = await env.DB.prepare(
          "SELECT * FROM gate_logs WHERE movement_type = 'ENTRY' AND exit_time IS NULL ORDER BY id DESC LIMIT 100"
        ).all();

        const { results: recentRows } = await env.DB.prepare(
          "SELECT * FROM gate_logs ORDER BY id DESC LIMIT 25"
        ).all();

        return jsonResponse({ ok: true, inside: insideRows || [], recent: recentRows || [] });
      }

      if (path === "/api/gate/scan" && request.method === "POST") {
        await ensureGateLogExtensions(env.DB);
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        const canGateScan = isSuper || !!perms.gate_scan || u.role === "GUARD" || u.role === "SUPERVISOR";
        if (!canGateScan) {
          return jsonResponse({ ok: false, error: "Gate Scan permission required." }, 403);
        }

        const body = await request.json().catch(() => ({}));
        const vehNo = String(body.vehicle_no || "").replace(/\s+/g, "").toUpperCase();
        const action = String(body.action || "ENTRY").trim().toUpperCase();
        const gateName = String(body.gate_name || "Main Gate").trim();
        const safetyStatus = String(body.safety_status || "PASS").trim().toUpperCase();
        const safetyNotes = String(body.safety_notes || "").trim();

        if (!vehNo) return jsonResponse({ ok: false, error: "Vehicle Number is required." }, 400);
        if (!["ENTRY", "EXIT"].includes(action)) {
          return jsonResponse({ ok: false, error: "Action must be ENTRY or EXIT." }, 400);
        }

        const vehicle = await env.DB.prepare("SELECT * FROM vehicles WHERE upper(vehicle_no) = ? LIMIT 1").bind(vehNo).first();
        if (!vehicle) return jsonResponse({ ok: false, error: `Vehicle ${vehNo} not found.` }, 404);
        if (vehicle.pass_status !== "ACTIVE" && action === "ENTRY") {
          return jsonResponse({ ok: false, error: `Vehicle pass is ${vehicle.pass_status}. Entry blocked.` }, 403);
        }

        const owner = await env.DB.prepare(
          "SELECT u.*, f.firm_name FROM users u LEFT JOIN firms f ON u.firm_id = f.id WHERE u.id = ?"
        ).bind(vehicle.user_id).first();

        if (action === "ENTRY") {
          const openEntry = await env.DB.prepare(
            "SELECT id FROM gate_logs WHERE upper(vehicle_no) = ? AND movement_type = 'ENTRY' AND exit_time IS NULL LIMIT 1"
          ).bind(vehNo).first();
          if (openEntry) {
            return jsonResponse({ ok: false, error: `${vehNo} is already marked INSIDE Depot.` }, 409);
          }

          await env.DB.prepare(
            `INSERT INTO gate_logs
             (vehicle_no, vehicle_type, user_id, owner_name, category, department, firm_id, firm_name, movement_type, gate_name, guard_id, guard_name, safety_status, safety_notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ENTRY', ?, ?, ?, ?, ?)`
          )
            .bind(
              vehNo,
              vehicle.vehicle_type || "2W",
              owner?.id || null,
              owner?.full_name || "",
              vehicle.category || "",
              owner?.department || "",
              owner?.firm_id || null,
              owner?.firm_name || "",
              gateName,
              u.id,
              u.full_name || u.username,
              safetyStatus,
              safetyNotes
            )
            .run();

          return jsonResponse({ ok: true, movement_type: "ENTRY", message: `ENTRY recorded for ${vehNo} at ${gateName}.` }, 201);
        } else {
          const openEntry = await env.DB.prepare(
            "SELECT * FROM gate_logs WHERE upper(vehicle_no) = ? AND movement_type = 'ENTRY' AND exit_time IS NULL ORDER BY id DESC LIMIT 1"
          ).bind(vehNo).first();

          if (openEntry) {
            const entryMs = new Date((openEntry.entry_time || "").replace(" ", "T") + "Z").getTime();
            const durMin = isNaN(entryMs) ? 0 : Math.max(0, Math.round((Date.now() - entryMs) / 60000));
            const isOverstay = durMin > 720 ? 1 : 0; // >12h flagged as overstay
            const combinedNotes = [openEntry.safety_notes, safetyNotes ? `Exit: ${safetyNotes}` : ""].filter(Boolean).join(" | ");
            await env.DB.prepare(
              `UPDATE gate_logs
               SET movement_type = 'EXIT', exit_time = datetime('now'), duration_minutes = ?, is_overstay = ?, safety_notes = ?
               WHERE id = ?`
            )
              .bind(durMin, isOverstay, combinedNotes, openEntry.id)
              .run();
            return jsonResponse({ ok: true, movement_type: "EXIT", duration_minutes: durMin, message: `EXIT recorded for ${vehNo} (${durMin} min inside).` });
          } else {
            await env.DB.prepare(
              `INSERT INTO gate_logs
               (vehicle_no, vehicle_type, user_id, owner_name, category, department, firm_id, firm_name, movement_type, gate_name, guard_id, guard_name, safety_status, safety_notes, exit_time, duration_minutes)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'EXIT', ?, ?, ?, ?, ?, datetime('now'), 0)`
            )
              .bind(
                vehNo,
                vehicle.vehicle_type || "2W",
                owner?.id || null,
                owner?.full_name || "",
                vehicle.category || "",
                owner?.department || "",
                owner?.firm_id || null,
                owner?.firm_name || "",
                gateName,
                u.id,
                u.full_name || u.username,
                safetyStatus,
                safetyNotes
              )
              .run();
            return jsonResponse({ ok: true, movement_type: "EXIT", message: `EXIT recorded for ${vehNo} at ${gateName}.` }, 201);
          }
        }
      }

      // ==================== DYNAMIC GATE QR, RIDER SELF-SCAN & GPS GEOFENCE ====================
      if (path === "/api/gate/policy" && request.method === "GET") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const pol = await getGatePolicyMap(env.DB);
        return jsonResponse({
          ok: true,
          policy: {
            gps_enabled: pol.gps_enabled,
            gps_strict: pol.gps_strict,
            gps_require_coords: pol.gps_require_coords,
            gps_max_accuracy_m: pol.gps_max_accuracy_m,
            gate_lat: pol.gate_lat,
            gate_lng: pol.gate_lng,
            gate_configured: pol.gate_configured,
            gps_radius_m: pol.gps_radius_m,
            dynamic_qr_enabled: pol.dynamic_qr_enabled,
            dyn_interval_sec: pol.dyn_interval_sec,
            dyn_grace_steps: pol.dyn_grace_steps,
            dyn_qr_kiosk: pol.dyn_qr_kiosk,
            static_qr_enabled: pol.static_qr_enabled,
            anti_passback: pol.anti_passback,
            allow_rider_override: pol.allow_rider_override,
            scan_cooldown_sec: pol.scan_cooldown_sec,
            require_guard_verify: pol.require_guard_verify,
            default_scan_mode: pol.default_scan_mode
          }
        });
      }

      if (path === "/api/gate/rotate-secret" && request.method === "POST") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        await getOrCreateGateQrSecret(env.DB, "");
        return jsonResponse({ ok: true, message: "Dynamic Gate QR secret rotated! All older QR codes invalidated." });
      }

      if (path === "/api/gate/qr-token" && request.method === "GET") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        const canGate = isSuper || !!perms.gate_scan || !!perms.view_gate_logs || u.role === "GUARD" || u.role === "SUPERVISOR";
        if (!canGate) {
          return jsonResponse({ ok: false, error: "Gate Control permission required." }, 403);
        }
        const pol = await getGatePolicyMap(env.DB);
        const qrSecret = await getOrCreateGateQrSecret(env.DB, pol.gate_qr_secret);
        const intervalSec = pol.dyn_interval_sec;
        const step = Math.floor(Date.now() / (intervalSec * 1000));
        const sig = await computeGateHmacHex(qrSecret, `NCRVS-GATE|${step}`);
        const secLeft = intervalSec - (Math.floor(Date.now() / 1000) % intervalSec);
        return jsonResponse({
          ok: true,
          payload: `NCRVS-GATE-DYN|${step}|${sig}`,
          step,
          interval_sec: intervalSec,
          expires_in_sec: secLeft,
          dynamic_enabled: pol.dynamic_qr_enabled,
          static_enabled: pol.static_qr_enabled,
          kiosk_enabled: pol.dyn_qr_kiosk
        });
      }

      if (path === "/api/gate/verify-self-scan" && request.method === "POST") {
        await ensureGateLogExtensions(env.DB);
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        const canGateScan = isSuper || !!perms.gate_scan || u.role === "GUARD" || u.role === "SUPERVISOR";
        if (!canGateScan) {
          return jsonResponse({ ok: false, error: "Gate Scan permission required." }, 403);
        }
        const body = await request.json().catch(() => ({}));
        const logId = parseInt(body.log_id || "0", 10);
        const verdict = String(body.verdict || "").toUpperCase();
        if (!logId || !["OK", "FLAG"].includes(verdict)) {
          return jsonResponse({ ok: false, error: "log_id and verdict (OK or FLAG) required." }, 400);
        }
        const newFlag = verdict === "OK" ? "GUARD_PHOTO_OK" : "FLAGGED_BY_GUARD";
        const guardName = u.full_name || u.username;
        await env.DB.prepare(
          "UPDATE gate_logs SET verification_flag = ?, guard_id = ?, guard_name = ? WHERE id = ?"
        ).bind(newFlag, u.id, guardName, logId).run();
        return jsonResponse({ ok: true, log_id: logId, verification_flag: newFlag });
      }

      if (path === "/api/rider/me" && request.method === "GET") {
        await ensureGateLogExtensions(env.DB);
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        const { results: vehicles } = await env.DB.prepare(
          "SELECT * FROM vehicles WHERE user_id = ? ORDER BY is_primary DESC, id ASC"
        ).bind(u.id).all();
        const { results: openEntries } = await env.DB.prepare(
          "SELECT id, vehicle_no, entry_time, gate_name FROM gate_logs WHERE user_id = ? AND movement_type = 'ENTRY' AND exit_time IS NULL ORDER BY id DESC"
        ).bind(u.id).all();
        const openByVeh = {};
        for (const oe of openEntries || []) {
          const vn = String(oe.vehicle_no || "").toUpperCase();
          if (vn && !openByVeh[vn]) openByVeh[vn] = oe;
        }
        const vehList = (vehicles || []).map((v) => {
          const oe = openByVeh[String(v.vehicle_no || "").toUpperCase()] || null;
          return { ...v, inside: !!oe, open_entry: oe };
        });
        const { results: logs } = await env.DB.prepare(
          "SELECT id, vehicle_no, movement_type, gate_name, guard_name, entry_time, exit_time, duration_minutes, entry_source, gps_info, gps_distance_m, verification_flag FROM gate_logs WHERE user_id = ? ORDER BY id DESC LIMIT 15"
        ).bind(u.id).all();
        const pol = await getGatePolicyMap(env.DB);
        return jsonResponse({
          ok: true,
          user: { id: u.id, username: u.username, full_name: u.full_name, role: u.role, department: u.department, designation: u.designation },
          vehicles: vehList,
          logs: logs || [],
          policy: {
            gps_enabled: pol.gps_enabled,
            gps_strict: pol.gps_strict,
            gps_require_coords: pol.gps_require_coords,
            gps_max_accuracy_m: pol.gps_max_accuracy_m,
            gate_lat: pol.gate_lat,
            gate_lng: pol.gate_lng,
            gate_configured: pol.gate_configured,
            gps_radius_m: pol.gps_radius_m,
            dynamic_qr_enabled: pol.dynamic_qr_enabled,
            dyn_interval_sec: pol.dyn_interval_sec,
            static_qr_enabled: pol.static_qr_enabled,
            anti_passback: pol.anti_passback,
            allow_rider_override: pol.allow_rider_override,
            scan_cooldown_sec: pol.scan_cooldown_sec,
            default_scan_mode: pol.default_scan_mode
          }
        });
      }

      if (path === "/api/rider/self-scan" && request.method === "POST") {
        await ensureGateLogExtensions(env.DB);
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        const body = await request.json().catch(() => ({}));
        const qrCode = String(body.qr_code || "").trim();
        const requestedAction = String(body.action || "").trim().toUpperCase();
        const reqVehNo = String(body.vehicle_no || "").replace(/\s+/g, "").toUpperCase();
        const note = String(body.note || "").trim();

        const pol = await getGatePolicyMap(env.DB);
        let entrySource = "";
        let forcedAction = "";

        if (qrCode.startsWith("NCRVS-GATE-DYN|") || qrCode.startsWith("NCC-KANPUR-DYN|")) {
          if (!pol.dynamic_qr_enabled) {
            return jsonResponse({ ok: false, error: "Dynamic Gate QR is currently disabled by Admin." }, 403);
          }
          const parts = qrCode.split("|");
          const step = parseInt(parts[1] || "0", 10);
          const sig = String(parts[2] || "").trim().toUpperCase();
          const curStep = Math.floor(Date.now() / (pol.dyn_interval_sec * 1000));
          const qrSecret = await getOrCreateGateQrSecret(env.DB, pol.gate_qr_secret);
          const prefix = qrCode.startsWith("NCC-KANPUR-DYN|") ? "NCC-GATE|" : "NCRVS-GATE|";
          const expected = await computeGateHmacHex(qrSecret, `${prefix}${step}`);
          if (!sig || sig !== expected || Math.abs(curStep - step) > pol.dyn_grace_steps) {
            return jsonResponse({ ok: false, error: `Dynamic Gate QR expired or invalid! Please scan the fresh Gate screen QR (rotates every ${pol.dyn_interval_sec}s).` }, 403);
          }
          entrySource = "RIDER_SELF_DYNAMIC";
        } else if (["NCRVS-GATE-STATIC", "NCRVS-GATE-STATIC-IN", "NCRVS-GATE-STATIC-OUT", "NCC-KANPUR-STATIC-GATE", "NCC-KANPUR-STATIC-IN", "NCC-KANPUR-STATIC-OUT"].includes(qrCode.toUpperCase())) {
          if (!pol.static_qr_enabled) {
            return jsonResponse({ ok: false, error: "Static Gate Poster QR is disabled by Admin. Scan the Dynamic Gate screen QR." }, 403);
          }
          entrySource = "RIDER_SELF_POSTER";
          if (qrCode.toUpperCase().endsWith("-IN")) forcedAction = "ENTRY";
          if (qrCode.toUpperCase().endsWith("-OUT")) forcedAction = "EXIT";
        } else {
          return jsonResponse({ ok: false, error: "Invalid Gate QR! Scan the official Gate Cabin Dynamic QR or Gate Poster QR." }, 400);
        }

        const { results: userVehicles } = await env.DB.prepare(
          "SELECT * FROM vehicles WHERE user_id = ? ORDER BY is_primary DESC, id ASC"
        ).bind(u.id).all();
        if (!userVehicles || !userVehicles.length) {
          return jsonResponse({ ok: false, error: "No vehicle registered under your account." }, 404);
        }
        const vehicle = reqVehNo
          ? userVehicles.find((v) => String(v.vehicle_no || "").toUpperCase() === reqVehNo)
          : userVehicles[0];
        if (!vehicle) {
          return jsonResponse({ ok: false, error: `Vehicle ${reqVehNo} is not linked to your account.` }, 403);
        }
        const vehNo = String(vehicle.vehicle_no || "").toUpperCase();
        if (vehicle.pass_status !== "ACTIVE" && (forcedAction || requestedAction) === "ENTRY") {
          return jsonResponse({ ok: false, error: `Your vehicle pass is ${vehicle.pass_status}. Entry blocked.` }, 403);
        }

        let gpsInfo = "GPS Check Off";
        let gpsDistM = null;
        const hasCoords = typeof body.lat === "number" && typeof body.lng === "number" && !Number.isNaN(body.lat) && !Number.isNaN(body.lng);
        const gpsAcc = typeof body.accuracy === "number" && !Number.isNaN(body.accuracy) ? Math.round(body.accuracy) : null;
        if (pol.gps_enabled && pol.gate_configured) {
          if (!hasCoords) {
            if (pol.gps_strict || pol.gps_require_coords) {
              return jsonResponse({ ok: false, error: "GPS Location is required at the gate! Enable Location permission and retry." }, 403);
            }
            gpsInfo = "GPS Unavailable (Warned)";
          } else if (pol.gps_max_accuracy_m > 0 && gpsAcc !== null && gpsAcc > pol.gps_max_accuracy_m) {
            if (pol.gps_strict) {
              return jsonResponse({ ok: false, error: `GPS signal too weak (±${gpsAcc}m accuracy; Max allowed: ±${pol.gps_max_accuracy_m}m). Step closer to open sky & retry.` }, 403);
            }
            gpsDistM = Math.round(haversineMeters(body.lat, body.lng, pol.gate_lat, pol.gate_lng));
            gpsInfo = `${gpsDistM}m (±${gpsAcc}m Low Acc)`;
          } else {
            gpsDistM = Math.round(haversineMeters(body.lat, body.lng, pol.gate_lat, pol.gate_lng));
            if (gpsDistM > pol.gps_radius_m) {
              if (pol.gps_strict) {
                return jsonResponse({ ok: false, error: `Outside Gate Area! You are ${gpsDistM}m away (Allowed: ${pol.gps_radius_m}m).` }, 403);
              }
              gpsInfo = `${gpsDistM}m (Outside - Warned)`;
            } else {
              gpsInfo = `${gpsDistM}m from Gate (OK)`;
            }
          }
        } else if (hasCoords && pol.gate_configured) {
          gpsDistM = Math.round(haversineMeters(body.lat, body.lng, pol.gate_lat, pol.gate_lng));
          gpsInfo = `${gpsDistM}m (GPS Check Off)`;
        }

        if (pol.scan_cooldown_sec > 0) {
          const lastVehLog = await env.DB.prepare(
            "SELECT id, created_at, exit_time, entry_time FROM gate_logs WHERE upper(vehicle_no) = ? ORDER BY id DESC LIMIT 1"
          ).bind(vehNo).first();
          if (lastVehLog) {
            const refTimeStr = lastVehLog.exit_time || lastVehLog.entry_time || lastVehLog.created_at || "";
            const refMs = new Date(refTimeStr.replace(" ", "T") + "Z").getTime();
            if (!Number.isNaN(refMs)) {
              const elapsedSec = Math.floor((Date.now() - refMs) / 1000);
              if (elapsedSec >= 0 && elapsedSec < pol.scan_cooldown_sec) {
                const waitSec = pol.scan_cooldown_sec - elapsedSec;
                return jsonResponse({ ok: false, error: `Cooldown active! Please wait ${waitSec}s before scanning ${vehNo} again.` }, 429);
              }
            }
          }
        }

        const finalAction = forcedAction || requestedAction;
        if (!["ENTRY", "EXIT"].includes(finalAction)) {
          return jsonResponse({ ok: false, error: "Please select ENTRY or EXIT before scanning." }, 400);
        }

        const openEntry = await env.DB.prepare(
          "SELECT * FROM gate_logs WHERE upper(vehicle_no) = ? AND movement_type = 'ENTRY' AND exit_time IS NULL ORDER BY id DESC LIMIT 1"
        ).bind(vehNo).first();

        const effectiveOverride = !!body.override && pol.allow_rider_override;
        if (pol.anti_passback && !effectiveOverride) {
          if (finalAction === "ENTRY" && openEntry) {
            return jsonResponse({
              ok: false,
              anti_passback: true,
              allow_override: pol.allow_rider_override,
              current_state: "ENTRY",
              message: `${vehNo} is already marked INSIDE DEPOT. Duplicate entry blocked (select EXIT to leave).`
            }, 409);
          }
          if (finalAction === "EXIT" && !openEntry) {
            return jsonResponse({
              ok: false,
              anti_passback: true,
              allow_override: pol.allow_rider_override,
              current_state: "EXIT",
              message: `${vehNo} is already marked OUTSIDE DEPOT. Duplicate exit blocked (select ENTRY to enter).`
            }, 409);
          }
        }

        const ownerRow = await env.DB.prepare(
          "SELECT u.*, f.firm_name FROM users u LEFT JOIN firms f ON u.firm_id = f.id WHERE u.id = ?"
        ).bind(u.id).first();
        const verFlag = body.override ? "ANTI_PASSBACK_OVERRIDE" : "NORMAL";

        if (finalAction === "ENTRY") {
          const info = await env.DB.prepare(
            `INSERT INTO gate_logs
             (vehicle_no, vehicle_type, user_id, owner_name, category, department, firm_id, firm_name, movement_type, gate_name, guard_id, guard_name, safety_status, safety_notes, entry_source, gps_lat, gps_lng, gps_distance_m, gps_info, verification_flag)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ENTRY', 'Gate Self-Scan', ?, ?, 'PASS', ?, ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              vehNo,
              vehicle.vehicle_type || "2W",
              u.id,
              ownerRow?.full_name || u.full_name || "",
              vehicle.category || "",
              ownerRow?.department || "",
              ownerRow?.firm_id || null,
              ownerRow?.firm_name || "",
              u.id,
              `Self (${u.full_name || u.username})`,
              note,
              entrySource,
              hasCoords ? body.lat : null,
              hasCoords ? body.lng : null,
              gpsDistM,
              gpsInfo,
              verFlag
            )
            .run();
          return jsonResponse({
            ok: true,
            movement_type: "ENTRY",
            entry_source: entrySource,
            gps_info: gpsInfo,
            gps_distance_m: gpsDistM,
            log_id: info.meta?.last_row_id || null,
            message: `Self ENTRY recorded for ${vehNo} (${gpsInfo}).`
          }, 201);
        } else if (openEntry) {
          const entryMs = new Date((openEntry.entry_time || "").replace(" ", "T") + "Z").getTime();
          const durMin = isNaN(entryMs) ? 0 : Math.max(0, Math.round((Date.now() - entryMs) / 60000));
          const isOverstay = durMin > 720 ? 1 : 0;
          const combinedNotes = [openEntry.safety_notes, note ? `Exit: ${note}` : ""].filter(Boolean).join(" | ");
          await env.DB.prepare(
            `UPDATE gate_logs
             SET movement_type = 'EXIT', exit_time = datetime('now'), duration_minutes = ?, is_overstay = ?, safety_notes = ?,
                 entry_source = ?, gps_lat = ?, gps_lng = ?, gps_distance_m = ?, gps_info = ?, verification_flag = ?
             WHERE id = ?`
          )
            .bind(
              durMin,
              isOverstay,
              combinedNotes,
              entrySource,
              hasCoords ? body.lat : null,
              hasCoords ? body.lng : null,
              gpsDistM,
              gpsInfo,
              verFlag,
              openEntry.id
            )
            .run();
          return jsonResponse({
            ok: true,
            movement_type: "EXIT",
            entry_source: entrySource,
            gps_info: gpsInfo,
            gps_distance_m: gpsDistM,
            duration_minutes: durMin,
            log_id: openEntry.id,
            message: `Self EXIT recorded for ${vehNo} (${durMin} min inside • ${gpsInfo}).`
          });
        } else {
          const info = await env.DB.prepare(
            `INSERT INTO gate_logs
             (vehicle_no, vehicle_type, user_id, owner_name, category, department, firm_id, firm_name, movement_type, gate_name, guard_id, guard_name, safety_status, safety_notes, exit_time, duration_minutes, entry_source, gps_lat, gps_lng, gps_distance_m, gps_info, verification_flag)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'EXIT', 'Gate Self-Scan', ?, ?, 'PASS', ?, datetime('now'), 0, ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              vehNo,
              vehicle.vehicle_type || "2W",
              u.id,
              ownerRow?.full_name || u.full_name || "",
              vehicle.category || "",
              ownerRow?.department || "",
              ownerRow?.firm_id || null,
              ownerRow?.firm_name || "",
              u.id,
              `Self (${u.full_name || u.username})`,
              note,
              entrySource,
              hasCoords ? body.lat : null,
              hasCoords ? body.lng : null,
              gpsDistM,
              gpsInfo,
              verFlag
            )
            .run();
          return jsonResponse({
            ok: true,
            movement_type: "EXIT",
            entry_source: entrySource,
            gps_info: gpsInfo,
            gps_distance_m: gpsDistM,
            log_id: info.meta?.last_row_id || null,
            message: `Self EXIT recorded for ${vehNo} (${gpsInfo}).`
          }, 201);
        }
      }

      // ==================== ADMIN: FIRMS / CONTRACTORS ====================
      if (path === "/api/admin/firms" && request.method === "GET") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const { results } = await env.DB.prepare(
          "SELECT f.*, (SELECT COUNT(*) FROM users u WHERE u.firm_id = f.id) as user_count FROM firms f ORDER BY f.firm_name ASC"
        ).all();
        return jsonResponse({ ok: true, firms: results || [] });
      }

      if (path === "/api/admin/firms" && request.method === "POST") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const body = await request.json().catch(() => ({}));
        const firmName = String(body.firm_name || "").trim();
        const section = String(body.section || "").trim();
        const contractNo = String(body.contract_no || "").trim();
        if (!firmName) return jsonResponse({ ok: false, error: "Firm Name is required." }, 400);

        const dup = await env.DB.prepare("SELECT id FROM firms WHERE lower(firm_name) = ?").bind(firmName.toLowerCase()).first();
        if (dup) return jsonResponse({ ok: false, error: `Firm '${firmName}' already exists.` }, 409);

        const info = await env.DB.prepare(
          "INSERT INTO firms (firm_name, section, contract_no, is_active) VALUES (?, ?, ?, 1)"
        )
          .bind(firmName, section, contractNo)
          .run();
        return jsonResponse({ ok: true, id: info.meta?.last_row_id }, 201);
      }

      const firmIdMatch = path.match(/^\/api\/admin\/firms\/(\d+)$/);
      if (firmIdMatch && request.method === "PUT") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const firmId = Number(firmIdMatch[1]);
        const body = await request.json().catch(() => ({}));
        const firmName = String(body.firm_name || "").trim();
        const section = String(body.section || "").trim();
        const contractNo = String(body.contract_no || "").trim();
        const isActive = body.is_active === false ? 0 : 1;
        if (!firmName) return jsonResponse({ ok: false, error: "Firm Name is required." }, 400);
        await env.DB.prepare("UPDATE firms SET firm_name = ?, section = ?, contract_no = ?, is_active = ? WHERE id = ?")
          .bind(firmName, section, contractNo, isActive, firmId)
          .run();
        return jsonResponse({ ok: true });
      }

      if (firmIdMatch && request.method === "DELETE") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const firmId = Number(firmIdMatch[1]);
        await env.DB.prepare("UPDATE users SET firm_id = NULL WHERE firm_id = ?").bind(firmId).run();
        await env.DB.prepare("DELETE FROM firms WHERE id = ?").bind(firmId).run();
        return jsonResponse({ ok: true });
      }

      if (path === "/api/master-lists" && request.method === "GET") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const { master_lists, master_taxonomy } = await getMasterData(env.DB);
        return jsonResponse({ ok: true, master_lists, master_taxonomy });
      }

      if (path === "/api/admin/master-lists" && request.method === "PUT") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const body = await request.json().catch(() => ({}));
        if (body.master_taxonomy && Array.isArray(body.master_taxonomy.nodes)) {
          await env.DB.prepare(
            "INSERT INTO app_settings (key, value, updated_at) VALUES ('master_taxonomy_json', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
          ).bind(JSON.stringify(body.master_taxonomy)).run();
          if (Array.isArray(body.master_taxonomy.vehicle_types)) {
            const cleanVt = [...new Set(body.master_taxonomy.vehicle_types.map((x) => String(x || "").trim()).filter(Boolean))];
            await env.DB.prepare(
              "INSERT INTO app_settings (key, value, updated_at) VALUES ('master_vehicle_types_json', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
            ).bind(JSON.stringify(cleanVt)).run();
          }
        }
        const keyMap = {
          categories: "master_categories_json",
          departments: "master_departments_json",
          designations: "master_designations_json",
          vehicle_types: "master_vehicle_types_json"
        };
        for (const [prop, dbKey] of Object.entries(keyMap)) {
          if (Array.isArray(body[prop])) {
            const clean = [...new Set(body[prop].map((x) => String(x || "").trim()).filter(Boolean))];
            await env.DB.prepare(
              "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
            ).bind(dbKey, JSON.stringify(clean)).run();
          }
        }
        if (body.rename && body.rename.list_type && body.rename.from && body.rename.to && body.rename.from !== body.rename.to) {
          const fromVal = String(body.rename.from).trim();
          const toVal = String(body.rename.to).trim();
          if (body.rename.list_type === "categories") {
            await env.DB.prepare("UPDATE vehicles SET category = ? WHERE category = ?").bind(toVal, fromVal).run();
            await env.DB.prepare("UPDATE gate_logs SET category = ? WHERE category = ?").bind(toVal, fromVal).run();
          } else if (body.rename.list_type === "departments") {
            await env.DB.prepare("UPDATE users SET department = ? WHERE department = ?").bind(toVal, fromVal).run();
            await env.DB.prepare("UPDATE gate_logs SET department = ? WHERE department = ?").bind(toVal, fromVal).run();
          } else if (body.rename.list_type === "designations") {
            await env.DB.prepare("UPDATE users SET designation = ? WHERE designation = ?").bind(toVal, fromVal).run();
          } else if (body.rename.list_type === "vehicle_types") {
            await env.DB.prepare("UPDATE vehicles SET vehicle_type = ? WHERE vehicle_type = ?").bind(toVal, fromVal).run();
            await env.DB.prepare("UPDATE gate_logs SET vehicle_type = ? WHERE vehicle_type = ?").bind(toVal, fromVal).run();
          }
        }
        const { master_lists, master_taxonomy } = await getMasterData(env.DB);
        return jsonResponse({ ok: true, master_lists, master_taxonomy });
      }

      if (path === "/api/admin/master-lists/learn" && request.method === "POST") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const body = await request.json().catch(() => ({}));
        const listType = String(body.list_type || "");
        const value = String(body.value || "").trim();
        const keyMap = {
          categories: "master_categories_json",
          departments: "master_departments_json",
          designations: "master_designations_json",
          vehicle_types: "master_vehicle_types_json"
        };
        if (!keyMap[listType] || !value || /^other$/i.test(value)) {
          return jsonResponse({ ok: false, error: "Valid list_type and value required." }, 400);
        }
        const cur = await getMasterLists(env.DB);
        const arr = cur[listType] || [];
        if (!arr.some((x) => x.toLowerCase() === value.toLowerCase())) {
          arr.push(value);
          await env.DB.prepare(
            "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
          ).bind(keyMap[listType], JSON.stringify(arr)).run();
        }
        const master_lists = await getMasterLists(env.DB);
        return jsonResponse({ ok: true, master_lists });
      }

      if (path === "/api/admin/settings" && request.method === "GET") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const { results } = await env.DB.prepare("SELECT key, value FROM app_settings").all();
        const settings = {};
        for (const r of results || []) settings[r.key] = r.value;
        return jsonResponse({ ok: true, settings });
      }

      if (path === "/api/admin/settings" && request.method === "PUT") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const body = await request.json().catch(() => ({}));
        for (const [k, v] of Object.entries(body)) {
          await env.DB.prepare(
            "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
          )
            .bind(String(k), String(v))
            .run();
        }
        return jsonResponse({ ok: true });
      }

      if (path === "/api/auth/login" && request.method === "POST") {
        await ensureSuperAdmin(env);
        const body = await request.json().catch(() => ({}));
        const rawInput = String(body.username || "").trim();
        const username = rawInput.toLowerCase();
        const mobileLookup = rawInput.replace(/\D/g, "");
        const password = String(body.password || "");

        if (!username || !password) {
          return jsonResponse({ ok: false, error: "Username / Mobile and password are required." }, 400);
        }

        const user = await env.DB.prepare(
          "SELECT id, username, password_hash, full_name, role, designation, department, permissions_json, is_active, must_change_password FROM users WHERE lower(username) = ? OR (mobile != '' AND mobile = ?) LIMIT 1"
        )
          .bind(username, mobileLookup || "__none__")
          .first();

        if (!user) {
          return jsonResponse({ ok: false, error: "Invalid username or password." }, 401);
        }
        if (!user.is_active) {
          return jsonResponse({ ok: false, error: "Your account is currently disabled. Contact Super Admin." }, 403);
        }

        const inputHash = await hashPassword(password);
        if (inputHash !== user.password_hash) {
          await logAudit(env, user.id, user.username, "LOGIN_FAILED", "AUTH", { reason: "Invalid password" });
          return jsonResponse({ ok: false, error: "Invalid username or password." }, 401);
        }

        let permissions = {};
        try { permissions = JSON.parse(user.permissions_json || "{}"); } catch { permissions = {}; }

        const token = await signToken(
          { sub: user.id, username: user.username, role: user.role, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 },
          secret
        );

        await env.DB.prepare(
          "INSERT INTO audit_logs (actor_id, actor_username, action, target, details_json) VALUES (?, ?, ?, ?, ?)"
        )
          .bind(user.id, user.username, "LOGIN", "AUTH", JSON.stringify({ role: user.role }))
          .run();

        return jsonResponse({
          ok: true,
          token,
          user: {
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            role: user.role,
            designation: user.designation,
            department: user.department,
            must_change_password: Boolean(user.must_change_password),
            permissions
          }
        });
      }

      if (path === "/api/auth/me" && request.method === "GET") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const user = auth.user;
        let permissions = {};
        try { permissions = JSON.parse(user.permissions_json || "{}"); } catch { permissions = {}; }
        return jsonResponse({
          ok: true,
          user: {
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            role: user.role,
            designation: user.designation,
            department: user.department,
            must_change_password: Boolean(user.must_change_password),
            permissions
          }
        });
      }

      if (path === "/api/auth/change-password" && request.method === "POST") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const body = await request.json().catch(() => ({}));
        const newPass = String(body.new_password || "").trim();
        if (newPass.length < 4) {
          return jsonResponse({ ok: false, error: "New password must be at least 4 characters." }, 400);
        }
        const newHash = await hashPassword(newPass);
        await env.DB.prepare(
          "UPDATE users SET password_hash = ?, admin_plain_pass = ?, must_change_password = 0, updated_at = datetime('now') WHERE id = ?"
        )
          .bind(newHash, newPass, auth.user.id)
          .run();
        await logAudit(env, auth.user.id, auth.user.username, "CHANGE_PASSWORD", auth.user.username, { self: true });
        return jsonResponse({ ok: true });
      }

      if (path === "/api/auth/self-register" && request.method === "POST") {
        const enabledRow = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'self_reg_enabled'").first();
        if (enabledRow && enabledRow.value === "0") {
          return jsonResponse({ ok: false, error: "Self-Registration is currently disabled by Super Admin." }, 403);
        }

        const body = await request.json().catch(() => ({}));
        const data = body.data && typeof body.data === "object" ? body.data : body;
        const fullName = String(data.full_name || "").trim();
        const vehicleNo = String(data.vehicle_no || "").replace(/\s+/g, "").toUpperCase();
        const vehicleType = String(data.vehicle_type || "2W").trim();
        const mobile = String(data.mobile || "").replace(/\D/g, "");
        const department = String(data.department || "").trim();
        const designation = String(data.designation || "").trim();
        const rawSup = data.approver_id || body.supervisor_id;
        const supervisorId = (rawSup && rawSup !== "ADMIN" && !isNaN(Number(rawSup))) ? Number(rawSup) : null;
        let firmId = data.firm_id ? Number(data.firm_id) : null;
        if (!firmId && department) {
          const firmMatch = await env.DB.prepare("SELECT id FROM firms WHERE lower(firm_name) = ?").bind(department.toLowerCase()).first();
          if (firmMatch) firmId = firmMatch.id;
        }
        const rawPass = String(data.password || "").trim();
        const isDefaultPass = !rawPass;
        const password = rawPass || (mobile.length >= 4 ? mobile.slice(-4) : "1234");

        if (!fullName || !vehicleNo) {
          return jsonResponse(
            { ok: false, error: "Please fill required Name and Vehicle Number." },
            400
          );
        }

        const existingPending = await env.DB.prepare(
          "SELECT request_code FROM self_registration_requests WHERE vehicle_no = ? AND status = 'PENDING'"
        )
          .bind(vehicleNo)
          .first();

        if (existingPending) {
          return jsonResponse(
            { ok: false, error: `A pending request (${existingPending.request_code}) already exists for vehicle ${vehicleNo}.` },
            409
          );
        }

        const aadhaarNo = String(data.aadhaar_no || "").replace(/\D/g, "");
        if (mobile) {
          const dupMobUser = await env.DB.prepare("SELECT id, full_name FROM users WHERE mobile = ? LIMIT 1").bind(mobile).first();
          if (dupMobUser) {
            return jsonResponse({ ok: false, error: `Mobile number '${mobile}' is already registered.` }, 409);
          }
          const dupMobReq = await env.DB.prepare("SELECT request_code FROM self_registration_requests WHERE mobile = ? AND status = 'PENDING' LIMIT 1").bind(mobile).first();
          if (dupMobReq) {
            return jsonResponse({ ok: false, error: `A pending request (${dupMobReq.request_code}) already exists for mobile ${mobile}.` }, 409);
          }
        }
        if (aadhaarNo) {
          const dupAadUser = await env.DB.prepare("SELECT id FROM users WHERE json_extract(extra_data_json, '$.aadhaar_no') = ? LIMIT 1").bind(aadhaarNo).first();
          if (dupAadUser) {
            return jsonResponse({ ok: false, error: `Aadhaar number is already registered with another user.` }, 409);
          }
          const dupAadReq = await env.DB.prepare("SELECT request_code FROM self_registration_requests WHERE status = 'PENDING' AND json_extract(extra_data_json, '$.aadhaar_no') = ? LIMIT 1").bind(aadhaarNo).first();
          if (dupAadReq) {
            return jsonResponse({ ok: false, error: `A pending request (${dupAadReq.request_code}) already exists for this Aadhaar number.` }, 409);
          }
        }

        const coreKeys = new Set(["full_name", "mobile", "vehicle_no", "vehicle_type", "department", "designation", "password"]);
        const extraData = {};
        for (const [k, v] of Object.entries(data)) {
          if (!coreKeys.has(k) && v !== undefined && v !== null && String(v).trim() !== "") {
            extraData[k] = k === "aadhaar_no" ? aadhaarNo : String(v).trim();
          }
        }
        if (isDefaultPass) extraData._must_change_password = 1;

        const countRow = await env.DB.prepare("SELECT COUNT(*) as cnt FROM self_registration_requests").first();
        const nextNum = (countRow?.cnt || 0) + 1;
        const requestCode = `REQ-${String(nextNum).padStart(4, "0")}`;
        const passwordHash = await hashPassword(password);

        await env.DB.prepare(
          `INSERT INTO self_registration_requests
           (request_code, full_name, vehicle_no, vehicle_type, mobile, department, designation, supervisor_id, firm_id, password_hash, extra_data_json, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
        )
          .bind(requestCode, fullName, vehicleNo, vehicleType, mobile, department, designation, supervisorId, firmId, passwordHash, JSON.stringify(extraData))
          .run();

        return jsonResponse({
          ok: true,
          request_code: requestCode,
          message: `Registration request ${requestCode} submitted for ${vehicleNo}. Pending Super Admin / Supervisor approval.`
        }, 201);
      }

      if (path === "/api/auth/self-register/status" && request.method === "GET") {
        const q = String(url.searchParams.get("q") || "").replace(/\s+/g, "").toUpperCase();
        if (!q) return jsonResponse({ ok: false, error: "Enter Request ID or Vehicle Number." }, 400);
        const row = await env.DB.prepare(
          `SELECT request_code, full_name, vehicle_no, vehicle_type, status, remarks, created_at, reviewed_at
           FROM self_registration_requests
           WHERE upper(request_code) = ? OR upper(vehicle_no) = ?
           ORDER BY id DESC LIMIT 1`
        )
          .bind(q, q)
          .first();
        if (!row) return jsonResponse({ ok: false, error: "No registration request found for that ID or Vehicle Number." }, 404);
        return jsonResponse({ ok: true, request: row });
      }

      // ==================== APPROVALS QUEUE (SUPER ADMIN & PROMOTED APPROVERS) ====================
      if (path === "/api/approvals" && request.method === "GET") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN";
        const canApprove = isSuper || u.role === "SUPERVISOR" || !!perms.approve_requests;
        if (!canApprove) {
          return jsonResponse({ ok: false, error: "Approval permission required." }, 403);
        }

        const statusFilter = String(url.searchParams.get("status") || "").trim().toUpperCase();
        let sql = `
          SELECT r.*, sup.full_name as approver_name, sup.designation as approver_designation, f.firm_name as linked_firm_name
          FROM self_registration_requests r
          LEFT JOIN users sup ON r.supervisor_id = sup.id
          LEFT JOIN firms f ON r.firm_id = f.id
        `;
        const params = [];
        const where = [];
        if (statusFilter && statusFilter !== "ALL") {
          where.push("r.status = ?");
          params.push(statusFilter);
        }
        if (!isSuper) {
          const fullUser = await env.DB.prepare("SELECT firm_id, department FROM users WHERE id = ?").bind(u.id).first();
          const scopeConds = ["r.supervisor_id = ?"];
          params.push(u.id);
          if (fullUser?.firm_id) {
            scopeConds.push("r.firm_id = ?");
            params.push(fullUser.firm_id);
          } else if (fullUser?.department) {
            scopeConds.push("lower(r.department) = lower(?)");
            params.push(fullUser.department);
          }
          where.push(`(${scopeConds.join(" OR ")})`);
        }
        if (where.length) sql += " WHERE " + where.join(" AND ");
        sql += " ORDER BY CASE r.status WHEN 'PENDING' THEN 0 ELSE 1 END, r.id DESC";

        const stmt = env.DB.prepare(sql);
        const { results } = params.length ? await stmt.bind(...params).all() : await stmt.all();
        return jsonResponse({ ok: true, requests: results || [] });
      }

      const reviewMatch = path.match(/^\/api\/approvals\/(\d+)\/review$/);
      if (reviewMatch && request.method === "POST") {
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN";
        if (!isSuper && u.role !== "SUPERVISOR" && !perms.approve_requests) {
          return jsonResponse({ ok: false, error: "Approval permission required." }, 403);
        }

        const reqId = Number(reviewMatch[1]);
        const reqRow = await env.DB.prepare("SELECT * FROM self_registration_requests WHERE id = ?").bind(reqId).first();
        if (!reqRow) return jsonResponse({ ok: false, error: "Request not found." }, 404);
        if (reqRow.status !== "PENDING") {
          return jsonResponse({ ok: false, error: `Request is already ${reqRow.status}.` }, 400);
        }

        const body = await request.json().catch(() => ({}));
        const action = String(body.action || "").trim().toUpperCase();
        const remarks = String(body.remarks || "").trim();
        if (!["APPROVE", "REJECT"].includes(action)) {
          return jsonResponse({ ok: false, error: "Action must be APPROVE or REJECT." }, 400);
        }

        const nextStatus = action === "APPROVE" ? "APPROVED" : "REJECTED";
        await env.DB.prepare(
          "UPDATE self_registration_requests SET status = ?, remarks = ?, reviewed_at = datetime('now'), reviewed_by = ? WHERE id = ?"
        )
          .bind(nextStatus, remarks, u.id, reqId)
          .run();

        if (action === "APPROVE") {
          let extra = {};
          try { extra = JSON.parse(reqRow.extra_data_json || "{}"); } catch { extra = {}; }
          const mustChangePass = extra._must_change_password ? 1 : 0;
          if ("_must_change_password" in extra) delete extra._must_change_password;
          const vehNo = String(reqRow.vehicle_no || "").replace(/\s+/g, "").toUpperCase();
          const mobNo = String(reqRow.mobile || "").replace(/\D/g, "");
          const username = mobNo || (vehNo ? vehNo.toLowerCase() : `user_${reqId}`);

          let userRow = await env.DB.prepare("SELECT id FROM users WHERE lower(username) = ?").bind(username).first();
          let userId = userRow?.id;
          if (!userId) {
            const roleRow = await env.DB.prepare("SELECT default_permissions_json FROM roles WHERE role_key = 'RIDER'").first();
            const info = await env.DB.prepare(
              `INSERT INTO users (username, password_hash, full_name, role, designation, department, firm_id, mobile, permissions_json, extra_data_json, must_change_password, is_active, created_by)
               VALUES (?, ?, ?, 'RIDER', ?, ?, ?, ?, ?, ?, ?, 1, ?)`
            )
              .bind(
                username,
                reqRow.password_hash,
                reqRow.full_name,
                reqRow.designation || "",
                reqRow.department || "",
                reqRow.firm_id || null,
                reqRow.mobile || "",
                roleRow?.default_permissions_json || "{}",
                JSON.stringify(extra),
                mustChangePass,
                u.id
              )
              .run();
            userId = info.meta?.last_row_id;
          }

          if (vehNo && userId) {
            const dupVeh = await env.DB.prepare("SELECT id FROM vehicles WHERE vehicle_no = ?").bind(vehNo).first();
            if (!dupVeh) {
              await env.DB.prepare(
                `INSERT INTO vehicles (user_id, vehicle_no, vehicle_type, category, vehicle_photo, pass_status, is_primary)
                 VALUES (?, ?, ?, ?, ?, 'ACTIVE', 1)`
              )
                .bind(userId, vehNo, reqRow.vehicle_type || "2W", extra.category || "", String(extra.vehicle_photo || "").trim())
                .run();
            }
          }
        }

        await env.DB.prepare(
          "INSERT INTO audit_logs (actor_id, actor_username, action, target, details_json) VALUES (?, ?, ?, ?, ?)"
        )
          .bind(u.id, u.username, `${action}_REQUEST`, reqRow.request_code, JSON.stringify({ vehicle_no: reqRow.vehicle_no, remarks }))
          .run();

        return jsonResponse({ ok: true, status: nextStatus });
      }

      // ==================== ADMIN: ROLES (USER TYPES) ====================
      if (path === "/api/admin/roles" && request.method === "GET") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;

        const { results } = await env.DB.prepare(`
          SELECT r.*,
            (SELECT COUNT(*) FROM users u WHERE u.role = r.role_key) as user_count,
            (SELECT COUNT(*) FROM form_fields f WHERE f.role_key = r.role_key) as field_count
          FROM roles r
          ORDER BY CASE r.role_key WHEN 'SUPER_ADMIN' THEN 0 WHEN 'GUARD' THEN 1 WHEN 'RIDER' THEN 2 WHEN 'SUPERVISOR' THEN 3 ELSE 4 END, r.id ASC
        `).all();
        return jsonResponse({ ok: true, roles: results || [] });
      }

      if (path === "/api/admin/roles" && request.method === "POST") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;

        const body = await request.json().catch(() => ({}));
        const roleName = String(body.role_name || "").trim();
        const rawKey = String(body.role_key || roleName).trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
        const description = String(body.description || "").trim();

        if (!roleName || !rawKey) {
          return jsonResponse({ ok: false, error: "User Type Name is required." }, 400);
        }

        const dup = await env.DB.prepare("SELECT id FROM roles WHERE role_key = ?").bind(rawKey).first();
        if (dup) {
          return jsonResponse({ ok: false, error: `User Type '${rawKey}' already exists.` }, 409);
        }

        await env.DB.prepare(
          "INSERT INTO roles (role_key, role_name, description, default_permissions_json) VALUES (?, ?, ?, ?)"
        )
          .bind(rawKey, roleName, description, JSON.stringify({}))
          .run();

        const starterFields = [
          ["full_name", "Full Name", "text", "Enter full name", "[]", 1, 1],
          ["mobile", "Mobile Number", "tel", "10-digit mobile number", "[]", 1, 2],
          ["designation", "Designation", "text", "Enter designation", "[]", 0, 3],
          ["aadhaar_no", "Aadhaar Number", "aadhaar", "12-digit Aadhaar number", "[]", 0, 4],
          ["department", "Department / Section", "text", "e.g. C&W / Electrical", "[]", 0, 5],
          ["username", "Login Username", "text", "Auto from mobile if blank", "[]", 0, 6],
          ["password", "Login Password", "password", "Minimum 4 characters", "[]", 1, 7]
        ];
        for (const [fKey, fLabel, fType, fPh, fOpts, fReq, fSort] of starterFields) {
          await env.DB.prepare(
            "INSERT OR IGNORE INTO form_fields (role_key, field_key, label, field_type, placeholder, options_json, is_required, is_enabled, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)"
          )
            .bind(rawKey, fKey, fLabel, fType, fPh, fOpts, fReq, fSort)
            .run();
        }

        return jsonResponse({ ok: true, role: { role_key: rawKey, role_name: roleName, description } }, 201);
      }

      const roleMatch = path.match(/^\/api\/admin\/roles\/([A-Za-z0-9_]+)$/);
      if (roleMatch && request.method === "PUT") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const roleKey = roleMatch[1].toUpperCase();
        const body = await request.json().catch(() => ({}));
        const existingRole = await env.DB.prepare("SELECT * FROM roles WHERE role_key = ?").bind(roleKey).first();
        if (!existingRole) return jsonResponse({ ok: false, error: "Role not found." }, 404);

        const roleName = body.role_name !== undefined ? String(body.role_name).trim() : existingRole.role_name;
        const description = body.description !== undefined ? String(body.description).trim() : existingRole.description;
        const permsJson = body.default_permissions !== undefined ? JSON.stringify(body.default_permissions) : existingRole.default_permissions_json;
        if (!roleName) return jsonResponse({ ok: false, error: "Role name is required." }, 400);

        await env.DB.prepare("UPDATE roles SET role_name = ?, description = ?, default_permissions_json = ? WHERE role_key = ?")
          .bind(roleName, description, permsJson, roleKey)
          .run();

        if (body.apply_to_existing && body.default_permissions !== undefined && roleKey !== "SUPER_ADMIN") {
          await env.DB.prepare("UPDATE users SET permissions_json = ?, updated_at = datetime('now') WHERE role = ?")
            .bind(permsJson, roleKey)
            .run();
        }
        return jsonResponse({ ok: true });
      }

      if (roleMatch && request.method === "DELETE") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const roleKey = roleMatch[1].toUpperCase();
        if (roleKey === "SUPER_ADMIN") {
          return jsonResponse({ ok: false, error: "Cannot delete SUPER_ADMIN role." }, 400);
        }
        const userCheck = await env.DB.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = ?").bind(roleKey).first();
        if ((userCheck?.cnt || 0) > 0) {
          return jsonResponse({ ok: false, error: `Cannot delete '${roleKey}' because ${userCheck.cnt} user(s) exist under it.` }, 409);
        }
        await env.DB.prepare("DELETE FROM form_fields WHERE role_key = ?").bind(roleKey).run();
        await env.DB.prepare("DELETE FROM roles WHERE role_key = ?").bind(roleKey).run();
        return jsonResponse({ ok: true });
      }

      // ==================== ADMIN: FORM FIELDS BUILDER ====================
      const fieldsMatch = path.match(/^\/api\/admin\/roles\/([A-Za-z0-9_]+)\/fields$/);
      if (fieldsMatch && request.method === "GET") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const roleKey = fieldsMatch[1].toUpperCase();
        const { results } = await env.DB.prepare(
          "SELECT * FROM form_fields WHERE role_key = ? ORDER BY sort_order ASC, id ASC"
        )
          .bind(roleKey)
          .all();
        return jsonResponse({ ok: true, fields: results || [] });
      }

      if (fieldsMatch && request.method === "POST") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const roleKey = fieldsMatch[1].toUpperCase();
        const body = await request.json().catch(() => ({}));
        const label = String(body.label || "").trim();
        const fieldType = String(body.field_type || "text").trim().toLowerCase();
        const placeholder = String(body.placeholder || "").trim();
        const isRequired = body.is_required ? 1 : 0;
        const isEnabled = body.is_enabled === false ? 0 : 1;
        const optionsArr = Array.isArray(body.options)
          ? body.options
          : String(body.options || "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
        const rulesJson = body.rules && typeof body.rules === "object" ? JSON.stringify(body.rules) : "{}";

        if (!label) return jsonResponse({ ok: false, error: "Field Label is required." }, 400);

        let fieldKey = slugKey(body.field_key || label);
        if (!fieldKey) fieldKey = `field_${Date.now()}`;

        const dup = await env.DB.prepare("SELECT id FROM form_fields WHERE role_key = ? AND field_key = ?")
          .bind(roleKey, fieldKey)
          .first();
        if (dup) {
          fieldKey = `${fieldKey}_${Math.floor(Math.random() * 900 + 100)}`;
        }

        const maxSort = await env.DB.prepare("SELECT COALESCE(MAX(sort_order), 0) as m FROM form_fields WHERE role_key = ?")
          .bind(roleKey)
          .first();
        const nextOrder = (maxSort?.m || 0) + 1;

        const info = await env.DB.prepare(
          `INSERT INTO form_fields (role_key, field_key, label, field_type, placeholder, options_json, is_required, is_enabled, sort_order, rules_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(roleKey, fieldKey, label, fieldType, placeholder, JSON.stringify(optionsArr), isRequired, isEnabled, nextOrder, rulesJson)
          .run();

        return jsonResponse({ ok: true, id: info.meta?.last_row_id, field_key: fieldKey }, 201);
      }

      const reorderMatch = path.match(/^\/api\/admin\/roles\/([A-Za-z0-9_]+)\/fields\/reorder$/);
      if (reorderMatch && request.method === "POST") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const roleKey = reorderMatch[1].toUpperCase();
        const body = await request.json().catch(() => ({}));
        const orderedIds = Array.isArray(body.ordered_ids) ? body.ordered_ids.map(Number) : [];
        for (let i = 0; i < orderedIds.length; i++) {
          await env.DB.prepare("UPDATE form_fields SET sort_order = ? WHERE id = ? AND role_key = ?")
            .bind(i + 1, orderedIds[i], roleKey)
            .run();
        }
        return jsonResponse({ ok: true });
      }

      const fieldIdMatch = path.match(/^\/api\/admin\/fields\/(\d+)$/);
      if (fieldIdMatch && request.method === "PUT") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const fieldId = Number(fieldIdMatch[1]);
        const existing = await env.DB.prepare("SELECT * FROM form_fields WHERE id = ?").bind(fieldId).first();
        if (!existing) return jsonResponse({ ok: false, error: "Field not found." }, 404);

        const body = await request.json().catch(() => ({}));
        const label = body.label !== undefined ? String(body.label).trim() : existing.label;
        const fieldType = body.field_type !== undefined ? String(body.field_type).trim().toLowerCase() : existing.field_type;
        const placeholder = body.placeholder !== undefined ? String(body.placeholder).trim() : existing.placeholder;
        const isRequired = body.is_required !== undefined ? (body.is_required ? 1 : 0) : existing.is_required;
        const isEnabled = body.is_enabled !== undefined ? (body.is_enabled ? 1 : 0) : existing.is_enabled;
        let optionsJson = existing.options_json;
        if (body.options !== undefined) {
          const arr = Array.isArray(body.options)
            ? body.options
            : String(body.options).split(",").map((s) => s.trim()).filter(Boolean);
          optionsJson = JSON.stringify(arr);
        }
        const rulesJson = body.rules !== undefined
          ? (typeof body.rules === "object" ? JSON.stringify(body.rules) : String(body.rules))
          : (existing.rules_json || "{}");

        await env.DB.prepare(
          `UPDATE form_fields SET label = ?, field_type = ?, placeholder = ?, options_json = ?, is_required = ?, is_enabled = ?, rules_json = ?
           WHERE id = ?`
        )
          .bind(label, fieldType, placeholder, optionsJson, isRequired, isEnabled, rulesJson, fieldId)
          .run();

        return jsonResponse({ ok: true });
      }

      if (fieldIdMatch && request.method === "DELETE") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const fieldId = Number(fieldIdMatch[1]);
        await env.DB.prepare("DELETE FROM form_fields WHERE id = ?").bind(fieldId).run();
        return jsonResponse({ ok: true });
      }

      // ==================== ADMIN: USERS REGISTRATION & DIRECTORY ====================
      if (path === "/api/admin/users" && request.method === "GET") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;

        const roleFilter = String(url.searchParams.get("role") || "").trim().toUpperCase();
        let query = "SELECT u.id, u.username, u.admin_plain_pass, u.full_name, u.role, u.designation, u.department, u.firm_id, f.firm_name, u.mobile, u.permissions_json, u.extra_data_json, u.is_active, u.created_at FROM users u LEFT JOIN firms f ON u.firm_id = f.id";
        const params = [];
        if (roleFilter) {
          query += " WHERE u.role = ?";
          params.push(roleFilter);
        }
        query += " ORDER BY u.id DESC";

        const stmt = env.DB.prepare(query);
        const { results } = params.length ? await stmt.bind(...params).all() : await stmt.all();
        const { results: allVehicles } = await env.DB.prepare(
          "SELECT id, user_id, vehicle_no, vehicle_type, vehicle_model, category, dl_no, pass_status, is_primary, created_at FROM vehicles ORDER BY is_primary DESC, id ASC"
        ).all();

        const vehMap = {};
        for (const v of allVehicles || []) {
          if (!vehMap[v.user_id]) vehMap[v.user_id] = [];
          vehMap[v.user_id].push({
            ...v,
            digital_token: await encodeCompactIdToken(v.id, secret)
          });
        }

        const usersWithVehicles = (results || []).map((u) => ({
          ...u,
          vehicles: vehMap[u.id] || []
        }));

        return jsonResponse({ ok: true, users: usersWithVehicles });
      }

      if (path === "/api/admin/users" && request.method === "POST") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;

        const body = await request.json().catch(() => ({}));
        const role = String(body.role || "").trim().toUpperCase();
        const data = body.data && typeof body.data === "object" ? body.data : body;

        const mobile = String(data.mobile || "").replace(/\D/g, "");
        const designation = String(data.designation || "").trim();
        const department = String(data.department || "").trim();
        const vehicleNo = String(data.vehicle_no || "").replace(/\s+/g, "").toUpperCase();
        const rawPass = String(data.password || "").trim();
        const isDefaultPass = !rawPass;
        const password = rawPass || (mobile.length >= 4 ? mobile.slice(-4) : "1234");

        let username = String(data.username || "").trim().toLowerCase().replace(/\s+/g, "");
        let fullName = String(data.full_name || "").trim();
        if (!fullName) {
          fullName = vehicleNo || mobile || username || `User ${Math.floor(Math.random() * 900 + 100)}`;
        }
        if (!username) {
          if (mobile) username = mobile;
          else if (vehicleNo) username = vehicleNo.toLowerCase();
          else username = `${slugKey(fullName) || "user"}_${Math.floor(Math.random() * 900 + 100)}`;
        }

        if (!role) {
          return jsonResponse({ ok: false, error: "User Type is required." }, 400);
        }

        const dupUser = await env.DB.prepare("SELECT id FROM users WHERE lower(username) = ?").bind(username).first();
        if (dupUser) {
          return jsonResponse({ ok: false, error: `Username '${username}' already exists.` }, 409);
        }

        if (mobile) {
          const dupMob = await env.DB.prepare("SELECT id, full_name FROM users WHERE mobile = ? LIMIT 1").bind(mobile).first();
          if (dupMob) {
            return jsonResponse({ ok: false, error: `Mobile number '${mobile}' is already registered to ${dupMob.full_name}.` }, 409);
          }
        }

        const aadhaarNo = String(data.aadhaar_no || "").replace(/\D/g, "");
        if (aadhaarNo) {
          const dupAad = await env.DB.prepare("SELECT id, full_name FROM users WHERE json_extract(extra_data_json, '$.aadhaar_no') = ? LIMIT 1").bind(aadhaarNo).first();
          if (dupAad) {
            return jsonResponse({ ok: false, error: `Aadhaar number '${aadhaarNo}' is already registered to ${dupAad.full_name}.` }, 409);
          }
        }

        if (vehicleNo) {
          const dupVeh = await env.DB.prepare("SELECT id FROM vehicles WHERE vehicle_no = ?").bind(vehicleNo).first();
          if (dupVeh) {
            return jsonResponse({ ok: false, error: `Vehicle '${vehicleNo}' is already registered. Use '+ Add Vehicle' on an existing user or check the directory.` }, 409);
          }
        }

        const coreKeys = new Set(["full_name", "mobile", "designation", "department", "username", "password"]);
        const extraData = {};
        for (const [k, v] of Object.entries(data)) {
          if (!coreKeys.has(k) && v !== undefined && v !== null && String(v).trim() !== "") {
            extraData[k] = k === "vehicle_no" ? vehicleNo : (k === "aadhaar_no" ? aadhaarNo : String(v).trim());
          }
        }

        const passwordHash = await hashPassword(password);
        const roleRow = await env.DB.prepare("SELECT default_permissions_json FROM roles WHERE role_key = ?").bind(role).first();
        const permsJson = roleRow?.default_permissions_json || "{}";

        let resolvedFirmId = null;
        let finalDepartment = department;
        const rawFirmRef = String(data.firm_id || "").trim();
        if (rawFirmRef) {
          const firmRow = await env.DB.prepare(
            "SELECT id, firm_name FROM firms WHERE id = ? OR lower(firm_name) = lower(?) LIMIT 1"
          ).bind(/^\d+$/.test(rawFirmRef) ? Number(rawFirmRef) : -1, rawFirmRef).first();
          if (firmRow) {
            resolvedFirmId = firmRow.id;
            if (!finalDepartment) finalDepartment = firmRow.firm_name;
          } else if (!finalDepartment) {
            finalDepartment = rawFirmRef;
          }
        }

        const info = await env.DB.prepare(
          `INSERT INTO users (username, password_hash, admin_plain_pass, full_name, role, designation, department, firm_id, mobile, permissions_json, extra_data_json, must_change_password, is_active, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
          .bind(username, passwordHash, password, fullName, role, designation, finalDepartment, resolvedFirmId, mobile, permsJson, JSON.stringify(extraData), isDefaultPass ? 1 : 0, auth.user.id)
          .run();

        const newUserId = info.meta?.last_row_id;
        if (vehicleNo && newUserId) {
          await env.DB.prepare(
            `INSERT INTO vehicles (user_id, vehicle_no, vehicle_type, vehicle_model, category, dl_no, vehicle_photo, pass_status, is_primary)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 1)`
          )
            .bind(
              newUserId,
              vehicleNo,
              String(data.vehicle_type || "2W").trim(),
              String(data.vehicle_model || "").trim(),
              String(data.category || "").trim(),
              String(data.dl_no || "").trim(),
              String(data.vehicle_photo || "").trim()
            )
            .run();
        }

        await env.DB.prepare(
          "INSERT INTO audit_logs (actor_id, actor_username, action, target, details_json) VALUES (?, ?, ?, ?, ?)"
        )
          .bind(auth.user.id, auth.user.username, "CREATE_USER", username, JSON.stringify({ role, full_name: fullName, vehicle_no: vehicleNo }))
          .run();

        return jsonResponse({
          ok: true,
          user: { id: newUserId, username, full_name: fullName, role }
        }, 201);
      }

      const userVehMatch = path.match(/^\/api\/admin\/users\/(\d+)\/vehicles$/);
      if (userVehMatch && request.method === "POST") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const userId = Number(userVehMatch[1]);
        const body = await request.json().catch(() => ({}));
        const vehicleNo = String(body.vehicle_no || "").replace(/\s+/g, "").toUpperCase();
        const vehicleType = String(body.vehicle_type || "2W").trim();
        const vehicleModel = String(body.vehicle_model || "").trim();
        const category = String(body.category || "").trim();
        const dlNo = String(body.dl_no || "").trim();
        const vehiclePhoto = String(body.vehicle_photo || "").trim();

        if (!vehicleNo) return jsonResponse({ ok: false, error: "Vehicle Number is required." }, 400);

        const dupVeh = await env.DB.prepare("SELECT id FROM vehicles WHERE vehicle_no = ?").bind(vehicleNo).first();
        if (dupVeh) return jsonResponse({ ok: false, error: `Vehicle '${vehicleNo}' is already registered.` }, 409);

        const info = await env.DB.prepare(
          `INSERT INTO vehicles (user_id, vehicle_no, vehicle_type, vehicle_model, category, dl_no, vehicle_photo, pass_status, is_primary)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 0)`
        )
          .bind(userId, vehicleNo, vehicleType, vehicleModel, category, dlNo, vehiclePhoto)
          .run();

        await env.DB.prepare(
          "INSERT INTO audit_logs (actor_id, actor_username, action, target, details_json) VALUES (?, ?, ?, ?, ?)"
        )
          .bind(auth.user.id, auth.user.username, "ADD_VEHICLE", vehicleNo, JSON.stringify({ user_id: userId, vehicle_type: vehicleType }))
          .run();

        return jsonResponse({ ok: true, id: info.meta?.last_row_id, vehicle_no: vehicleNo }, 201);
      }

      const vehIdMatch = path.match(/^\/api\/admin\/vehicles\/(\d+)$/);
      if (vehIdMatch && request.method === "DELETE") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        await env.DB.prepare("DELETE FROM vehicles WHERE id = ?").bind(Number(vehIdMatch[1])).run();
        return jsonResponse({ ok: true });
      }

      const userIdMatch = path.match(/^\/api\/admin\/users\/(\d+)$/);
      if (userIdMatch && request.method === "PATCH") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const userId = Number(userIdMatch[1]);
        const existing = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first();
        if (!existing) return jsonResponse({ ok: false, error: "User not found." }, 404);

        const body = await request.json().catch(() => ({}));
        if (userId === auth.user.id && body.is_active === false) {
          return jsonResponse({ ok: false, error: "You cannot disable your own Super Admin account." }, 400);
        }

        const nextActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;
        const nextRole = body.role !== undefined ? String(body.role).trim().toUpperCase() : existing.role;
        const nextFullName = body.full_name !== undefined ? String(body.full_name).trim() || existing.full_name : existing.full_name;
        const nextMobile = body.mobile !== undefined ? String(body.mobile).replace(/\D/g, "") : existing.mobile;
        if (body.mobile !== undefined && nextMobile !== "" && nextMobile !== existing.mobile) {
          const dupMob = await env.DB.prepare("SELECT id, full_name FROM users WHERE mobile = ? AND id != ? LIMIT 1").bind(nextMobile, userId).first();
          if (dupMob) return jsonResponse({ ok: false, error: `Mobile number '${nextMobile}' is already registered to ${dupMob.full_name}.` }, 409);
        }
        const nextDesig = body.designation !== undefined ? String(body.designation).trim() : existing.designation;
        const nextDept = body.department !== undefined ? String(body.department).trim() : existing.department;
        const nextFirmId = body.firm_id !== undefined ? (body.firm_id ? Number(body.firm_id) : null) : existing.firm_id;

        let nextUsername = existing.username;
        if (existing.username !== "admin" && body.username !== undefined && String(body.username).trim() !== "") {
          const candidate = String(body.username).trim().toLowerCase().replace(/\s+/g, "");
          if (candidate !== existing.username) {
            const dup = await env.DB.prepare("SELECT id FROM users WHERE lower(username) = ? AND id != ?").bind(candidate, userId).first();
            if (dup) return jsonResponse({ ok: false, error: `Username '${candidate}' is already taken.` }, 409);
            nextUsername = candidate;
          }
        }

        let nextPassHash = existing.password_hash;
        let nextPlainPass = existing.admin_plain_pass || "";
        if (body.password !== undefined && String(body.password).trim() !== "") {
          nextPlainPass = String(body.password).trim();
          nextPassHash = await hashPassword(nextPlainPass);
        }

        let nextPermsJson = existing.permissions_json || "{}";
        if (body.permissions !== undefined && typeof body.permissions === "object") {
          nextPermsJson = JSON.stringify(body.permissions);
        } else if (body.role !== undefined && nextRole !== existing.role) {
          const roleRow = await env.DB.prepare("SELECT default_permissions_json FROM roles WHERE role_key = ?").bind(nextRole).first();
          if (roleRow?.default_permissions_json) nextPermsJson = roleRow.default_permissions_json;
        }

        await env.DB.prepare(
          "UPDATE users SET is_active = ?, role = ?, username = ?, full_name = ?, mobile = ?, designation = ?, department = ?, firm_id = ?, password_hash = ?, admin_plain_pass = ?, permissions_json = ?, updated_at = datetime('now') WHERE id = ?"
        )
          .bind(nextActive, nextRole, nextUsername, nextFullName, nextMobile, nextDesig, nextDept, nextFirmId, nextPassHash, nextPlainPass, nextPermsJson, userId)
          .run();

        if (body.role !== undefined && nextRole !== existing.role) {
          await env.DB.prepare(
            "INSERT INTO audit_logs (actor_id, actor_username, action, target, details_json) VALUES (?, ?, ?, ?, ?)"
          )
            .bind(auth.user.id, auth.user.username, "PROMOTE_USER", existing.username, JSON.stringify({ from: existing.role, to: nextRole, designation: nextDesig }))
            .run();
        }
        return jsonResponse({ ok: true });
      }

      if (userIdMatch && request.method === "DELETE") {
        const auth = await requireSuperAdmin(request, env, secret);
        if (auth.error) return auth.error;
        const userId = Number(userIdMatch[1]);
        if (userId === auth.user.id) {
          return jsonResponse({ ok: false, error: "You cannot delete your own Super Admin account." }, 400);
        }
        await env.DB.prepare("DELETE FROM vehicles WHERE user_id = ?").bind(userId).run();
        await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userId).run();
        return jsonResponse({ ok: true });
      }

      return jsonResponse({ ok: false, error: "Not Found" }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message || "Internal Server Error" }, 500);
    }
  }
};
