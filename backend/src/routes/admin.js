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

export async function handleAdminRoutes({ request, env, url, path, secret }) {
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
        if (where.length) sql += " WHERE " + where.join(" AND ");
        sql += " ORDER BY CASE r.status WHEN 'PENDING' THEN 0 ELSE 1 END, r.id DESC";

        const stmt = env.DB.prepare(sql);
        const { results } = params.length ? await stmt.bind(...params).all() : await stmt.all();
        let rows = results || [];

        if (!isSuper) {
          const fullUser = await env.DB.prepare("SELECT firm_id, department, extra_data_json FROM users WHERE id = ?").bind(u.id).first();
          const uExtra = safeJsonParse(fullUser?.extra_data_json, {});
          const scope = uExtra.approval_scope || null;

          rows = rows.filter((r) => {
            if (Number(r.supervisor_id) === Number(u.id)) return true;
            if (scope && scope.enabled) {
              const rExtra = safeJsonParse(r.extra_data_json, {});
              const rCat = String(rExtra.category || "").trim().toLowerCase();
              const rDept = String(r.department || "").trim().toLowerCase();
              const rFirmId = r.firm_id ? Number(r.firm_id) : null;

              const cats = Array.isArray(scope.categories) ? scope.categories.map((c) => String(c).toLowerCase()) : [];
              const depts = Array.isArray(scope.departments) ? scope.departments.map((d) => String(d).toLowerCase()) : [];
              const firms = Array.isArray(scope.firm_ids) ? scope.firm_ids : [];

              const catOk = !cats.length || cats.includes("all") || (rCat && cats.includes(rCat));
              const deptOk = depts.includes("all") || (rDept && depts.includes(rDept));
              const firmOk = firms.includes("all") || (rFirmId && firms.map(Number).includes(rFirmId));

              if (rFirmId) return catOk && (firmOk || (!firms.length && deptOk));
              return catOk && deptOk;
            }
            if (fullUser?.firm_id && Number(r.firm_id) === Number(fullUser.firm_id)) return true;
            if (!fullUser?.firm_id && fullUser?.department && String(r.department || "").toLowerCase() === String(fullUser.department).toLowerCase()) return true;
            return false;
          });
        }

        return jsonResponse({ ok: true, requests: rows });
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
          "SELECT id, user_id, vehicle_no, vehicle_type, vehicle_model, category, dl_no, pass_status, is_primary, CASE WHEN vehicle_photo != '' THEN 1 ELSE 0 END as has_vehicle_photo, created_at FROM vehicles ORDER BY is_primary DESC, id ASC"
        ).all();

        const vehMap = {};
        for (const v of allVehicles || []) {
          if (!vehMap[v.user_id]) vehMap[v.user_id] = [];
          vehMap[v.user_id].push({
            ...v,
            digital_token: await encodeCompactIdToken(v.id, secret)
          });
        }

        const includePhotos = url.searchParams.get("include_photos") === "1";
        const usersWithVehicles = (results || []).map((u) => ({
          ...stripPhotosFromUserRow(u, includePhotos),
          vehicles: vehMap[u.id] || []
        }));

        return jsonResponse({ ok: true, users: usersWithVehicles });
      }

      if (path === "/api/admin/users" && request.method === "POST") {
        const auth = await requirePermission(request, env, secret, "register_users");
        if (auth.error) return auth.error;

        const body = await request.json().catch(() => ({}));
        const rawRoles = Array.isArray(body.roles) && body.roles.length
          ? [...new Set(body.roles.map((r) => String(r || "").trim().toUpperCase()).filter(Boolean))]
          : [String(body.role || "RIDER").trim().toUpperCase()];
        const rolePriority = ["ADMIN", "SUPERVISOR", "GUARD", "RIDER"];
        const role = rolePriority.find((k) => rawRoles.includes(k)) || rawRoles[0] || "RIDER";
        const data = body.data && typeof body.data === "object" ? body.data : body;

        const mobile = String(data.mobile || "").replace(/\D/g, "");
        const designation = String(data.designation || "").trim();
        const department = String(data.department || "").trim();
        const vehicleNo = String(data.vehicle_no || "").replace(/\s+/g, "").toUpperCase();
        const rawPass = String(data.password || "").trim();
        const isDefaultPass = !rawPass;
        const password = rawPass || (mobile.length >= 4 ? mobile.slice(-4) : "1234");

        const explicitUsername = String(data.username || "").trim().toLowerCase().replace(/\s+/g, "");
        let username = explicitUsername;
        let fullName = String(data.full_name || "").trim();
        if (!fullName) {
          fullName = vehicleNo || mobile || username || "";
        }
        if (!fullName) {
          return jsonResponse({ ok: false, error: "Full Name is required." }, 400);
        }
        if (!username) {
          if (mobile) username = mobile;
          else if (vehicleNo) username = vehicleNo.toLowerCase();
          else username = slugKey(fullName) || `user_${Math.floor(Math.random() * 900 + 100)}`;
        }

        let dupUser = await env.DB.prepare("SELECT id FROM users WHERE lower(username) = ?").bind(username).first();
        if (dupUser) {
          if (explicitUsername) {
            return jsonResponse({ ok: false, error: `Username '${username}' already exists.` }, 409);
          }
          const baseUsername = username;
          for (let attempt = 2; attempt <= 50; attempt++) {
            const candidate = `${baseUsername}${attempt}`;
            const exists = await env.DB.prepare("SELECT id FROM users WHERE lower(username) = ?").bind(candidate).first();
            if (!exists) {
              username = candidate;
              dupUser = null;
              break;
            }
          }
          if (dupUser) {
            username = `${baseUsername}_${Date.now().toString().slice(-4)}`;
          }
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
        if (rawRoles.length > 1) extraData.assigned_roles = rawRoles;

        const passwordHash = await hashPassword(password);
        const mergedPerms = {};
        for (const rKey of rawRoles) {
          const rRow = await env.DB.prepare("SELECT default_permissions_json FROM roles WHERE role_key = ?").bind(rKey).first();
          const pObj = safeJsonParse(rRow?.default_permissions_json, {});
          for (const [pk, pv] of Object.entries(pObj)) {
            if (pv) mergedPerms[pk] = true;
          }
        }
        const permsJson = JSON.stringify(mergedPerms);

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
        let nextFirmId = body.firm_id !== undefined ? (body.firm_id ? Number(body.firm_id) : null) : existing.firm_id;
        if (body.firm_id !== undefined && body.firm_id && isNaN(Number(body.firm_id))) {
          const firmByName = await env.DB.prepare("SELECT id FROM firms WHERE lower(firm_name) = lower(?) LIMIT 1")
            .bind(String(body.firm_id).trim()).first();
          nextFirmId = firmByName ? firmByName.id : null;
        }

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

        let nextExtraJson = existing.extra_data_json || "{}";
        const ex = safeJsonParse(nextExtraJson, {});
        if (body.extra_data && typeof body.extra_data === "object") {
          for (const [ek, ev] of Object.entries(body.extra_data)) {
            if (ev === null || ev === undefined || String(ev).trim() === "") {
              delete ex[ek];
            } else {
              ex[ek] = typeof ev === "string" ? ev.trim() : ev;
            }
          }
        }
        if (body.category !== undefined) {
          const cleanCat = String(body.category || "").trim();
          if (cleanCat) ex.category = cleanCat;
          else delete ex.category;
        }
        if (body.approval_scope && typeof body.approval_scope === "object") {
          ex.approval_scope = body.approval_scope;
          const permsObj = safeJsonParse(nextPermsJson, {});
          if (body.approval_scope.enabled) {
            permsObj.approve_requests = true;
          } else if (!permsObj.all) {
            permsObj.approve_requests = false;
          }
          nextPermsJson = JSON.stringify(permsObj);
          if (!nextFirmId && Array.isArray(body.approval_scope.firm_ids)) {
            const firstNumFirm = body.approval_scope.firm_ids.find((fid) => /^\d+$/.test(String(fid)));
            if (firstNumFirm) nextFirmId = Number(firstNumFirm);
          }
        }
        if (body.exit_permission_scope && typeof body.exit_permission_scope === "object") {
          ex.exit_permission_scope = body.exit_permission_scope;
          const permsObj = safeJsonParse(nextPermsJson, {});
          if (body.exit_permission_scope.enabled) {
            permsObj.grant_early_exit = true;
          } else if (!permsObj.all) {
            permsObj.grant_early_exit = false;
          }
          nextPermsJson = JSON.stringify(permsObj);
        }
        nextExtraJson = JSON.stringify(ex);

        await env.DB.prepare(
          "UPDATE users SET is_active = ?, role = ?, username = ?, full_name = ?, mobile = ?, designation = ?, department = ?, firm_id = ?, password_hash = ?, admin_plain_pass = ?, permissions_json = ?, extra_data_json = ?, updated_at = datetime('now') WHERE id = ?"
        )
          .bind(nextActive, nextRole, nextUsername, nextFullName, nextMobile, nextDesig, nextDept, nextFirmId, nextPassHash, nextPlainPass, nextPermsJson, nextExtraJson, userId)
          .run();

        if (body.vehicle && typeof body.vehicle === "object") {
          const vNo = String(body.vehicle.vehicle_no || "").replace(/\s+/g, "").toUpperCase();
          const vType = String(body.vehicle.vehicle_type || "2W").trim() || "2W";
          const vModel = String(body.vehicle.vehicle_model || "").trim();
          const vDl = String(body.vehicle.dl_no || "").trim();
          const vPhoto = String(body.vehicle.vehicle_photo || "").trim();
          const vCat = String(body.category || ex.category || "").trim();
          if (vNo) {
            const dupVeh = await env.DB.prepare("SELECT id, user_id FROM vehicles WHERE vehicle_no = ? AND user_id != ? LIMIT 1").bind(vNo, userId).first();
            if (dupVeh) {
              return jsonResponse({ ok: false, error: `Vehicle '${vNo}' is already registered to another user.` }, 409);
            }
            const existingVeh = await env.DB.prepare("SELECT id, vehicle_photo FROM vehicles WHERE user_id = ? ORDER BY is_primary DESC, id ASC LIMIT 1").bind(userId).first();
            if (existingVeh) {
              await env.DB.prepare(
                "UPDATE vehicles SET vehicle_no = ?, vehicle_type = ?, vehicle_model = ?, category = ?, dl_no = ?, vehicle_photo = ? WHERE id = ?"
              )
                .bind(vNo, vType, vModel, vCat, vDl, vPhoto || existingVeh.vehicle_photo || "", existingVeh.id)
                .run();
            } else {
              await env.DB.prepare(
                `INSERT INTO vehicles (user_id, vehicle_no, vehicle_type, vehicle_model, category, dl_no, vehicle_photo, pass_status, is_primary)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 1)`
              )
                .bind(userId, vNo, vType, vModel, vCat, vDl, vPhoto)
                .run();
            }
          }
        }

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
  return null;
}
