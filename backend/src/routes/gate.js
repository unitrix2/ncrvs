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
  ensureEarlyExitSchema,
  getGatePolicyMap,
  getOrCreateGateQrSecret,
  ensureSuperAdmin,
  slugKey,
  logAudit
} from "../db.js";

function canUserGrantForVehicle(granterUser, granterScope, isSuper, vehicleRow, ownerRow) {
  if (isSuper) return true;
  if (!granterScope || !granterScope.enabled) return true; // Legacy fallback when scope not customized
  if (granterScope.scope_mode === "OWN_VEHICLE") {
    return Number(vehicleRow.user_id) === Number(granterUser.id);
  }
  const cats = Array.isArray(granterScope.categories) ? granterScope.categories.map((c) => String(c).toLowerCase()) : [];
  const depts = Array.isArray(granterScope.departments) ? granterScope.departments.map((d) => String(d).toLowerCase()) : [];
  const firms = Array.isArray(granterScope.firm_ids) ? granterScope.firm_ids : [];

  let ownerExtra = {};
  try { ownerExtra = JSON.parse(ownerRow?.extra_data_json || "{}"); } catch { ownerExtra = {}; }
  const vCat = String(vehicleRow.category || ownerExtra.category || "").trim().toLowerCase();
  const oDept = String(ownerRow?.department || "").trim().toLowerCase();
  const oFirmId = ownerRow?.firm_id ? Number(ownerRow.firm_id) : null;

  const catOk = !cats.length || cats.includes("all") || (vCat && cats.includes(vCat));
  if (!catOk) return false;

  if (oFirmId) {
    const firmOk = firms.includes("ALL") || firms.includes("all") || firms.map(Number).includes(oFirmId);
    const deptOk = depts.includes("all") || (!firms.length && oDept && depts.includes(oDept));
    return firmOk || deptOk;
  }
  return depts.includes("all") || (oDept && depts.some((d) => d === oDept || oDept.includes(d) || d.includes(oDept)));
}

