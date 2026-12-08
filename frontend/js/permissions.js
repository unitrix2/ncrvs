// ==================== GRANULAR PERMISSIONS SYSTEM ====================
const PERMISSION_CATALOG = [
  { key: "rider_self_scan", group: "tabs", label: "My Pass & Self Gate Scan", desc: "Scan Gate QR with GPS for own vehicle Entry/Exit" },
  { key: "view_overview", group: "tabs", label: "Overview Dashboard", desc: "Access summary home & quick stats" },
  { key: "gate_scan", group: "tabs", label: "Gate Control & QR Scanner", desc: "Scan QR passes, mark Entry/Exit & view Inside Depot / Live Feed" },
  { key: "register_users", group: "tabs", label: "User Registration", desc: "Create new users and attach vehicles" },
  { key: "users_directory", group: "tabs", label: "Users & Directory", desc: "View registered users & vehicle directory" },
  { key: "approvals", group: "tabs", label: "Approvals Queue (Tab)", desc: "View self-registration requests tab" },
  { key: "exit_passes", group: "tabs", label: "Gate Exit Permissions (Tab)", desc: "Access Gate Exit Permission queue & direct pass issuer" },
  { key: "view_gate_logs", group: "tabs", label: "Reports: Gate & Vehicle Logs", desc: "View full vehicle movement & safety reports" },
  { key: "view_audit_logs", group: "tabs", label: "Reports: Admin & Audit Logs", desc: "View system security & admin audit trail" },
  { key: "print_stickers", group: "tabs", label: "QR Print Studio", desc: "Generate & print thermal QR stickers & posters" },
  { key: "manage_roles_fields", group: "tabs", label: "Control Panel (Roles & Fields)", desc: "Create user types & customize form fields" },
  { key: "edit_users", group: "actions", label: "Edit / Disable / Delete Users", desc: "Modify user details, passwords & status" },
  { key: "approve_requests", group: "actions", label: "Approve Self-Registrations", desc: "Review & approve pending vehicle requests" },
  { key: "grant_early_exit", group: "actions", label: "Grant / Approve Gate Exit Pass (SSE/JE)", desc: "Issue direct exit passes or approve mid-duty & proxy-driver exit requests" },
  { key: "manage_permissions", group: "actions", label: "Assign Permissions & Promote", desc: "Promote users & grant/revoke rights" },
  { key: "safety_check", group: "actions", label: "Safety Checklist Inspection", desc: "Perform pre-entry vehicle safety checks" },
  { key: "force_exit", group: "actions", label: "Force Mark Exit", desc: "Override & close stuck inside-depot entries" },
  { key: "issue_visitor_pass", group: "actions", label: "Issue Visitor Pass", desc: "Create 1-day temporary visitor passes" }
];


function renderPermRoles() {
  const host = $("perm-roles-list");
  if (!host) return;
  const roles = state.roles.filter((r) => r.role_key !== "SUPER_ADMIN");
  if (roles.length && !roles.some((r) => r.role_key === activePermRole)) {
    activePermRole = roles[0].role_key;
  }
  host.innerHTML = roles
    .map((r) => {
      const active = r.role_key === activePermRole ? "active" : "";
      return `<div class="b-role-card ${active}" onclick="selectPermRole('${esc(r.role_key)}')">
        <div>
          <strong>${esc(r.role_name)}</strong>
          <span>${esc(r.role_key)}</span>
        </div>
      </div>`;
    })
    .join("");
}

function selectPermRole(roleKey) {
  activePermRole = roleKey;
  renderPermRoles();
  renderRolePermsGrid();
}

const NAV_ORDER_CATALOG = [
  { key: "overview", label: "Overview" },
  { key: "gate", label: "Gate Control & QR" },
  { key: "exit-passes", label: "Exit Permissions" },
  { key: "registration", label: "Registration" },
  { key: "approvals", label: "Approvals" },
  { key: "users", label: "Users & Directory" },
  { key: "reports", label: "Reports & Logs" },
  { key: "stickers", label: "Sticker Print Studio" },
  { key: "builder", label: "Control Panel" }
];

function normalizeNavOrder(orderArr) {
  const validKeys = new Set(NAV_ORDER_CATALOG.map((x) => x.key));
  const out = [];
  if (Array.isArray(orderArr)) {
    for (const k of orderArr) {
      if (validKeys.has(k) && !out.includes(k)) out.push(k);
    }
  }
  for (const item of NAV_ORDER_CATALOG) {
    if (!out.includes(item.key)) out.push(item.key);
  }
  return out;
}

