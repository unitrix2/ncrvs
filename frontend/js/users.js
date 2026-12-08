// ==================== VERHOEFF AADHAAR VERIFICATION (FROM NCC-BIKE-SECURITY) ====================
const VERHOEFF_D = [
  [0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],
  [5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]
];
const VERHOEFF_P = [
  [0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],
  [9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]
];

function verifyAadhaarClient(raw) {
  const d = String(raw || "").replace(/\D/g, "").slice(0, 12);
  if (!d) return { status: "EMPTY", valid: false, digits: "" };
  if (d.length < 12) return { status: "INCOMPLETE", valid: false, digits: d };
  if (d[0] === "0" || d[0] === "1" || /^(\d)\1{11}$/.test(d)) {
    return { status: "INVALID", valid: false, digits: d };
  }
  let c = 0;
  for (let i = 0; i < 12; i++) {
    c = VERHOEFF_D[c][VERHOEFF_P[i % 8][Number(d[11 - i])]];
  }
  return c === 0
    ? { status: "VALID", valid: true, digits: d }
    : { status: "INVALID", valid: false, digits: d };
}

function handleAadhaarLive(input) {
  input.value = input.value.replace(/\D/g, "").slice(0, 12);
  const iconEl = $(`${input.id}_icon`);
  const res = verifyAadhaarClient(input.value);

  input.classList.remove("aadhaar-valid", "aadhaar-invalid");
  if (!iconEl) return;

  if (res.status === "EMPTY") {
    iconEl.classList.add("hidden");
    iconEl.classList.remove("valid", "invalid");
    iconEl.innerHTML = "";
  } else if (res.valid) {
    input.classList.add("aadhaar-valid");
    iconEl.classList.remove("hidden", "invalid");
    iconEl.classList.add("valid");
    iconEl.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`;
  } else {
    input.classList.add("aadhaar-invalid");
    iconEl.classList.remove("hidden", "valid");
    iconEl.classList.add("invalid");
    iconEl.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
  }
}

function getFieldValue(el) {
  if (!el) return "";
  const val = el.value.trim();
  if (el.tagName === "SELECT" && /^(other|others)$/i.test(val)) {
    const scope = el.closest(".field") || el.closest(".cselect")?.parentElement;
    const otherInp = scope?.querySelector(".cselect-other-input");
    if (otherInp && otherInp.value.trim()) return otherInp.value.trim();
  }
  return val;
}

async function handleCreateUser(e) {
  e.preventDefault();
  const errEl = $("reg-form-error");
  errEl.classList.add("hidden");

  const grid = $("dynamic-fields-grid");
  const fields = typeof getUnifiedRegFields === "function"
    ? getUnifiedRegFields()
    : (state.fieldsByRole[state.activeRegRole] || []).filter((f) => Number(f.is_enabled) === 1);
  const payload = {};
  for (const f of fields) {
    const el = $(`dyn_${f.field_key}`);
    if (!el) continue;
    const val = getFieldValue(el);
    if (f.field_key === "full_name" && !String(val || "").trim()) {
      errEl.textContent = "Full Name is required.";
      errEl.classList.remove("hidden");
      el.focus();
      return;
    }
    if (f.field_type === "aadhaar" && val && !verifyAadhaarClient(val).valid) {
      errEl.textContent = `Please enter a valid 12-digit ${f.label}.`;
      errEl.classList.remove("hidden");
      el.focus();
      return;
    }
    payload[f.field_key] = val;
  }

  if (grid) {
    grid.querySelectorAll("[data-cascade-field='1']").forEach((el) => {
      const k = el.dataset.fieldKey;
      if (k) payload[k] = getFieldValue(el);
    });
  }

  if (!String(payload.full_name || "").trim()) {
    errEl.textContent = "Full Name is required.";
    errEl.classList.remove("hidden");
    $("dyn_full_name")?.focus();
    return;
  }

  setLoading("reg-submit-btn", true);
  try {
    const rolesToAssign = Array.isArray(state.selectedRegRoles) && state.selectedRegRoles.length
      ? state.selectedRegRoles
      : [state.activeRegRole || "RIDER"];
    const res = await apiFetch("/api/admin/users", {
      method: "POST",
      body: JSON.stringify({ role: state.activeRegRole, roles: rolesToAssign, data: payload })
    });
    showToast(`Registered ${res.user.full_name} (@${res.user.username})`, "success");
    state.selectedRegRoles = ["RIDER"];
    state.activeRegRole = "RIDER";
    renderDynamicRegForm();
    await loadAdminWorkspace();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  } finally {
    setLoading("reg-submit-btn", false);
  }
}

let usersFilterRole = "";
let usersViewMode = localStorage.getItem("ncrvs_users_view") || "card";

function setUsersViewMode(mode) {
  usersViewMode = mode === "table" ? "table" : "card";
  localStorage.setItem("ncrvs_users_view", usersViewMode);
  if ($("dir-view-card")) $("dir-view-card").classList.toggle("active", usersViewMode === "card");
  if ($("dir-view-table")) $("dir-view-table").classList.toggle("active", usersViewMode === "table");
  renderUsersList();
}

function setUsersRoleFilter(roleKey) {
  usersFilterRole = roleKey;
  renderUsersRoleFilterPills();
  renderUsersList();
}

function matchesUserRoleFilter(u, roleKey) {
  if (!roleKey) return true;
  if (u.role === roleKey) return true;
  if (roleKey === "RIDER" && Array.isArray(u.vehicles) && u.vehicles.length > 0) return true;
  try {
    const extra = JSON.parse(u.extra_data_json || "{}");
    if (Array.isArray(extra.assigned_roles) && extra.assigned_roles.includes(roleKey)) return true;
  } catch {}
  return false;
}

function renderUsersRoleFilterPills() {
  const host = $("users-role-filter-pills");
  if (!host) return;
  const roles = state.roles.filter((r) => r.role_key !== "SUPER_ADMIN");
  const allBtn = `<button type="button" class="role-pill ${usersFilterRole === "" ? "active" : ""}" onclick="setUsersRoleFilter('')">
    <span>All Users</span>
    <span class="pill-cnt">${state.users.length}</span>
  </button>`;
  const roleBtns = roles
    .map((r) => {
      const cnt = state.users.filter((u) => matchesUserRoleFilter(u, r.role_key)).length;
      return `<button type="button" class="role-pill ${usersFilterRole === r.role_key ? "active" : ""}" onclick="setUsersRoleFilter('${esc(r.role_key)}')">
        <span>${esc(r.role_name)}</span>
        <span class="pill-cnt">${cnt}</span>
      </button>`;
    })
    .join("");
  host.innerHTML = allBtn + roleBtns;
}

function renderUsersList() {
  // Update KPI strip
  const totalUsers = state.users.length;
  const activeUsers = state.users.filter((u) => Number(u.is_active) === 1).length;
  const totalVehicles = state.users.reduce((sum, u) => sum + (u.vehicles?.length || 0), 0);
  const seniors = state.users.filter((u) => u.role === "SUPER_ADMIN" || u.role === "SUPERVISOR").length;
  if ($("kpi-total-users")) $("kpi-total-users").textContent = totalUsers;
  if ($("kpi-active-users")) $("kpi-active-users").textContent = activeUsers;
  if ($("kpi-total-vehicles")) $("kpi-total-vehicles").textContent = totalVehicles;
  if ($("kpi-seniors")) $("kpi-seniors").textContent = seniors;

  const host = $("users-list");
  if (!host) return;
  const q = ($("users-search")?.value || "").trim().toLowerCase();
  const filtered = state.users.filter((u) => {
    if (usersFilterRole && !matchesUserRoleFilter(u, usersFilterRole)) return false;
    const vehText = (u.vehicles || []).map((v) => v.vehicle_no).join(" ").toLowerCase();
    const matchesSearch = !q ||
      u.full_name.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      (u.mobile || "").includes(q) ||
      vehText.includes(q) ||
      (u.extra_data_json || "").toLowerCase().includes(q);
    return matchesSearch;
  });

  $("users-count-lbl").textContent = filtered.length;
  if ($("dir-view-card")) $("dir-view-card").classList.toggle("active", usersViewMode === "card");
  if ($("dir-view-table")) $("dir-view-table").classList.toggle("active", usersViewMode === "table");

  if (!filtered.length) {
    host.className = "";
    host.innerHTML = `<div class="glass-panel muted-sm">No matching users found.</div>`;
    return;
  }

  if (usersViewMode === "table") {
    host.className = "";
    const shortType = (t) => (/4-?w/i.test(t) ? "4W" : /comm/i.test(t) ? "CV" : /2-?w/i.test(t) ? "2W" : t);
    const rowsHtml = filtered
      .map((u) => {
        const roleLabel = getFriendlyRoleName(u.role);
        const roleClass = (u.role === "SUPER_ADMIN" || u.role === "SUPERVISOR" || u.role === "ADMIN") ? "admin" : u.role === "GUARD" ? "guard" : u.role === "RIDER" ? "rider" : "";
        const isActive = Number(u.is_active) === 1;
        const isMainAdmin = u.username === "admin";
        const vehicles = u.vehicles || [];
        const vehChipsHtml = vehicles
          .map((v) => `<span class="veh-chip">${esc(v.vehicle_no)} <small>${esc(shortType(v.vehicle_type))}</small><button type="button" class="veh-chip-del" title="Remove vehicle" onclick="deleteExtraVehicle(${v.id}, '${esc(v.vehicle_no)}')">&times;</button></span>`)
          .join("");
        let extra = {};
        try { extra = JSON.parse(u.extra_data_json || "{}"); } catch { extra = {}; }
        const hasRider = !!(u.has_rider_photo || extra.rider_photo);
        const hasVeh = !!(u.has_vehicle_photo || extra.vehicle_photo || vehicles.some((v) => v.has_vehicle_photo));
        const tblAvatarInner = extra.rider_photo
          ? `<img src="${esc(extra.rider_photo)}" alt="${esc(u.full_name)}" class="tbl-avatar-img" title="Click to enlarge Rider Photo" onclick="openPhotoLightbox('${esc(extra.rider_photo)}', '${esc(u.full_name)} - Rider Photo')" />`
          : esc(u.full_name.charAt(0).toUpperCase());
        const photoChipsHtml = (hasRider || hasVeh)
          ? `<div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-top:0.3rem;">
              ${hasRider ? `<button type="button" class="ap-photo-chip" onclick="openUserPhotoLightbox(${u.id}, 'rider', '${esc(u.full_name)} - Rider Photo')">${extra.rider_photo ? `<img src="${esc(extra.rider_photo)}" alt="Rider" />` : "&#128247;"}<span>Rider</span></button>` : ""}
              ${hasVeh ? `<button type="button" class="ap-photo-chip" onclick="openUserPhotoLightbox(${u.id}, 'vehicle', '${esc(u.full_name)} - Vehicle Photo')">${extra.vehicle_photo ? `<img src="${esc(extra.vehicle_photo)}" alt="Vehicle" />` : "&#128661;"}<span>Bike</span></button>` : ""}
            </div>`
          : "";

        return `<tr>
          <td>
            <div class="tbl-user">
              <div class="tbl-avatar">
                ${tblAvatarInner}
                <span class="u-status-dot ${isActive ? "" : "off"}"></span>
              </div>
              <div>
                <strong>${esc(u.full_name)}</strong>
                <span class="mono">@${esc(u.username)}</span>
              </div>
            </div>
          </td>
          <td>
            <span class="u-role-tag ${roleClass}">${esc(roleLabel)}</span>
            <span class="tbl-sub-txt">${esc(u.designation || u.department || "Depot User")}</span>
          </td>
          <td>
            <div class="mono" style="font-size:0.78rem;">${esc(u.mobile || "—")}</div>
            <div style="margin-top:0.25rem;"><button type="button" class="pass-pill" onclick="toggleShowPass(this, '${esc(u.admin_plain_pass || "1234")}')">&#128273; &bull;&bull;&bull;&bull;</button></div>
          </td>
          <td>
            ${isMainAdmin ? `<span class="muted-sm">—</span>` : `<div class="tbl-vehicles">${vehChipsHtml}<button type="button" class="btn-add-veh" onclick="openVehicleModal(${u.id}, '${esc(u.full_name)}')">+ Add</button></div>${photoChipsHtml}`}
          </td>
          <td>
            <div class="tbl-actions">
              ${(u.vehicles && u.vehicles.length) ? `<button type="button" class="tbl-icon-btn" title="Digital QR Gate Pass" onclick="openQrPassModal(${u.id})">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
              </button>` : ""}
              <button type="button" class="tbl-icon-btn" title="Edit User &amp; Password" onclick="openEditUserModal(${u.id})">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
          ${isMainAdmin ? "" : `<button type="button" class="tbl-icon-btn promote" title="Promote / Change Role" onclick="openPromoteModal(${u.id})">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="17 11 12 6 7 11"/><polyline points="17 18 12 13 7 18"/></svg>
              </button>
              <button type="button" class="tbl-icon-btn perms" title="Assign Permissions" onclick="openUserPermsModal(${u.id})">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              </button>
              <button type="button" class="tbl-icon-btn danger" title="Delete User" onclick="deleteUser(${u.id}, '${esc(u.full_name)}')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              </button>`}
            </div>
          </td>
        </tr>`;
      })
      .join("");

    host.innerHTML = `<div class="dir-table-wrap">
      <table class="dir-table">
        <thead>
          <tr>
            <th>User</th>
            <th>Role &amp; Dept</th>
            <th>Mobile &amp; Pass</th>
            <th>Vehicles</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>`;
    return;
  }

  host.className = "dir-cards-grid";

  host.innerHTML = filtered
    .map((u) => {
      const roleLabel = getFriendlyRoleName(u.role);
      const roleClass = (u.role === "SUPER_ADMIN" || u.role === "SUPERVISOR" || u.role === "ADMIN") ? "admin" : u.role === "GUARD" ? "guard" : u.role === "RIDER" ? "rider" : "";
      const isActive = Number(u.is_active) === 1;
      const isMainAdmin = u.username === "admin";
      const vehicles = u.vehicles || [];
      let permsObj = {};
      try { permsObj = JSON.parse(u.permissions_json || "{}"); } catch { permsObj = {}; }
      const permCount = permsObj.all ? "All Rights" : `${Object.values(permsObj).filter(Boolean).length} Perms`;

      const shortCardVehType = (t) => (/4-?w/i.test(t) ? "4W" : /comm/i.test(t) ? "CV" : /2-?w/i.test(t) ? "2W" : /ev/i.test(t) ? "EV" : t);
      const vehChipsHtml = vehicles
        .map((v) => `<span class="veh-chip" title="${esc(v.vehicle_type)}"><span class="veh-plate-dot"></span><strong>${esc(v.vehicle_no)}</strong><small>${esc(shortCardVehType(v.vehicle_type))}</small><button type="button" class="veh-chip-del" title="Remove vehicle" onclick="deleteExtraVehicle(${v.id}, '${esc(v.vehicle_no)}')">&times;</button></span>`)
        .join("");
      let extra = {};
      try { extra = JSON.parse(u.extra_data_json || "{}"); } catch { extra = {}; }
      const hasRider = !!(u.has_rider_photo || extra.rider_photo);
      const hasVeh = !!(u.has_vehicle_photo || extra.vehicle_photo || vehicles.some((v) => v.has_vehicle_photo));
      const cardAvatarInner = extra.rider_photo
        ? `<img src="${esc(extra.rider_photo)}" alt="${esc(u.full_name)}" class="u-avatar-img" title="Click to enlarge Rider Photo" onclick="openPhotoLightbox('${esc(extra.rider_photo)}', '${esc(u.full_name)} - Rider Photo')" />`
        : esc(u.full_name.charAt(0).toUpperCase());
      const camSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`;
      const bikeSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="6" rx="2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/><path d="M5 11l2-5h10l2 5"/></svg>`;
      const cardPhotoBar = (hasRider || hasVeh)
        ? `<div class="u-card-photos">
            ${hasRider ? `<button type="button" class="ap-photo-chip" onclick="openUserPhotoLightbox(${u.id}, 'rider', '${esc(u.full_name)} - Rider Photo')">${extra.rider_photo ? `<img src="${esc(extra.rider_photo)}" alt="Rider" />` : camSvg}<span>Rider Photo</span></button>` : ""}
            ${hasVeh ? `<button type="button" class="ap-photo-chip" onclick="openUserPhotoLightbox(${u.id}, 'vehicle', '${esc(u.full_name)} - Vehicle Photo')">${extra.vehicle_photo ? `<img src="${esc(extra.vehicle_photo)}" alt="Vehicle" />` : bikeSvg}<span>Vehicle Photo</span></button>` : ""}
          </div>`
        : "";

      return `<article class="u-card ${roleClass}">
        <div class="u-card-body">
          <div class="u-card-head">
            <div class="u-card-identity">
              <div class="u-card-avatar ${roleClass}">
                ${cardAvatarInner}
                <span class="u-status-dot ${isActive ? "" : "off"}" title="${isActive ? "Active" : "Disabled"}"></span>
              </div>
              <div class="u-card-title">
                <h4>${esc(u.full_name)}</h4>
                <span class="mono">@${esc(u.username)}</span>
              </div>
            </div>
            <span class="u-role-tag ${roleClass}">${esc(roleLabel)}</span>
          </div>

          <div class="u-card-meta">
            <div class="u-meta-tile" title="Designation / Department">
              <div class="u-meta-k">Role / Dept</div>
              <div class="u-meta-v">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>
                <span>${esc(u.designation || u.department || "Depot User")}</span>
              </div>
            </div>
            <div class="u-meta-tile" title="Mobile Number">
              <div class="u-meta-k">Mobile</div>
              <div class="u-meta-v">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                <span class="mono">${esc(u.mobile || "Not set")}</span>
              </div>
            </div>
            <div class="u-meta-tile" title="Click to reveal password">
              <div class="u-meta-k">Access Pin</div>
              <div class="u-meta-v">
                <button type="button" class="pass-pill" onclick="toggleShowPass(this, '${esc(u.admin_plain_pass || "1234")}')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg><span>&bull;&bull;&bull;&bull;</span></button>
              </div>
            </div>
            <div class="u-meta-tile" title="Account Status &amp; Rights">
              <div class="u-meta-k">Rights &amp; State</div>
              <div class="u-meta-v">
                <span class="u-state-badge ${isActive ? "on" : "off"}">${isActive ? "Active" : "Disabled"}</span>
                <span class="u-perm-txt">${esc(permCount)}</span>
              </div>
            </div>
          </div>

          ${isMainAdmin ? "" : `<div class="u-card-assets">
            <div class="u-card-vehicles">
              ${vehChipsHtml || `<span class="u-no-veh">No vehicle linked</span>`}
              <button type="button" class="btn-add-veh" onclick="openVehicleModal(${u.id}, '${esc(u.full_name)}')">+ Add Vehicle</button>
            </div>
            ${cardPhotoBar}
          </div>`}
        </div>

        <div class="u-card-footer ${isMainAdmin ? "single" : ""}">
          <button type="button" class="u-act-btn" onclick="openEditUserModal(${u.id})">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            <span>Edit</span>
          </button>
          ${(u.vehicles && u.vehicles.length) ? `<button type="button" class="u-act-btn qr" onclick="openQrPassModal(${u.id})">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
            <span>QR Pass</span>
          </button>` : ""}
          ${isMainAdmin ? "" : `
          <button type="button" class="u-act-btn promote" onclick="openPromoteModal(${u.id})">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="17 11 12 6 7 11"/><polyline points="17 18 12 13 7 18"/></svg>
            <span>Promote</span>
          </button>
          <button type="button" class="u-act-btn perms" onclick="openUserPermsModal(${u.id})">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            <span>Perms</span>
          </button>
          <button type="button" class="u-act-btn danger" onclick="deleteUser(${u.id}, '${esc(u.full_name)}')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            <span>Delete</span>
          </button>`}
        </div>
      </article>`;
    })
    .join("");
}

