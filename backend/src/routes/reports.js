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

export async function handleReportRoutes({ request, env, url, path, secret }) {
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

        const includePhotos = url.searchParams.get("include_photos") === "1";
        const users = (userRows || []).map((row) => ({
          ...stripPhotosFromUserRow(row, includePhotos),
          vehicles: vehMap[row.id] || []
        }));

        return jsonResponse({ ok: true, users });
      }

      const userPhotosMatch = path.match(/^\/api\/users\/(\d+)\/photos$/);
      if (userPhotosMatch && request.method === "GET") {
        const targetId = Number(userPhotosMatch[1]);
        const auth = await requirePermission(
          request,
          env,
          secret,
          (u, p) => u.id === targetId || u.role === "GUARD" || u.role === "SUPERVISOR" || !!p.users_directory || !!p.view_gate_logs || !!p.approve_requests || !!p.print_stickers,
          "Photo access permission required."
        );
        if (auth.error) return auth.error;
        const row = await env.DB.prepare("SELECT id, extra_data_json FROM users WHERE id = ? LIMIT 1").bind(targetId).first();
        if (!row) return jsonResponse({ ok: false, error: "User not found." }, 404);
        const extra = safeJsonParse(row.extra_data_json, {});
        const { results: vehPhotos } = await env.DB.prepare(
          "SELECT id, vehicle_no, vehicle_photo FROM vehicles WHERE user_id = ? ORDER BY is_primary DESC, id ASC"
        ).bind(targetId).all();
        const primaryVehPhoto = (vehPhotos || []).find((v) => v.vehicle_photo)?.vehicle_photo || extra.vehicle_photo || "";
        return jsonResponse({
          ok: true,
          user_id: targetId,
          rider_photo: extra.rider_photo || "",
          vehicle_photo: primaryVehPhoto,
          vehicles: vehPhotos || []
        });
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

  return null;
}