function applySidebarNavOrder(orderArr) {
  const nav = document.querySelector(".sb-scroll .sb-nav");
  if (!nav) return;
  const order = normalizeNavOrder(orderArr);
  for (const k of order) {
    const btn = nav.querySelector(`.sb-item[data-tab="${k}"]`);
    if (btn) nav.appendChild(btn);
  }
}

function renderNavOrderBlockHtml(orderArr) {
  const order = normalizeNavOrder(orderArr);
  const labelMap = Object.fromEntries(NAV_ORDER_CATALOG.map((x) => [x.key, x.label]));
  return `
    <div class="perm-group-block">
      <div class="perm-group-head">Sidebar Menu Order (Top to Bottom)</div>
      <div class="nav-order-list">
        ${order.map((k, idx) => `
          <div class="nav-order-row" data-nav-key="${esc(k)}">
            <span class="nav-order-left">
              <span class="nav-order-pos mono">${idx + 1}</span>
              <strong>${esc(labelMap[k] || k)}</strong>
            </span>
            <span class="nav-order-btns">
              <button type="button" class="btn-ghost-sm" onclick="moveNavOrderItem(this, -1)" title="Move Up">&uarr;</button>
              <button type="button" class="btn-ghost-sm" onclick="moveNavOrderItem(this, 1)" title="Move Down">&darr;</button>
            </span>
          </div>
        `).join("")}
      </div>
    </div>`;
}

function moveNavOrderItem(btn, dir) {
  const row = btn.closest(".nav-order-row");
  const list = row?.parentElement;
  if (!row || !list) return;
  if (dir < 0 && row.previousElementSibling) {
    list.insertBefore(row, row.previousElementSibling);
  } else if (dir > 0 && row.nextElementSibling) {
    list.insertBefore(row.nextElementSibling, row);
  }
  Array.from(list.querySelectorAll(".nav-order-row")).forEach((el, i) => {
    const pos = el.querySelector(".nav-order-pos");
    if (pos) pos.textContent = String(i + 1);
  });
}

function readNavOrderFromHost(hostEl) {
  if (!hostEl) return normalizeNavOrder([]);
  const rows = Array.from(hostEl.querySelectorAll(".nav-order-row[data-nav-key]"));
  return rows.length ? rows.map((r) => r.dataset.navKey) : normalizeNavOrder([]);
}

function renderGroupedPermsHtml(permsObj, attrName, isAll = false) {
  const renderGroup = (title, items) => `
    <div class="perm-group-block">
      <div class="perm-group-head">${esc(title)}</div>
      <div class="perm-grid">
        ${items.map((p) => {
          const checked = permsObj[p.key] || isAll ? "checked" : "";
          return `<label class="perm-item">
            <div>
              <strong>${esc(p.label)}</strong>
              <span>${esc(p.desc)}</span>
            </div>
            <input type="checkbox" class="perm-switch" ${attrName}="${esc(p.key)}" ${checked} />
          </label>`;
        }).join("")}
      </div>
    </div>`;
  const tabItems = PERMISSION_CATALOG.filter((p) => p.group === "tabs");
  const actItems = PERMISSION_CATALOG.filter((p) => p.group === "actions");
  return renderGroup("Page & Sidebar Visibility (What They See)", tabItems)
    + renderGroup("Gate & Operational Actions (What They Can Do)", actItems);
}

function renderRolePermsGrid() {
  const grid = $("perm-role-grid");
  if (!grid) return;
  const roleObj = state.roles.find((r) => r.role_key === activePermRole);
  if ($("perm-role-title")) {
    $("perm-role-title").textContent = roleObj ? `${roleObj.role_name} — Permissions & Visibility` : "Role Permissions";
  }
  let perms = {};
  if (roleObj) {
    try { perms = JSON.parse(roleObj.default_permissions_json || "{}"); } catch { perms = {}; }
  }
  if ($("perm-default-tab")) {
    $("perm-default-tab").value = perms.default_tab || (activePermRole === "GUARD" ? "gate" : "");
    enhanceAllSelects($("cp-pane-permissions") || document);
  }
  grid.innerHTML = renderNavOrderBlockHtml(perms.nav_order) + renderGroupedPermsHtml(perms, "data-perm-key", activePermRole === "SUPER_ADMIN");
}