function toggleShowPass(btn, plain) {
  const shown = btn.dataset.shown === "1";
  const keyIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>`;
  if (shown) {
    btn.dataset.shown = "0";
    btn.classList.remove("revealed");
    btn.innerHTML = `${keyIcon}<span>&bull;&bull;&bull;&bull;</span>`;
  } else {
    btn.dataset.shown = "1";
    btn.classList.add("revealed");
    btn.innerHTML = `${keyIcon}<span class="mono">${esc(plain)}</span>`;
  }
}

function isContractorUser(u) {
  if (!u) return false;
  if (u.firm_id) return true;
  try {
    const extra = JSON.parse(u.extra_data_json || "{}");
    return getCategoryBehavior(extra.category) === "contractor";
  } catch {
    return false;
  }
}

function getMasterOptionsForCategory(categoryLabel) {
  const tax = state.masterTaxonomy || {};
  const nodes = Array.isArray(tax.nodes) ? tax.nodes : [];
  const categories = nodes.map((n) => n.label).filter(Boolean);
  const depts = new Set();
  const desigs = new Set();

  const collectFromSubFields = (sfs) => {
    for (const sf of sfs || []) {
      const k = String(sf.key || "").toLowerCase();
      for (const it of sf.items || []) {
        if (k === "department" || k === "dept" || k === "section") depts.add(it.label);
        if (k === "designation") desigs.add(it.label);
        if (Array.isArray(it.sub_fields) && it.sub_fields.length) collectFromSubFields(it.sub_fields);
      }
    }
  };

  const matchedNode = categoryLabel
    ? nodes.find((n) => String(n.label || "").toLowerCase() === String(categoryLabel).toLowerCase())
    : null;

  if (matchedNode) {
    collectFromSubFields(matchedNode.sub_fields);
  } else {
    nodes.forEach((n) => collectFromSubFields(n.sub_fields));
    (state.masterLists?.departments || []).forEach((d) => depts.add(d));
    (state.masterLists?.designations || []).forEach((d) => desigs.add(d));
  }

  return {
    categories: categories.length ? categories : (state.masterLists?.categories || []),
    departments: [...depts],
    designations: [...desigs]
  };
}

function populateSelectWithMasterOptions(selEl, optionsList, currentValue, emptyLabel) {
  if (!selEl) return;
  const opts = [...optionsList];
  const cur = String(currentValue || "").trim();
  if (cur && !opts.some((x) => x.toLowerCase() === cur.toLowerCase())) {
    opts.unshift(cur);
  }
  selEl.innerHTML = `<option value="">${esc(emptyLabel)}</option>` +
    opts.map((opt) => `<option value="${esc(opt)}">${esc(opt)}</option>`).join("");
  if (cur) {
    const exactMatch = opts.find((x) => x.toLowerCase() === cur.toLowerCase());
    selEl.value = exactMatch || cur;
  } else {
    selEl.value = "";
  }
  syncCustomSelect(selEl);
}

function onModalCategoryChange(prefix) {
  const catEl = $(`${prefix}-category`);
  const deptEl = $(prefix === "promote" ? "promote-department" : "edit-user-dept");
  const desigEl = $(prefix === "promote" ? "promote-designation" : "edit-user-desig");
  const curCat = catEl?.value || "";
  const curDept = deptEl?.value || "";
  const curDesig = desigEl?.value || "";
  const master = getMasterOptionsForCategory(curCat);
  populateSelectWithMasterOptions(deptEl, master.departments, curDept, "Select Section / Department");
  populateSelectWithMasterOptions(desigEl, master.designations, curDesig, "Select Designation");
}

function populateModalMasterDropdowns(prefix, user) {
  let extra = {};
  try { extra = JSON.parse(user.extra_data_json || "{}"); } catch { extra = {}; }
  const curCat = extra.category || "";
  const curDept = user.department || extra.department || "";
  const curDesig = user.designation || extra.designation || "";

  const catEl = $(`${prefix}-category`);
  const deptEl = $(prefix === "promote" ? "promote-department" : "edit-user-dept");
  const desigEl = $(prefix === "promote" ? "promote-designation" : "edit-user-desig");

  const master = getMasterOptionsForCategory(curCat);
  populateSelectWithMasterOptions(catEl, master.categories, curCat, "Select Category (Optional)");
  populateSelectWithMasterOptions(deptEl, master.departments, curDept, "Select Section / Department");
  populateSelectWithMasterOptions(desigEl, master.designations, curDesig, "Select Designation");
}

let euApprovalScope = {
  enabled: false,
  categories: [],
  departments: [],
  firm_ids: []
};

let euExitPermScope = {
  enabled: false,
  scope_mode: "OWN_VEHICLE",
  allow_proxy: true,
  categories: [],
  departments: [],
  firm_ids: []
};

function toggleEditExitPermUI() {
  const checked = !!$("eu-exit-enabled")?.checked;
  euExitPermScope.enabled = checked;
  const body = $("eu-exit-perm-body");
  if (body) {
    body.classList.toggle("hidden", !checked);
    if (checked) {
      onEditExitModeChange();
      renderEditExitScopeChips();
    }
  }
}

function onEditExitModeChange() {
  const mode = $("eu-exit-scope-mode")?.value || "OWN_VEHICLE";
  euExitPermScope.scope_mode = mode;
  $("eu-exit-custom-scopes")?.classList.toggle("hidden", mode !== "CUSTOM");
}

function toggleExitScopeChip(group, value) {
  const arr = euExitPermScope[group] || [];
  if (value === "ALL") {
    euExitPermScope[group] = arr.includes("ALL") ? [] : ["ALL"];
  } else {
    const clean = arr.filter((x) => x !== "ALL");
    const idx = clean.findIndex((x) => String(x) === String(value));
    if (idx >= 0) clean.splice(idx, 1);
    else clean.push(value);
    euExitPermScope[group] = clean;
  }
  renderEditExitScopeChips();
}

function renderEditExitScopeChips() {
  const catHost = $("eu-exit-categories");
  const deptHost = $("eu-exit-departments");
  const firmHost = $("eu-exit-firms");
  const master = getMasterOptionsForCategory("");
  const checkSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`;

  if (catHost) {
    const sel = euExitPermScope.categories || [];
    const allOn = sel.includes("ALL");
    catHost.innerHTML =
      `<button type="button" class="scope-chip all-chip ${allOn ? "selected" : ""}" onclick="toggleExitScopeChip('categories', 'ALL')">${allOn ? checkSvg : ""}<span>All Categories</span></button>` +
      master.categories.map((c) => {
        const on = !allOn && sel.some((x) => String(x).toLowerCase() === c.toLowerCase());
        return `<button type="button" class="scope-chip ${on ? "selected" : ""}" onclick="toggleExitScopeChip('categories', '${esc(c)}')">${on ? checkSvg : ""}<span>${esc(c)}</span></button>`;
      }).join("");
  }
  if (deptHost) {
    const sel = euExitPermScope.departments || [];
    const allOn = sel.includes("ALL");
    deptHost.innerHTML =
      `<button type="button" class="scope-chip all-chip ${allOn ? "selected" : ""}" onclick="toggleExitScopeChip('departments', 'ALL')">${allOn ? checkSvg : ""}<span>All Departments</span></button>` +
      master.departments.map((d) => {
        const on = !allOn && sel.some((x) => String(x).toLowerCase() === d.toLowerCase());
        return `<button type="button" class="scope-chip ${on ? "selected" : ""}" onclick="toggleExitScopeChip('departments', '${esc(d)}')">${on ? checkSvg : ""}<span>${esc(d)}</span></button>`;
      }).join("");
  }
  if (firmHost) {
    const sel = euExitPermScope.firm_ids || [];
    const allOn = sel.includes("ALL");
    firmHost.innerHTML =
      `<button type="button" class="scope-chip all-chip ${allOn ? "selected" : ""}" onclick="toggleExitScopeChip('firm_ids', 'ALL')">${allOn ? checkSvg : ""}<span>All Firms</span></button>` +
      (state.firms || []).map((fm) => {
        const on = !allOn && sel.some((x) => String(x) === String(fm.id));
        return `<button type="button" class="scope-chip firm-chip ${on ? "selected" : ""}" onclick="toggleExitScopeChip('firm_ids', '${fm.id}')">${on ? checkSvg : ""}<span>${esc(fm.firm_name)}</span></button>`;
      }).join("");
  }
}