export async function handleGateRoutes({ request, env, url, path, secret }) {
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
        await ensureEarlyExitSchema(env.DB);

        const decoded = await decodeDigitalPassToken(rawInput, secret);
        let vehicle = null;
        if (decoded?.type !== "id" && /^EXT-\d+$/i.test(rawInput)) {
          const passMatch = await env.DB.prepare(
            "SELECT vehicle_no FROM early_exit_passes WHERE upper(pass_code) = ? LIMIT 1"
          ).bind(rawInput.toUpperCase()).first();
          if (passMatch?.vehicle_no) {
            vehicle = await env.DB.prepare("SELECT * FROM vehicles WHERE upper(vehicle_no) = ? LIMIT 1")
              .bind(passMatch.vehicle_no.toUpperCase()).first();
          }
        }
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
              const proxyPass = await env.DB.prepare(
                `SELECT ep.vehicle_no FROM early_exit_passes ep
                 LEFT JOIN users u ON ep.authorized_rider_id = u.id
                 WHERE ep.status = 'APPROVED'
                   AND (lower(ep.driver_name) LIKE ? OR lower(COALESCE(u.username, '')) LIKE ? OR (u.mobile != '' AND u.mobile LIKE ?))
                 ORDER BY ep.id DESC LIMIT 1`
              ).bind(textLike, textLike, digitLike).first();
              if (proxyPass?.vehicle_no) {
                vehicle = await env.DB.prepare("SELECT * FROM vehicles WHERE upper(vehicle_no) = ? LIMIT 1")
                  .bind(proxyPass.vehicle_no.toUpperCase()).first();
              }
              if (!vehicle) {
                return jsonResponse({ ok: false, error: `No registered vehicle or user found for '${cleanQ}'.` }, 404);
              }
            } else if (matchedRows.length === 1) {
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

        const pol = await getGatePolicyMap(env.DB);
        const activeExitPass = await env.DB.prepare(
          "SELECT * FROM early_exit_passes WHERE upper(vehicle_no) = ? AND status = 'APPROVED' ORDER BY id DESC LIMIT 1"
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
          open_entry: openEntry || null,
          active_exit_pass: activeExitPass || null,
          require_exit_permission: !!pol.require_exit_permission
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
          await ensureEarlyExitSchema(env.DB);
          const pol = await getGatePolicyMap(env.DB);
          const activePass = await env.DB.prepare(
            "SELECT * FROM early_exit_passes WHERE upper(vehicle_no) = ? AND status = 'APPROVED' ORDER BY id DESC LIMIT 1"
          ).bind(vehNo).first();

          if (pol.require_exit_permission && !activePass && !isSuper && !body.override_exit_perm) {
            return jsonResponse({
              ok: false,
              require_exit_permission: true,
              error: `Exit Permission Required for ${vehNo}! Ask SSE / JE or authorized Admin to grant a Gate Exit Pass first.`
            }, 403);
          }

          const exitPermNote = activePass
            ? `Exit Pass ${activePass.pass_code} | By: ${activePass.approver_name}${activePass.is_proxy ? ` | Proxy Driver: ${activePass.driver_name}` : ""}${activePass.approver_remarks ? ` | Remark: ${activePass.approver_remarks}` : ""}`
            : "";

          const openEntry = await env.DB.prepare(
            "SELECT * FROM gate_logs WHERE upper(vehicle_no) = ? AND movement_type = 'ENTRY' AND exit_time IS NULL ORDER BY id DESC LIMIT 1"
          ).bind(vehNo).first();

          if (openEntry) {
            const entryMs = new Date((openEntry.entry_time || "").replace(" ", "T") + "Z").getTime();
            const durMin = isNaN(entryMs) ? 0 : Math.max(0, Math.round((Date.now() - entryMs) / 60000));
            const isOverstay = durMin > 720 ? 1 : 0; // >12h flagged as overstay
            const combinedNotes = [openEntry.safety_notes, safetyNotes ? `Exit: ${safetyNotes}` : "", exitPermNote].filter(Boolean).join(" | ");
            await env.DB.prepare(
              `UPDATE gate_logs
               SET movement_type = 'EXIT', exit_time = datetime('now'), duration_minutes = ?, is_overstay = ?, safety_notes = ?
               WHERE id = ?`
            )
              .bind(durMin, isOverstay, combinedNotes, openEntry.id)
              .run();
            if (activePass) {
              await env.DB.prepare(
                "UPDATE early_exit_passes SET status = 'USED', used_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
              ).bind(activePass.id).run();
            }
            return jsonResponse({ ok: true, movement_type: "EXIT", duration_minutes: durMin, message: `EXIT recorded for ${vehNo} (${durMin} min inside).` });
          } else {
            const combinedNotes = [safetyNotes, exitPermNote].filter(Boolean).join(" | ");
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
                combinedNotes
              )
              .run();
            if (activePass) {
              await env.DB.prepare(
                "UPDATE early_exit_passes SET status = 'USED', used_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
              ).bind(activePass.id).run();
            }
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
            require_exit_permission: pol.require_exit_permission,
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
        } else {
          await ensureEarlyExitSchema(env.DB);
          const activeSelfPass = await env.DB.prepare(
            "SELECT * FROM early_exit_passes WHERE upper(vehicle_no) = ? AND status = 'APPROVED' ORDER BY id DESC LIMIT 1"
          ).bind(vehNo).first();
          const isSuperSelf = u.role === "SUPER_ADMIN" || !!perms.all;
          if (pol.require_exit_permission && !activeSelfPass && !isSuperSelf) {
            return jsonResponse({
              ok: false,
              error: `Exit Permission Required for ${vehNo}! Request a Gate Exit Pass from SSE / JE first.`
            }, 403);
          }
          const selfExitPermNote = activeSelfPass
            ? `Exit Pass ${activeSelfPass.pass_code} | By: ${activeSelfPass.approver_name}${activeSelfPass.is_proxy ? ` | Proxy Driver: ${activeSelfPass.driver_name}` : ""}${activeSelfPass.approver_remarks ? ` | Remark: ${activeSelfPass.approver_remarks}` : ""}`
            : "";

          if (openEntry) {
            const entryMs = new Date((openEntry.entry_time || "").replace(" ", "T") + "Z").getTime();
            const durMin = isNaN(entryMs) ? 0 : Math.max(0, Math.round((Date.now() - entryMs) / 60000));
            const isOverstay = durMin > 720 ? 1 : 0;
            const combinedNotes = [openEntry.safety_notes, note ? `Exit: ${note}` : "", selfExitPermNote].filter(Boolean).join(" | ");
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
            if (activeSelfPass) {
              await env.DB.prepare(
                "UPDATE early_exit_passes SET status = 'USED', used_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
              ).bind(activeSelfPass.id).run();
            }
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
            const combinedNotes = [note, selfExitPermNote].filter(Boolean).join(" | ");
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
                combinedNotes,
                entrySource,
                hasCoords ? body.lat : null,
                hasCoords ? body.lng : null,
                gpsDistM,
                gpsInfo,
                verFlag
              )
              .run();
            if (activeSelfPass) {
              await env.DB.prepare(
                "UPDATE early_exit_passes SET status = 'USED', used_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
              ).bind(activeSelfPass.id).run();
            }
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
      }

      // ==================== GATE EXIT PERMISSION PASSES (DIRECT + REQUEST/APPROVE + PROXY RIDER) ====================
      if (path === "/api/gate/exit-passes" && request.method === "GET") {
        await ensureEarlyExitSchema(env.DB);
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        const granterFull = await env.DB.prepare("SELECT extra_data_json FROM users WHERE id = ?").bind(u.id).first();
        const granterExtra = safeJsonParse(granterFull?.extra_data_json, {});
        const granterScope = granterExtra.exit_permission_scope || null;
        const canGrant = isSuper || !!perms.grant_early_exit || !!(granterScope && granterScope.enabled) || u.role === "SUPERVISOR";
        const canGate = isSuper || !!perms.gate_scan || u.role === "GUARD";

        const statusFilter = String(url.searchParams.get("status") || "").trim().toUpperCase();
        let sql = "SELECT * FROM early_exit_passes";
        const where = [];
        const params = [];
        if (statusFilter && statusFilter !== "ALL") {
          where.push("status = ?");
          params.push(statusFilter);
        }
        if (!canGrant && !canGate) {
          where.push("(owner_user_id = ? OR authorized_rider_id = ? OR requested_by = ?)");
          params.push(u.id, u.id, u.id);
        }
        if (where.length) sql += " WHERE " + where.join(" AND ");
        sql += " ORDER BY CASE status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END, id DESC LIMIT 120";

        const stmt = env.DB.prepare(sql);
        const { results: rawPasses } = params.length ? await stmt.bind(...params).all() : await stmt.all();

        const { results: vehiclesList } = await env.DB.prepare(
          `SELECT v.id as vehicle_id, v.vehicle_no, v.vehicle_type, v.category, v.user_id,
                  u.full_name as owner_name, u.designation as owner_desig, u.department as owner_dept, u.firm_id, u.extra_data_json
           FROM vehicles v
           JOIN users u ON v.user_id = u.id
           WHERE u.is_active = 1
           ORDER BY v.vehicle_no ASC`
        ).all();

        const vehByNo = new Map((vehiclesList || []).map((v) => [String(v.vehicle_no || "").toUpperCase(), v]));
        const grantableVehicles = canGrant
          ? (vehiclesList || []).filter((v) => canUserGrantForVehicle(u, granterScope, isSuper, v, { department: v.owner_dept, firm_id: v.firm_id, extra_data_json: v.extra_data_json }))
          : [];

        const passes = (rawPasses || []).filter((p) => {
          if (isSuper || canGate) return true;
          const isMine = [p.owner_user_id, p.authorized_rider_id, p.requested_by].some((x) => x && Number(x) === Number(u.id));
          if (isMine) return true;
          if (!canGrant) return false;
          const vRow = vehByNo.get(String(p.vehicle_no || "").toUpperCase());
          if (!vRow) return false;
          return canUserGrantForVehicle(u, granterScope, isSuper, vRow, { department: vRow.owner_dept, firm_id: vRow.firm_id, extra_data_json: vRow.extra_data_json });
        });

        const { results: usersList } = await env.DB.prepare(
          "SELECT id, full_name, username, role, designation, department, mobile FROM users WHERE is_active = 1 AND role != 'SUPER_ADMIN' ORDER BY full_name ASC"
        ).all();

        return jsonResponse({
          ok: true,
          can_grant: canGrant,
          exit_scope: granterScope,
          passes,
          grantable_vehicles: grantableVehicles.map(({ extra_data_json, ...rest }) => rest),
          vehicles: (vehiclesList || []).map(({ extra_data_json, ...rest }) => rest),
          users: usersList || []
        });
      }

      if (path === "/api/gate/exit-passes" && request.method === "POST") {
        await ensureEarlyExitSchema(env.DB);
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        const granterFull = await env.DB.prepare("SELECT extra_data_json FROM users WHERE id = ?").bind(u.id).first();
        const granterExtra = safeJsonParse(granterFull?.extra_data_json, {});
        const granterScope = granterExtra.exit_permission_scope || null;
        const canGrant = isSuper || !!perms.grant_early_exit || !!(granterScope && granterScope.enabled) || u.role === "SUPERVISOR";

        const body = await request.json().catch(() => ({}));
        const rawVehNo = String(body.vehicle_no || "").replace(/\s+/g, "").toUpperCase();
        if (!rawVehNo) return jsonResponse({ ok: false, error: "Vehicle Number is required." }, 400);

        const vehicleRow = await env.DB.prepare(
          `SELECT v.*, u.full_name as owner_name, u.department as owner_dept, u.firm_id as owner_firm_id, u.extra_data_json as owner_extra_json
           FROM vehicles v LEFT JOIN users u ON v.user_id = u.id WHERE upper(v.vehicle_no) = ? LIMIT 1`
        ).bind(rawVehNo).first();
        if (!vehicleRow) return jsonResponse({ ok: false, error: `Vehicle ${rawVehNo} is not registered.` }, 404);

        const driverMode = String(body.driver_mode || "SELF").toUpperCase();
        let authRiderId = null;
        let driverName = vehicleRow.owner_name || "";
        let driverMobile = "";
        let isProxy = 0;

        if (driverMode === "USER" && body.authorized_rider_id) {
          const riderRow = await env.DB.prepare("SELECT id, full_name, mobile FROM users WHERE id = ?").bind(Number(body.authorized_rider_id)).first();
          if (!riderRow) return jsonResponse({ ok: false, error: "Selected driver user not found." }, 404);
          authRiderId = riderRow.id;
          driverName = riderRow.full_name;
          driverMobile = riderRow.mobile || "";
          if (Number(riderRow.id) !== Number(vehicleRow.user_id)) isProxy = 1;
        } else if (driverMode === "CUSTOM") {
          driverName = String(body.driver_name || "").trim();
          driverMobile = String(body.driver_mobile || "").replace(/\D/g, "");
          if (!driverName) return jsonResponse({ ok: false, error: "Enter the name of the person taking the vehicle." }, 400);
          isProxy = 1;
        } else {
          authRiderId = vehicleRow.user_id || u.id;
          if (Number(u.id) !== Number(vehicleRow.user_id)) {
            authRiderId = u.id;
            driverName = u.full_name || u.username;
            isProxy = 1;
          }
        }

        const reason = String(body.reason || "").trim();
        const remarks = String(body.approver_remarks || "").trim();
        const isDirect = Boolean(body.direct) && canGrant;
        if (isDirect) {
          const allowed = canUserGrantForVehicle(u, granterScope, isSuper, vehicleRow, {
            department: vehicleRow.owner_dept,
            firm_id: vehicleRow.owner_firm_id,
            extra_data_json: vehicleRow.owner_extra_json
          });
          if (!allowed) {
            return jsonResponse({ ok: false, error: `You do not have Exit Permission authority for ${rawVehNo}.` }, 403);
          }
          if (isProxy && granterScope && granterScope.enabled && granterScope.allow_proxy === false) {
            return jsonResponse({ ok: false, error: "Proxy / third-party driver authorization is disabled for your account." }, 403);
          }
        }
        const status = isDirect ? "APPROVED" : "PENDING";

        // Cancel any previous active PENDING/APPROVED pass for same vehicle if issuing directly
        if (isDirect) {
          await env.DB.prepare(
            "UPDATE early_exit_passes SET status = 'CANCELLED', updated_at = datetime('now') WHERE upper(vehicle_no) = ? AND status IN ('PENDING', 'APPROVED')"
          ).bind(rawVehNo).run();
        }

        const info = await env.DB.prepare(
          `INSERT INTO early_exit_passes
           (pass_code, vehicle_id, vehicle_no, owner_user_id, owner_name, authorized_rider_id, driver_name, driver_mobile, is_proxy, reason, approver_remarks, status, requested_by, approved_by, approver_name, approver_designation)
           VALUES ('', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            vehicleRow.id,
            rawVehNo,
            vehicleRow.user_id || null,
            vehicleRow.owner_name || "",
            authRiderId,
            driverName,
            driverMobile,
            isProxy,
            reason,
            remarks,
            status,
            u.id,
            isDirect ? u.id : null,
            isDirect ? (u.full_name || u.username) : "",
            isDirect ? (u.designation || u.role || "") : ""
          )
          .run();

        const newId = info.meta?.last_row_id;
        const passCode = `EXT-${String(newId).padStart(4, "0")}`;
        await env.DB.prepare("UPDATE early_exit_passes SET pass_code = ? WHERE id = ?").bind(passCode, newId).run();

        if (isDirect) {
          await logAudit(env, u.id, u.username, "ISSUE_EXIT_PASS", rawVehNo, { pass_code: passCode, driver: driverName, is_proxy: !!isProxy, remarks });
        }

        return jsonResponse({
          ok: true,
          id: newId,
          pass_code: passCode,
          status,
          message: isDirect
            ? `Exit Pass ${passCode} granted for ${rawVehNo} (${driverName}).`
            : `Exit request ${passCode} submitted for approval.`
        }, 201);
      }

      const exitPassReviewMatch = path.match(/^\/api\/gate\/exit-passes\/(\d+)\/review$/);
      if (exitPassReviewMatch && request.method === "POST") {
        await ensureEarlyExitSchema(env.DB);
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        const granterFull = await env.DB.prepare("SELECT extra_data_json FROM users WHERE id = ?").bind(u.id).first();
        const granterExtra = safeJsonParse(granterFull?.extra_data_json, {});
        const granterScope = granterExtra.exit_permission_scope || null;
        const canGrant = isSuper || !!perms.grant_early_exit || !!(granterScope && granterScope.enabled) || u.role === "SUPERVISOR";
        if (!canGrant) {
          return jsonResponse({ ok: false, error: "Only SSE / JE or authorized Admin can approve/reject Gate Exit Passes." }, 403);
        }

        const passId = Number(exitPassReviewMatch[1]);
        const passRow = await env.DB.prepare("SELECT * FROM early_exit_passes WHERE id = ?").bind(passId).first();
        if (!passRow) return jsonResponse({ ok: false, error: "Exit pass not found." }, 404);
        if (passRow.status !== "PENDING") {
          return jsonResponse({ ok: false, error: `Exit pass is already ${passRow.status}.` }, 400);
        }

        const vRow = await env.DB.prepare(
          `SELECT v.*, u.department as owner_dept, u.firm_id as owner_firm_id, u.extra_data_json as owner_extra_json
           FROM vehicles v LEFT JOIN users u ON v.user_id = u.id WHERE upper(v.vehicle_no) = ? LIMIT 1`
        ).bind(String(passRow.vehicle_no || "").toUpperCase()).first();
        if (vRow && !canUserGrantForVehicle(u, granterScope, isSuper, vRow, {
          department: vRow.owner_dept,
          firm_id: vRow.owner_firm_id,
          extra_data_json: vRow.owner_extra_json
        })) {
          return jsonResponse({ ok: false, error: `You do not have Exit Permission authority for ${passRow.vehicle_no}.` }, 403);
        }

        const body = await request.json().catch(() => ({}));
        const action = String(body.action || "").trim().toUpperCase();
        const remarks = String(body.approver_remarks || "").trim();
        if (!["APPROVE", "REJECT"].includes(action)) {
          return jsonResponse({ ok: false, error: "Action must be APPROVE or REJECT." }, 400);
        }

        const nextStatus = action === "APPROVE" ? "APPROVED" : "REJECTED";
        await env.DB.prepare(
          `UPDATE early_exit_passes
           SET status = ?, approver_remarks = ?, approved_by = ?, approver_name = ?, approver_designation = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
          .bind(nextStatus, remarks, u.id, u.full_name || u.username, u.designation || u.role || "", passId)
          .run();

        await logAudit(env, u.id, u.username, `EXIT_PASS_${nextStatus}`, passRow.vehicle_no, { pass_code: passRow.pass_code, driver: passRow.driver_name, remarks });

        return jsonResponse({
          ok: true,
          status: nextStatus,
          message: action === "APPROVE" ? `Exit Pass ${passRow.pass_code} approved!` : `Exit Pass ${passRow.pass_code} rejected.`
        });
      }

      const exitPassCancelMatch = path.match(/^\/api\/gate\/exit-passes\/(\d+)\/cancel$/);
      if (exitPassCancelMatch && request.method === "POST") {
        await ensureEarlyExitSchema(env.DB);
        const auth = await requireAuth(request, env, secret);
        if (auth.error) return auth.error;
        const u = auth.user;
        let perms = {};
        try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }
        const isSuper = u.role === "SUPER_ADMIN" || !!perms.all;
        const canGrant = isSuper || !!perms.grant_early_exit || u.role === "SUPERVISOR";

        const passId = Number(exitPassCancelMatch[1]);
        const passRow = await env.DB.prepare("SELECT * FROM early_exit_passes WHERE id = ?").bind(passId).first();
        if (!passRow) return jsonResponse({ ok: false, error: "Exit pass not found." }, 404);
        if (!["PENDING", "APPROVED"].includes(passRow.status)) {
          return jsonResponse({ ok: false, error: `Cannot cancel/withdraw a pass that is already ${passRow.status}.` }, 400);
        }

        const isOwnerOrRequester = [passRow.requested_by, passRow.owner_user_id, passRow.authorized_rider_id]
          .some((idVal) => idVal && Number(idVal) === Number(u.id));
        if (!canGrant && !isOwnerOrRequester) {
          return jsonResponse({ ok: false, error: "You are not authorized to cancel this exit pass." }, 403);
        }

        const body = await request.json().catch(() => ({}));
        const cancelNote = String(body.reason || "").trim();
        const nextRemarks = [passRow.approver_remarks, cancelNote ? `Cancelled (${u.full_name || u.username}): ${cancelNote}` : `Cancelled by ${u.full_name || u.username}`]
          .filter(Boolean)
          .join(" | ");

        await env.DB.prepare(
          "UPDATE early_exit_passes SET status = 'CANCELLED', approver_remarks = ?, updated_at = datetime('now') WHERE id = ?"
        ).bind(nextRemarks, passId).run();

        await logAudit(env, u.id, u.username, "EXIT_PASS_CANCELLED", passRow.vehicle_no, {
          pass_code: passRow.pass_code,
          prev_status: passRow.status,
          note: cancelNote
        });

        return jsonResponse({
          ok: true,
          status: "CANCELLED",
          message: passRow.status === "PENDING"
            ? `Request ${passRow.pass_code} withdrawn.`
            : `Approved pass ${passRow.pass_code} cancelled.`
        });
      }

  return null;
}