async function saveRolePermissions() {
  const perms = {};
  document.querySelectorAll("#perm-role-grid input[data-perm-key]").forEach((cb) => {
    perms[cb.dataset.permKey] = cb.checked;
  });
  const defTab = $("perm-default-tab")?.value || "";
  if (defTab) perms.default_tab = defTab;
  perms.nav_order = readNavOrderFromHost($("perm-role-grid"));
  const applyToExisting = !!$("perm-apply-existing")?.checked;
  try {
    await apiFetch(`/api/admin/roles/${encodeURIComponent(activePermRole)}`, {
      method: "PUT",
      body: JSON.stringify({ default_permissions: perms, apply_to_existing: applyToExisting })
    });
    showToast(applyToExisting ? "Role permissions saved & applied to existing users!" : "Role default permissions saved!", "success");
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function openUserPermsModal(userId) {
  const u = state.users.find((x) => x.id === userId);
  if (!u) return;
  const roleObj = state.roles.find((r) => r.role_key === u.role);
  $("uperm-user-id").value = u.id;
  $("uperm-user-lbl").textContent = `${u.full_name} (@${u.username}) — ${roleObj ? roleObj.role_name : u.role}`;

  let perms = {};
  try { perms = JSON.parse(u.permissions_json || "{}"); } catch { perms = {}; }

  const defVal = perms.default_tab || "";
  const defTabHtml = `
    <div class="field" style="margin-bottom:0.85rem;">
      <label for="uperm-default-tab">Default Landing Page (After Login)</label>
      <div class="input-wrap no-icon">
        <select id="uperm-default-tab">
          <option value="" ${!defVal ? "selected" : ""}>Auto (First Allowed Page)</option>
          <option value="gate" ${defVal === "gate" ? "selected" : ""}>Gate Control &amp; QR Scanner</option>
          <option value="overview" ${defVal === "overview" ? "selected" : ""}>Overview Dashboard</option>
          <option value="registration" ${defVal === "registration" ? "selected" : ""}>User Registration</option>
          <option value="users" ${defVal === "users" ? "selected" : ""}>Users &amp; Directory</option>
          <option value="approvals" ${defVal === "approvals" ? "selected" : ""}>Approvals Queue</option>
          <option value="reports" ${defVal === "reports" ? "selected" : ""}>Reports &amp; Logs</option>
          <option value="stickers" ${defVal === "stickers" ? "selected" : ""}>QR Print Studio</option>
          <option value="builder" ${defVal === "builder" ? "selected" : ""}>Control Panel</option>
        </select>
      </div>
    </div>`;

  const host = $("uperm-grid");
  host.classList.remove("perm-grid");
  host.classList.add("perm-groups-host");
  host.innerHTML = defTabHtml + renderNavOrderBlockHtml(perms.nav_order) + renderGroupedPermsHtml(perms, "data-uperm-key", !!perms.all);
  enhanceAllSelects($("user-perms-modal"));
  $("user-perms-modal").classList.remove("hidden");
}

function closeUserPermsModal() {
  $("user-perms-modal").classList.add("hidden");
}

async function handleSaveUserPerms(e) {
  e.preventDefault();
  const userId = $("uperm-user-id").value;
  const perms = {};
  document.querySelectorAll("#uperm-grid input[data-uperm-key]").forEach((cb) => {
    perms[cb.dataset.upermKey] = cb.checked;
  });
  const defTab = $("uperm-default-tab")?.value || "";
  if (defTab) perms.default_tab = defTab;
  perms.nav_order = readNavOrderFromHost($("uperm-grid"));
  try {
    await apiFetch(`/api/admin/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify({ permissions: perms })
    });
    closeUserPermsModal();
    showToast("User permissions updated!", "success");
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function applyTheme(theme) {
  const t = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", t);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t === "light" ? "#eaf0f6" : "#060b16");
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute("data-theme") || "dark";
  const next = cur === "light" ? "dark" : "light";
  localStorage.setItem("ncrvs_theme", next);
  applyTheme(next);
}

applyTheme(localStorage.getItem("ncrvs_theme") || "dark");


// ==================== CONTROL PANEL: GPS & GATE POLICY ====================
async function loadGatePolicyAdminSettings() {
  try {
    const res = await apiFetch("/api/admin/settings");
    const s = res.settings || {};
    if ($("cp-gps-enabled")) $("cp-gps-enabled").checked = s.gate_gps_enabled === "1";
    if ($("cp-gps-strict")) $("cp-gps-strict").checked = s.gate_gps_strict === "1";
    if ($("cp-gps-require-coords")) $("cp-gps-require-coords").checked = s.gate_gps_require_coords !== "0";
    if ($("cp-dyn-qr-enabled")) $("cp-dyn-qr-enabled").checked = s.gate_dyn_qr_enabled !== "0";
    if ($("cp-dyn-kiosk")) $("cp-dyn-kiosk").checked = s.gate_dyn_qr_kiosk !== "0";
    if ($("cp-static-qr-enabled")) $("cp-static-qr-enabled").checked = s.gate_static_qr_enabled !== "0";
    if ($("cp-anti-passback")) $("cp-anti-passback").checked = s.gate_anti_passback !== "0";
    if ($("cp-allow-override")) $("cp-allow-override").checked = s.gate_allow_rider_override !== "0";
    if ($("cp-require-exit-perm")) $("cp-require-exit-perm").checked = s.gate_require_exit_permission === "1";
    if ($("cp-gps-lat")) $("cp-gps-lat").value = s.gate_gps_lat || "";
    if ($("cp-gps-lng")) $("cp-gps-lng").value = s.gate_gps_lng || "";
    if ($("cp-gps-radius")) $("cp-gps-radius").value = s.gate_gps_radius_m || "150";
    if ($("cp-gps-max-acc")) $("cp-gps-max-acc").value = s.gate_gps_max_accuracy_m || "0";
    if ($("cp-dyn-interval")) $("cp-dyn-interval").value = s.gate_dyn_interval_sec || "60";
    if ($("cp-dyn-grace")) {
      $("cp-dyn-grace").value = s.gate_dyn_grace_steps ?? "1";
      syncCustomSelect($("cp-dyn-grace"));
    }
    if ($("cp-scan-cooldown")) $("cp-scan-cooldown").value = s.gate_scan_cooldown_sec || "0";
    if ($("cp-default-scan-mode")) {
      $("cp-default-scan-mode").value = s.gate_default_scan_mode || "AUTO_TOGGLE";
      syncCustomSelect($("cp-default-scan-mode"));
    }
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function rotateGateQrSecret() {
  const ok = await showInAppConfirm({
    title: "Rotate Dynamic QR Secret?",
    message: "This will immediately invalidate all currently displayed Dynamic Gate QR codes. Guards will get a fresh QR automatically.",
    confirmText: "Rotate Secret Now"
  });
  if (!ok) return;
  try {
    const res = await apiFetch("/api/gate/rotate-secret", { method: "POST" });
    showToast(res.message || "QR Secret rotated!", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

function fillCurrentGpsForGate() {
  if (!navigator.geolocation) {
    showToast("GPS not supported in this browser.", "error");
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if ($("cp-gps-lat")) $("cp-gps-lat").value = pos.coords.latitude.toFixed(6);
      if ($("cp-gps-lng")) $("cp-gps-lng").value = pos.coords.longitude.toFixed(6);
      showToast(`Gate GPS captured (±${Math.round(pos.coords.accuracy)}m)! Click Save to apply.`, "success");
    },
    (err) => showToast(`GPS Error: ${err.message}`, "error"),
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

async function handleSaveGatePolicy(e) {
  e.preventDefault();
  const payload = {
    gate_gps_enabled: $("cp-gps-enabled")?.checked ? "1" : "0",
    gate_gps_strict: $("cp-gps-strict")?.checked ? "1" : "0",
    gate_gps_require_coords: $("cp-gps-require-coords")?.checked ? "1" : "0",
    gate_dyn_qr_enabled: $("cp-dyn-qr-enabled")?.checked ? "1" : "0",
    gate_dyn_qr_kiosk: $("cp-dyn-kiosk")?.checked ? "1" : "0",
    gate_static_qr_enabled: $("cp-static-qr-enabled")?.checked ? "1" : "0",
    gate_anti_passback: $("cp-anti-passback")?.checked ? "1" : "0",
    gate_allow_rider_override: $("cp-allow-override")?.checked ? "1" : "0",
    gate_require_exit_permission: $("cp-require-exit-perm")?.checked ? "1" : "0",
    gate_gps_lat: ($("cp-gps-lat")?.value || "").trim(),
    gate_gps_lng: ($("cp-gps-lng")?.value || "").trim(),
    gate_gps_radius_m: String(Math.min(Math.max(Number($("cp-gps-radius")?.value || 150), 5), 10000)),
    gate_gps_max_accuracy_m: String(Math.min(Math.max(Number($("cp-gps-max-acc")?.value || 0), 0), 5000)),
    gate_dyn_interval_sec: String(Math.min(Math.max(Number($("cp-dyn-interval")?.value || 60), 10), 3600)),
    gate_dyn_grace_steps: String(Math.min(Math.max(Number($("cp-dyn-grace")?.value ?? 1), 0), 3)),
    gate_scan_cooldown_sec: String(Math.min(Math.max(Number($("cp-scan-cooldown")?.value || 0), 0), 3600)),
    gate_default_scan_mode: $("cp-default-scan-mode")?.value || "AUTO_TOGGLE"
  };
  try {
    await apiFetch("/api/admin/settings", {
      method: "PUT",
      body: JSON.stringify(payload)
    });
    showToast("All GPS & Dynamic Gate Policy settings saved!", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}