function toggleEditApprovalScopeUI() {
  const checked = !!$("eu-approval-enabled")?.checked;
  euApprovalScope.enabled = checked;
  const body = $("eu-approval-body");
  if (body) {
    body.classList.toggle("hidden", !checked);
    if (checked) renderEditApprovalScopeChips();
  }
}

function toggleScopeChip(group, value) {
  const arr = euApprovalScope[group] || [];
  if (value === "ALL") {
    euApprovalScope[group] = arr.includes("ALL") ? [] : ["ALL"];
  } else {
    const clean = arr.filter((x) => x !== "ALL");
    const idx = clean.findIndex((x) => String(x) === String(value));
    if (idx >= 0) clean.splice(idx, 1);
    else clean.push(value);
    euApprovalScope[group] = clean;
  }
  renderEditApprovalScopeChips();
}

function renderEditApprovalScopeChips() {
  const catHost = $("eu-scope-categories");
  const deptHost = $("eu-scope-departments");
  const firmHost = $("eu-scope-firms");
  const master = getMasterOptionsForCategory("");
  const checkSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`;

  if (catHost) {
    const selCats = euApprovalScope.categories || [];
    const allOn = selCats.includes("ALL");
    catHost.innerHTML =
      `<button type="button" class="scope-chip all-chip ${allOn ? "selected" : ""}" onclick="toggleScopeChip('categories', 'ALL')">${allOn ? checkSvg : ""}<span>All Categories</span></button>` +
      master.categories.map((c) => {
        const on = !allOn && selCats.some((x) => String(x).toLowerCase() === c.toLowerCase());
        return `<button type="button" class="scope-chip ${on ? "selected" : ""}" onclick="toggleScopeChip('categories', '${esc(c)}')">${on ? checkSvg : ""}<span>${esc(c)}</span></button>`;
      }).join("");
  }

  if (deptHost) {
    const selDepts = euApprovalScope.departments || [];
    const allOn = selDepts.includes("ALL");
    deptHost.innerHTML =
      `<button type="button" class="scope-chip all-chip ${allOn ? "selected" : ""}" onclick="toggleScopeChip('departments', 'ALL')">${allOn ? checkSvg : ""}<span>All Departments</span></button>` +
      master.departments.map((d) => {
        const on = !allOn && selDepts.some((x) => String(x).toLowerCase() === d.toLowerCase());
        return `<button type="button" class="scope-chip ${on ? "selected" : ""}" onclick="toggleScopeChip('departments', '${esc(d)}')">${on ? checkSvg : ""}<span>${esc(d)}</span></button>`;
      }).join("");
  }

  if (firmHost) {
    const selFirms = euApprovalScope.firm_ids || [];
    const allOn = selFirms.includes("ALL");
    firmHost.innerHTML =
      `<button type="button" class="scope-chip all-chip ${allOn ? "selected" : ""}" onclick="toggleScopeChip('firm_ids', 'ALL')">${allOn ? checkSvg : ""}<span>All Firms</span></button>` +
      (state.firms || []).map((fm) => {
        const on = !allOn && selFirms.some((x) => String(x) === String(fm.id));
        return `<button type="button" class="scope-chip firm-chip ${on ? "selected" : ""}" onclick="toggleScopeChip('firm_ids', '${fm.id}')">${on ? checkSvg : ""}<span>${esc(fm.firm_name)}</span></button>`;
      }).join("");
  }
}

function setEditModalPhotoPreview(fieldId, src) {
  const inp = $(fieldId);
  const thumb = $(`${fieldId}_thumb`);
  const card = $(`${fieldId}_card`);
  const clearBtn = $(`${fieldId}_clear`);
  if (!inp || !thumb || !src) return;
  inp.value = src;
  thumb.innerHTML = `<img src="${esc(src)}" alt="Preview" onclick="openPhotoLightbox('${esc(src)}', 'Photo Preview')" />`;
  if (card) card.classList.add("has-photo");
  if (clearBtn) clearBtn.classList.remove("hidden");
}

function openEditUserModal(userId) {
  const u = state.users.find((x) => x.id === userId);
  if (!u) return;
  $("edit-user-id").value = u.id;
  $("edit-user-lbl").textContent = `${u.full_name} (@${u.username}) · ${getFriendlyRoleName(u.role)}`;
  $("edit-user-username").value = u.username || "";
  $("edit-user-username").disabled = u.username === "admin";
  $("edit-user-pass").value = u.admin_plain_pass || "";

  let extra = {};
  try { extra = JSON.parse(u.extra_data_json || "{}"); } catch { extra = {}; }
  const primaryVeh = (u.vehicles && u.vehicles[0]) || {};

  // Render full registration fields inside #edit-user-dyn-grid
  const grid = $("edit-user-dyn-grid");
  if (grid) {
    const allFields = (typeof getUnifiedRegFields === "function"
      ? getUnifiedRegFields()
      : (state.fieldsByRole.RIDER || []).filter((f) => Number(f.is_enabled) === 1)
    ).filter((f) => f.field_key !== "username" && f.field_key !== "password");

    const regularFields = allFields.filter((f) => f.field_type !== "photo");
    const photoFields = allFields.filter((f) => f.field_type === "photo");

    const renderEuField = (f) => {
      const id = `eu_dyn_${f.field_key}`;
      const isPermFull = f.field_type === "textarea";
      const spanClass = isPermFull ? "full-span" : "";
      const permAttr = isPermFull ? ' data-perm-full="1"' : "";
      let controlHtml = "";
      if (f.field_type === "select" || f.field_type === "firm_select" || f.field_type === "approver") {
        controlHtml = buildDynamicControlHtml(f, null, null, null, false, "eu_dyn_");
      } else if (f.field_type === "textarea") {
        controlHtml = `<div class="input-wrap no-icon"><textarea id="${esc(id)}" data-field-key="${esc(f.field_key)}" placeholder="${esc(f.placeholder || "")}"></textarea></div>`;
      } else if (f.field_type === "aadhaar") {
        controlHtml = `<div class="input-wrap no-icon"><input id="${esc(id)}" data-field-key="${esc(f.field_key)}" type="text" maxlength="12" inputmode="numeric" placeholder="${esc(f.placeholder || "12-digit Aadhaar")}" oninput="handleAadhaarLive(this)" /><span class="aadhaar-status-icon hidden" id="${esc(id)}_icon"></span></div>`;
      } else if (f.field_type === "photo") {
        controlHtml = buildPhotoControlHtml(id, f, "");
      } else if (f.field_type === "vehicle_no") {
        controlHtml = `<div class="input-wrap no-icon"><input id="${esc(id)}" data-field-key="${esc(f.field_key)}" class="mono uppercase" type="text" placeholder="${esc(f.placeholder || "UP78AB1234")}" oninput="this.value=this.value.replace(/\\s+/g,'').toUpperCase()" /></div>`;
      } else if (f.field_type === "tel") {
        controlHtml = `<div class="input-wrap no-icon"><input id="${esc(id)}" data-field-key="${esc(f.field_key)}" type="tel" maxlength="10" inputmode="numeric" placeholder="${esc(f.placeholder || "10-digit mobile")}" oninput="this.value=this.value.replace(/\\D/g,'').slice(0,10)" /></div>`;
      } else {
        const inputType = ["number", "date"].includes(f.field_type) ? f.field_type : "text";
        controlHtml = `<div class="input-wrap no-icon"><input id="${esc(id)}" data-field-key="${esc(f.field_key)}" type="${inputType}" placeholder="${esc(f.placeholder || "")}" /></div>`;
      }
      return `<div class="field ${spanClass}" id="eu_wrap_${esc(f.field_key)}"${permAttr}>
        <label for="${esc(id)}">${esc(f.label)}</label>
        <div class="dyn-control-host">${controlHtml}</div>
      </div>`;
    };

    grid.innerHTML = regularFields.map(renderEuField).join("") +
      (photoFields.length ? `<div class="photo-fields-row full-span">${photoFields.map(renderEuField).join("")}</div>` : "");
    enhanceAllSelects(grid);

    const resolveFieldVal = (key) => {
      if (key === "full_name") return u.full_name || "";
      if (key === "mobile") return u.mobile || "";
      if (key === "department" || key === "dept" || key === "section") return u.department || extra.department || "";
      if (key === "designation") return u.designation || extra.designation || "";
      if (key === "firm_id") {
        if (u.firm_id) {
          const fObj = state.firms.find((fm) => Number(fm.id) === Number(u.firm_id));
          return fObj ? fObj.firm_name : String(u.firm_id);
        }
        return extra.firm_id || "";
      }
      if (key === "vehicle_no") return primaryVeh.vehicle_no || extra.vehicle_no || "";
      if (key === "vehicle_type") return primaryVeh.vehicle_type || extra.vehicle_type || "";
      if (key === "vehicle_model") return primaryVeh.vehicle_model || extra.vehicle_model || "";
      if (key === "dl_no") return primaryVeh.dl_no || extra.dl_no || "";
      return extra[key] ?? "";
    };

    // First set category so taxonomy cascade builds matching options
    const catEl = $("eu_dyn_category");
    if (catEl) {
      catEl.value = resolveFieldVal("category");
      if (catEl.tagName === "SELECT") syncCustomSelect(catEl);
    }
    if (typeof applyTaxonomyCascade === "function") applyTaxonomyCascade("eu_dyn_", grid);

    allFields.forEach((f) => {
      const el = $(`eu_dyn_${f.field_key}`);
      if (!el) return;
      const val = resolveFieldVal(f.field_key);
      if (f.field_type === "photo") {
        if (val) setEditModalPhotoPreview(el.id, val);
        return;
      }
      if (val !== "" && val !== null && val !== undefined) {
        if (el.tagName === "SELECT" && ![...el.options].some((o) => o.value === String(val))) {
          const opt = document.createElement("option");
          opt.value = String(val);
          opt.textContent = String(val);
          el.appendChild(opt);
        }
        el.value = String(val);
        if (el.tagName === "SELECT") syncCustomSelect(el);
      }
    });

    // Re-run cascade once department/other parent values are populated so nested sub-fields (e.g. Dept -> Designation) also sync
    if (typeof applyTaxonomyCascade === "function") {
      applyTaxonomyCascade("eu_dyn_", grid);
      ["department", "designation", "firm_id"].forEach((k) => {
        const el = $(`eu_dyn_${k}`);
        const val = resolveFieldVal(k);
        if (el && val) {
          if (el.tagName === "SELECT" && ![...el.options].some((o) => o.value === String(val))) {
            const opt = document.createElement("option");
            opt.value = String(val);
            opt.textContent = String(val);
            el.appendChild(opt);
          }
          el.value = String(val);
          if (el.tagName === "SELECT") syncCustomSelect(el);
        }
      });
    }

    grid.querySelectorAll("input, select, textarea").forEach((inp) => {
      inp.addEventListener("change", () => {
        if (typeof applyTaxonomyCascade === "function") applyTaxonomyCascade("eu_dyn_", grid);
        if (typeof balanceGridColumns === "function") balanceGridColumns(grid);
      });
    });
    if (typeof balanceGridColumns === "function") balanceGridColumns(grid);

    // Lazy-load photos if stored on server but stripped from initial list
    if ((u.has_rider_photo && !extra.rider_photo) || (u.has_vehicle_photo && !extra.vehicle_photo)) {
      apiFetch(`/api/users/${u.id}/photos`).then((pRes) => {
        userPhotoCache[u.id] = pRes;
        if (pRes.rider_photo && $("eu_dyn_rider_photo")) setEditModalPhotoPreview("eu_dyn_rider_photo", pRes.rider_photo);
        if (pRes.vehicle_photo && $("eu_dyn_vehicle_photo")) setEditModalPhotoPreview("eu_dyn_vehicle_photo", pRes.vehicle_photo);
      }).catch(() => {});
    }
  }

  // Populate Multi-Scope Approval Authority
  let permsObj = {};
  try { permsObj = JSON.parse(u.permissions_json || "{}"); } catch { permsObj = {}; }
  const savedScope = extra.approval_scope || null;
  const isEnabled = savedScope ? !!savedScope.enabled : (u.role === "SUPERVISOR" || !!permsObj.approve_requests);
  euApprovalScope = {
    enabled: isEnabled,
    categories: savedScope?.categories ? [...savedScope.categories] : (isEnabled ? ["ALL"] : []),
    departments: savedScope?.departments ? [...savedScope.departments] : (u.department ? [u.department] : []),
    firm_ids: savedScope?.firm_ids ? [...savedScope.firm_ids] : (u.firm_id ? [String(u.firm_id)] : [])
  };
  if ($("eu-approval-enabled")) $("eu-approval-enabled").checked = isEnabled;
  const apSection = $("eu-approval-section");
  if (apSection) apSection.classList.toggle("hidden", u.username === "admin");
  toggleEditApprovalScopeUI();

  const savedExitScope = extra.exit_permission_scope || null;
  const exitEnabled = savedExitScope ? !!savedExitScope.enabled : (u.role === "SUPERVISOR" || !!permsObj.grant_early_exit);
  euExitPermScope = {
    enabled: exitEnabled,
    scope_mode: savedExitScope?.scope_mode || (u.role === "SUPERVISOR" ? "CUSTOM" : "OWN_VEHICLE"),
    allow_proxy: savedExitScope ? savedExitScope.allow_proxy !== false : true,
    categories: savedExitScope?.categories ? [...savedExitScope.categories] : (exitEnabled ? ["ALL"] : []),
    departments: savedExitScope?.departments ? [...savedExitScope.departments] : (u.department ? [u.department] : []),
    firm_ids: savedExitScope?.firm_ids ? [...savedExitScope.firm_ids] : (u.firm_id ? [String(u.firm_id)] : [])
  };
  if ($("eu-exit-enabled")) $("eu-exit-enabled").checked = exitEnabled;
  if ($("eu-exit-scope-mode")) {
    $("eu-exit-scope-mode").value = euExitPermScope.scope_mode;
    syncCustomSelect($("eu-exit-scope-mode"));
  }
  if ($("eu-exit-allow-proxy")) $("eu-exit-allow-proxy").checked = euExitPermScope.allow_proxy;
  const exSection = $("eu-exit-perm-section");
  if (exSection) exSection.classList.toggle("hidden", u.username === "admin");
  toggleEditExitPermUI();

  const delBtn = $("edit-user-delete-btn");
  if (delBtn) delBtn.classList.toggle("hidden", u.username === "admin");
  $("edit-user-modal").classList.remove("hidden");
}

function closeEditUserModal() {
  $("edit-user-modal").classList.add("hidden");
}

async function deleteUserFromModal() {
  const userId = Number($("edit-user-id").value);
  const name = $("eu_dyn_full_name")?.value || "this user";
  closeEditUserModal();
  await deleteUser(userId, name);
}

async function handleSaveEditUser(e) {
  e.preventDefault();
  const userId = $("edit-user-id").value;
  const grid = $("edit-user-dyn-grid");
  const allValues = {};
  if (grid) {
    grid.querySelectorAll("[data-field-key]").forEach((el) => {
      const k = el.dataset.fieldKey;
      if (k) allValues[k] = getFieldValue(el);
    });
  }

  const coreKeys = new Set(["full_name", "mobile", "designation", "department", "firm_id", "category", "vehicle_no", "vehicle_type", "vehicle_model", "dl_no", "vehicle_photo"]);
  const extraData = {};
  for (const [k, v] of Object.entries(allValues)) {
    if (!coreKeys.has(k)) extraData[k] = v;
  }

  const payload = {
    full_name: (allValues.full_name || "").trim(),
    mobile: (allValues.mobile || "").trim(),
    category: (allValues.category || "").trim(),
    designation: (allValues.designation || "").trim(),
    department: (allValues.department || "").trim(),
    firm_id: allValues.firm_id || null,
    username: $("edit-user-username").value.trim(),
    password: $("edit-user-pass").value.trim(),
    extra_data: extraData,
    approval_scope: euApprovalScope,
    exit_permission_scope: {
      ...euExitPermScope,
      enabled: !!$("eu-exit-enabled")?.checked,
      scope_mode: $("eu-exit-scope-mode")?.value || "OWN_VEHICLE",
      allow_proxy: !!$("eu-exit-allow-proxy")?.checked
    }
  };

  if (allValues.vehicle_no) {
    payload.vehicle = {
      vehicle_no: allValues.vehicle_no,
      vehicle_type: allValues.vehicle_type || "2W",
      vehicle_model: allValues.vehicle_model || "",
      dl_no: allValues.dl_no || "",
      vehicle_photo: allValues.vehicle_photo || ""
    };
  }

  try {
    await apiFetch(`/api/admin/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    });
    delete userPhotoCache[userId];
    closeEditUserModal();
    showToast("User details & approval scope updated!", "success");
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function openPromoteModal(userId) {
  const user = state.users.find((u) => u.id === userId);
  if (!user) return;
  $("promote-user-id").value = user.id;
  $("promote-user-lbl").textContent = `${user.full_name} (@${user.username}) — Current: ${getFriendlyRoleName(user.role)}`;
  const sel = $("promote-role-select");
  sel.innerHTML = state.roles
    .filter((r) => r.role_key !== "SUPER_ADMIN")
    .map((r) => `<option value="${esc(r.role_key)}">${esc(r.role_name)} (${esc(r.role_key)})</option>`)
    .join("");
  sel.value = user.role;
  syncCustomSelect(sel);
  populateModalMasterDropdowns("promote", user);
  const pfSel = $("promote-firm-select");
  if (pfSel) {
    const firmWrap = pfSel.closest(".field");
    if (firmWrap) firmWrap.classList.remove("hidden");
    pfSel.innerHTML = `<option value="">None (No Firm Linked)</option>` +
      state.firms.map((fm) => `<option value="${fm.id}">${esc(fm.firm_name)}</option>`).join("");
    pfSel.value = user.firm_id ? String(user.firm_id) : "";
    syncCustomSelect(pfSel);
  }
  $("promote-modal").classList.remove("hidden");
}

function closePromoteModal() {
  $("promote-modal").classList.add("hidden");
}

async function handlePromoteUser(e) {
  e.preventDefault();
  const userId = $("promote-user-id").value;
  const role = $("promote-role-select").value;
  const category = $("promote-category")?.value.trim() || "";
  const designation = $("promote-designation").value.trim();
  const department = $("promote-department").value.trim();
  const firm_id = $("promote-firm-select")?.value || null;
  try {
    await apiFetch(`/api/admin/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify({ role, category, designation, department, firm_id })
    });
    closePromoteModal();
    showToast(`User promoted / updated!`, "success");
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}
