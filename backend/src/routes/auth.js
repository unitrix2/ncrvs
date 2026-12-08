import {
  CORS_HEADERS,
  jsonResponse,
  safeJsonParse,
  normalizeVehicleNo,
  normalizeMobile,
  slugifyFieldKey,
  stripPhotosFromUserRow,
  hashPassword,
  base64UrlEncode,
  base64UrlDecode,
  bytesToBase64Url,
  base64UrlToBytes,
  getPassKeystream,
  encodeDigitalPassToken,
  encodeCompactIdToken,
  decodeDigitalPassToken,
  haversineMeters,
  computeGateHmacHex,
  signToken,
  verifyToken,
  requireAuth,
  requireSuperAdmin,
  requirePermission
} from "../utils.js";
import {
  DEFAULT_MASTER_LISTS,
  DEFAULT_MASTER_TAXONOMY,
  deriveMasterListsFromTaxonomy,
  getMasterTaxonomyFromSettings,
  getMasterData,
  parseMasterListArr,
  getMasterListsFromSettings,
  getMasterLists,
  ensureGateLogExtensions,
  getGatePolicyMap,
  getOrCreateGateQrSecret,
  ensureSuperAdmin,
  slugKey,
  logAudit
} from "../db.js";

export async function handleAuthRoutes({ request, env, url, path, secret }) {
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
          "SELECT id, username, password_hash, full_name, role, designation, department, extra_data_json, permissions_json, is_active, must_change_password FROM users WHERE lower(username) = ? OR (mobile != '' AND mobile = ?) LIMIT 1"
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
        const extra = safeJsonParse(user.extra_data_json, {});
        const { results: userVehs } = await env.DB.prepare(
          "SELECT id, vehicle_no, vehicle_type FROM vehicles WHERE user_id = ? ORDER BY is_primary DESC, id ASC"
        ).bind(user.id).all();
        const roleInfo = await env.DB.prepare("SELECT role_name FROM roles WHERE role_key = ?").bind(user.role).first();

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
            role_name: roleInfo?.role_name || user.role,
            designation: user.designation,
            department: user.department,
            category: extra.category || "",
            rider_photo: extra.rider_photo || "",
            vehicles: userVehs || [],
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
        const profileRow = await env.DB.prepare(
          "SELECT extra_data_json, must_change_password FROM users WHERE id = ?"
        ).bind(user.id).first();
        const extra = safeJsonParse(profileRow?.extra_data_json, {});
        const { results: userVehs } = await env.DB.prepare(
          "SELECT id, vehicle_no, vehicle_type, vehicle_model, category FROM vehicles WHERE user_id = ? ORDER BY is_primary DESC, id ASC"
        ).bind(user.id).all();
        const roleInfo = await env.DB.prepare("SELECT role_name FROM roles WHERE role_key = ?").bind(user.role).first();
        return jsonResponse({
          ok: true,
          user: {
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            role: user.role,
            role_name: roleInfo?.role_name || user.role,
            designation: user.designation,
            department: user.department,
            category: extra.category || "",
            rider_photo: extra.rider_photo || "",
            vehicles: userVehs || [],
            must_change_password: Boolean(profileRow?.must_change_password),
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

  return null;
}
