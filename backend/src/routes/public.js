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

export async function handlePublicRoutes({ request, env, url, path, secret }) {
      if (path === "/api/health" && request.method === "GET") {
        await env.DB.prepare("SELECT 1").first();
        return jsonResponse({ ok: true, service: "ncrvs-api", time: new Date().toISOString() });
      }

      if (path === "/api/public/supervisors" && request.method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT id, full_name, role, designation, department, firm_id, permissions_json, extra_data_json FROM users WHERE is_active = 1 ORDER BY full_name ASC"
        ).all();
        const supervisors = (results || [])
          .map((u) => {
            const perms = safeJsonParse(u.permissions_json, {});
            const extra = safeJsonParse(u.extra_data_json, {});
            const scope = extra.approval_scope || null;
            const isApprover = u.role === "SUPERVISOR" || !!perms.approve_requests || !!(scope && scope.enabled);
            if (!isApprover || u.role === "SUPER_ADMIN") return null;
            return {
              id: u.id,
              full_name: u.full_name,
              designation: u.designation,
              department: u.department,
              firm_id: u.firm_id,
              approval_scope: scope
            };
          })
          .filter(Boolean);
        return jsonResponse({ ok: true, supervisors });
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

  return null;
}
