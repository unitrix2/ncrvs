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

      if (path === "/api/auth/login" && request.method === "POST") {
        await ensureSuperAdmin(env);
        const body = await request.json().catch(() => ({}));
        const username = String(body.username || "").trim().toLowerCase();
        const password = String(body.password || "");

        if (!username || !password) {
          return jsonResponse({ ok: false, error: "Username and password are required." }, 400);
        }

        const user = await env.DB.prepare(
          "SELECT id, username, password_hash, full_name, role, designation, department, permissions_json, is_active FROM users WHERE lower(username) = ?"
        )
          .bind(username)
          .first();

        if (!user) {
          return jsonResponse({ ok: false, error: "Invalid username or password." }, 401);
        }

        if (!user.is_active) {
          return jsonResponse({ ok: false, error: "Your account is currently disabled. Contact Super Admin." }, 403);
        }

        const inputHash = await hashPassword(password);
        if (inputHash !== user.password_hash) {
          return jsonResponse({ ok: false, error: "Invalid username or password." }, 401);
        }

        let permissions = {};
        try {
          permissions = JSON.parse(user.permissions_json || "{}");
        } catch {
          permissions = {};
        }

        const token = await signToken(
          {
            sub: user.id,
            username: user.username,
            role: user.role,
            exp: Date.now() + 7 * 24 * 60 * 60 * 1000
          },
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
            permissions
          }
        });
      }

      if (path === "/api/auth/me" && request.method === "GET") {
        const authHeader = request.headers.get("Authorization") || "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
        const payload = await verifyToken(token, secret);
        if (!payload) {
          return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
        }

        const user = await env.DB.prepare(
          "SELECT id, username, full_name, role, designation, department, permissions_json, is_active FROM users WHERE id = ?"
        )
          .bind(payload.sub)
          .first();

        if (!user || !user.is_active) {
          return jsonResponse({ ok: false, error: "Session invalid or account disabled" }, 401);
        }

        let permissions = {};
        try {
          permissions = JSON.parse(user.permissions_json || "{}");
        } catch {
          permissions = {};
        }

        return jsonResponse({
          ok: true,
          user: {
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            role: user.role,
            designation: user.designation,
            department: user.department,
            permissions
          }
        });
      }

      if (path === "/api/auth/self-register" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const fullName = String(body.full_name || "").trim();
        const vehicleNo = String(body.vehicle_no || "").replace(/\s+/g, "").toUpperCase();
        const vehicleType = String(body.vehicle_type || "2W").trim().toUpperCase();
        const mobile = String(body.mobile || "").replace(/\D/g, "");
        const department = String(body.department || "").trim();
        const designation = String(body.designation || "").trim();
        const supervisorId = body.supervisor_id ? Number(body.supervisor_id) : null;
        const password = String(body.password || "");

        if (!fullName || !vehicleNo || mobile.length < 10 || password.length < 4) {
          return jsonResponse(
            { ok: false, error: "Please fill Name, Vehicle Number, 10-digit Mobile, and Password (min 4 chars)." },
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
            {
              ok: false,
              error: `A pending request (${existingPending.request_code}) already exists for vehicle ${vehicleNo}.`
            },
            409
          );
        }

        const countRow = await env.DB.prepare("SELECT COUNT(*) as cnt FROM self_registration_requests").first();
        const nextNum = (countRow?.cnt || 0) + 1;
        const requestCode = `REQ-${String(nextNum).padStart(4, "0")}`;
        const passwordHash = await hashPassword(password);

        await env.DB.prepare(
          `INSERT INTO self_registration_requests
           (request_code, full_name, vehicle_no, vehicle_type, mobile, department, designation, supervisor_id, password_hash, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
        )
          .bind(requestCode, fullName, vehicleNo, vehicleType, mobile, department, designation, supervisorId, passwordHash)
          .run();

        return jsonResponse({
          ok: true,
          request_code: requestCode,
          message: `Registration request ${requestCode} submitted for ${vehicleNo}. Pending Super Admin / Supervisor approval.`
        }, 201);
      }

      if (path === "/api/auth/self-register/status" && request.method === "GET") {
        const q = String(url.searchParams.get("q") || "").replace(/\s+/g, "").toUpperCase();
        if (!q) {
          return jsonResponse({ ok: false, error: "Enter Request ID or Vehicle Number." }, 400);
        }
        const row = await env.DB.prepare(
          `SELECT request_code, full_name, vehicle_no, vehicle_type, status, remarks, created_at, reviewed_at
           FROM self_registration_requests
           WHERE upper(request_code) = ? OR upper(vehicle_no) = ?
           ORDER BY id DESC LIMIT 1`
        )
          .bind(q, q)
          .first();

        if (!row) {
          return jsonResponse({ ok: false, error: "No registration request found for that ID or Vehicle Number." }, 404);
        }
        return jsonResponse({ ok: true, request: row });
      }

      return jsonResponse({ ok: false, error: "Not Found" }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message || "Internal Server Error" }, 500);
    }
  }
};
