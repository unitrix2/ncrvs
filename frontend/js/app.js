// NCRVS Frontend Application (Phase 1 + Phase 2: Dynamic Registration, User Types & Field Control)
const API_BASE = "https://ncrvs-api.clickworld.workers.dev";
const TOKEN_KEY = "ncrvs_auth_token";

const $ = (id) => document.getElementById(id);

const state = {
  user: null,
  roles: [],
  activeRegRole: "GUARD",
  activeBuilderRole: "GUARD",
  fieldsByRole: {},
  users: []
};

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(message, type = "success") {
  const el = $("toast");
  el.textContent = message;
  el.className = `toast show ${type}`;
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    el.className = "toast";
  }, 3400);
}

function setAuthMode(mode) {
  const card = $("auth-card");
  card.setAttribute("data-mode", mode);
  $("mob-tab-signin").classList.toggle("active", mode === "signin");
  $("mob-tab-signup").classList.toggle("active", mode === "signup");
  $("signin-error").classList.add("hidden");
  $("signup-error").classList.add("hidden");
}

function togglePassword(inputId, btn) {
  const input = $(inputId);
  const isPass = input.type === "password";
  input.type = isPass ? "text" : "password";
  btn.querySelector(".eye-open").classList.toggle("hidden", isPass);
  btn.querySelector(".eye-closed").classList.toggle("hidden", !isPass);
}

function toggleStatusDrawer() {
  $("status-drawer").classList.toggle("hidden");
}

function setLoading(btnId, loading) {
  const btn = $(btnId);
  if (!btn) return;
  btn.disabled = loading;
  const arrow = btn.querySelector(".btn-arrow");
  const spin = btn.querySelector(".spinner");
  if (arrow) arrow.classList.toggle("hidden", loading);
  if (spin) spin.classList.toggle("hidden", !loading);
}

async function apiFetch(path, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({ ok: false, error: "Invalid server response" }));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function checkApiHealth() {
  const badge = $("api-status-badge");
  if (!badge) return;
  try {
    await apiFetch("/api/health");
    badge.textContent = "Server Online";
  } catch {
    badge.textContent = "Server Offline";
    badge.style.color = "#fda4af";
    badge.style.borderColor = "rgba(251, 113, 133, 0.35)";
  }
}

async function loadSupervisors() {
  try {
    const data = await apiFetch("/api/public/supervisors");
    const select = $("reg-supervisor");
    if (!select) return;
    select.innerHTML = `<option value="">Main Admin (Depot In-Charge)</option>`;
    (data.supervisors || []).forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.designation ? `${s.full_name} (${s.designation})` : s.full_name;
      select.appendChild(opt);
    });
  } catch {
    // fallback
  }
}

// ==================== DASHBOARD CORE ====================
function showDashboard(user) {
  state.user = user;
  $("auth-view").classList.add("hidden");
  $("app-view").classList.remove("hidden");

  const name = user.full_name || user.username;
  $("dash-name").textContent = name;
  $("welcome-user").textContent = name;
  $("dash-role").textContent = user.role;
  $("dash-avatar").textContent = name.charAt(0).toUpperCase();

  loadAdminWorkspace();
}

function showAuth() {
  state.user = null;
  $("app-view").classList.add("hidden");
  $("auth-view").classList.remove("hidden");
}

function toggleSidebar() {
  const layout = $("app-layout");
  if (!layout) return;
  const collapsed = layout.classList.toggle("collapsed");
  localStorage.setItem("ncrvs_sidebar_collapsed", collapsed ? "1" : "0");
}

function toggleMobileSidebar(open) {
  const sb = $("sidebar");
  const bd = $("sidebar-backdrop");
  if (!sb || !bd) return;
  sb.classList.toggle("mobile-open", open);
  bd.classList.toggle("hidden", !open);
}

function switchDashTab(tabName) {
  document.querySelectorAll(".sb-item[data-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  const titles = {
    overview: "Overview",
    registration: "User Registration",
    builder: "User Types & Form Builder"
  };
  if ($("page-title")) $("page-title").textContent = titles[tabName] || "NCRVS";
  toggleMobileSidebar(false);

  ["overview", "registration", "builder"].forEach((t) => {
    const el = $(`tab-${t}`);
    if (el) el.classList.toggle("hidden", t !== tabName);
  });
  if (tabName === "registration") {
    renderRolePills();
    renderDynamicRegForm();
    renderUsersList();
  } else if (tabName === "builder") {
    renderBuilderRoles();
    renderBuilderFields();
  }
}

function openBuilderForCurrentRole() {
  state.activeBuilderRole = state.activeRegRole;
  switchDashTab("builder");
  loadFieldsForRole(state.activeBuilderRole);
}

async function loadAdminWorkspace() {
  if (state.user?.role !== "SUPER_ADMIN") return;
  try {
    const [rolesRes, usersRes] = await Promise.all([
      apiFetch("/api/admin/roles"),
      apiFetch("/api/admin/users")
    ]);
    state.roles = rolesRes.roles || [];
    state.users = usersRes.users || [];

    const nonAdminRoles = state.roles.filter((r) => r.role_key !== "SUPER_ADMIN");
    if (nonAdminRoles.length && !nonAdminRoles.some((r) => r.role_key === state.activeRegRole)) {
      state.activeRegRole = nonAdminRoles[0].role_key;
    }
    if (nonAdminRoles.length && !nonAdminRoles.some((r) => r.role_key === state.activeBuilderRole)) {
      state.activeBuilderRole = nonAdminRoles[0].role_key;
    }

    $("stat-roles-count").textContent = nonAdminRoles.length;
    $("stat-users-count").textContent = state.users.length;
    if ($("sb-roles-pill")) $("sb-roles-pill").textContent = nonAdminRoles.length;
    if ($("sb-users-pill")) $("sb-users-pill").textContent = state.users.length;

    await Promise.all([
      loadFieldsForRole(state.activeRegRole),
      state.activeBuilderRole !== state.activeRegRole ? loadFieldsForRole(state.activeBuilderRole) : Promise.resolve()
    ]);

    renderRolePills();
    renderDynamicRegForm();
    renderUsersList();
    renderBuilderRoles();
    renderBuilderFields();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function loadFieldsForRole(roleKey) {
  if (!roleKey) return;
  const res = await apiFetch(`/api/admin/roles/${encodeURIComponent(roleKey)}/fields`);
  state.fieldsByRole[roleKey] = res.fields || [];
  if (roleKey === state.activeRegRole) renderDynamicRegForm();
  if (roleKey === state.activeBuilderRole) renderBuilderFields();
}

// ==================== REGISTRATION PAGE ====================
function renderRolePills() {
  const host = $("reg-role-pills");
  if (!host) return;
  const roles = state.roles.filter((r) => r.role_key !== "SUPER_ADMIN");
  host.innerHTML = roles
    .map((r) => {
      const active = r.role_key === state.activeRegRole ? "active" : "";
      const cnt = state.users.filter((u) => u.role === r.role_key).length;
      return `<button type="button" class="role-pill ${active}" onclick="selectRegRole('${esc(r.role_key)}')">
        <span>${esc(r.role_name)}</span>
        <span class="pill-cnt">${cnt}</span>
      </button>`;
    })
    .join("");
}

async function selectRegRole(roleKey) {
  state.activeRegRole = roleKey;
  renderRolePills();
  await loadFieldsForRole(roleKey);
  renderUsersList();
}

function renderDynamicRegForm() {
  const grid = $("dynamic-fields-grid");
  const errEl = $("reg-form-error");
  if (errEl) errEl.classList.add("hidden");
  if (!grid) return;

  const roleObj = state.roles.find((r) => r.role_key === state.activeRegRole);
  $("reg-form-title").textContent = roleObj ? `Register ${roleObj.role_name}` : "Register User";
  $("reg-form-sub").textContent = roleObj?.description || "Fill in the fields configured by Super Admin.";

  const fields = (state.fieldsByRole[state.activeRegRole] || []).filter((f) => Number(f.is_enabled) === 1);
  if (!fields.length) {
    grid.innerHTML = `<div class="muted-sm full-span">No visible fields configured for this User Type. Click "Customize Fields" to add fields.</div>`;
    return;
  }

  grid.innerHTML = fields
    .map((f) => {
      const reqStar = Number(f.is_required) === 1 ? " *" : "";
      const reqAttr = Number(f.is_required) === 1 ? "required" : "";
      const id = `dyn_${f.field_key}`;
      const spanClass = f.field_type === "textarea" ? "full-span" : "";
      let opts = [];
      try { opts = JSON.parse(f.options_json || "[]"); } catch { opts = []; }

      let controlHtml = "";
      if (f.field_type === "select") {
        controlHtml = `<div class="input-wrap no-icon">
          <select id="${esc(id)}" data-field-key="${esc(f.field_key)}" ${reqAttr}>
            <option value="">Select ${esc(f.label)}</option>
            ${opts.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}
          </select>
        </div>`;
      } else if (f.field_type === "textarea") {
        controlHtml = `<div class="input-wrap no-icon">
          <textarea id="${esc(id)}" data-field-key="${esc(f.field_key)}" placeholder="${esc(f.placeholder)}" ${reqAttr}></textarea>
        </div>`;
      } else if (f.field_type === "aadhaar") {
        controlHtml = `<div class="input-wrap no-icon">
          <input id="${esc(id)}" data-field-key="${esc(f.field_key)}" type="text" maxlength="12" inputmode="numeric"
            placeholder="${esc(f.placeholder || "12-digit Aadhaar")}"
            oninput="handleAadhaarLive(this)" ${reqAttr} />
          <span class="aadhaar-badge" id="${esc(id)}_badge">0/12</span>
        </div>`;
      } else if (f.field_type === "vehicle_no") {
        controlHtml = `<div class="input-wrap no-icon">
          <input id="${esc(id)}" data-field-key="${esc(f.field_key)}" class="mono uppercase" type="text"
            placeholder="${esc(f.placeholder || "UP78AB1234")}"
            oninput="this.value=this.value.replace(/\\s+/g,'').toUpperCase()" ${reqAttr} />
        </div>`;
      } else if (f.field_type === "tel") {
        controlHtml = `<div class="input-wrap no-icon">
          <input id="${esc(id)}" data-field-key="${esc(f.field_key)}" type="tel" maxlength="10" inputmode="numeric"
            placeholder="${esc(f.placeholder || "10-digit mobile")}"
            oninput="this.value=this.value.replace(/\\D/g,'').slice(0,10)" ${reqAttr} />
        </div>`;
      } else if (f.field_type === "password") {
        controlHtml = `<div class="input-wrap no-icon">
          <input id="${esc(id)}" data-field-key="${esc(f.field_key)}" type="password"
            placeholder="${esc(f.placeholder || "Minimum 4 characters")}" ${reqAttr} />
          <button type="button" class="eye-btn" onclick="togglePassword('${esc(id)}', this)" aria-label="Show password">
            <svg class="eye-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            <svg class="eye-closed hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
          </button>
        </div>`;
      } else {
        const inputType = ["number", "date"].includes(f.field_type) ? f.field_type : "text";
        controlHtml = `<div class="input-wrap no-icon">
          <input id="${esc(id)}" data-field-key="${esc(f.field_key)}" type="${inputType}"
            placeholder="${esc(f.placeholder)}" ${reqAttr} />
        </div>`;
      }

      return `<div class="field ${spanClass}">
        <label for="${esc(id)}">${esc(f.label)}${reqStar}</label>
        ${controlHtml}
      </div>`;
    })
    .join("");
}

function handleAadhaarLive(input) {
  input.value = input.value.replace(/\D/g, "").slice(0, 12);
  const badge = $(`${input.id}_badge`);
  if (!badge) return;
  const len = input.value.length;
  badge.textContent = len === 12 ? "12/12 OK" : `${len}/12`;
  badge.classList.toggle("valid", len === 12);
}

async function handleCreateUser(e) {
  e.preventDefault();
  const errEl = $("reg-form-error");
  errEl.classList.add("hidden");

  const fields = (state.fieldsByRole[state.activeRegRole] || []).filter((f) => Number(f.is_enabled) === 1);
  const payload = {};
  for (const f of fields) {
    const el = $(`dyn_${f.field_key}`);
    if (!el) continue;
    const val = el.value.trim();
    if (Number(f.is_required) === 1 && !val) {
      errEl.textContent = `${f.label} is required.`;
      errEl.classList.remove("hidden");
      el.focus();
      return;
    }
    if (f.field_type === "aadhaar" && val && val.length !== 12) {
      errEl.textContent = `${f.label} must be exactly 12 digits.`;
      errEl.classList.remove("hidden");
      el.focus();
      return;
    }
    payload[f.field_key] = val;
  }

  setLoading("reg-submit-btn", true);
  try {
    const res = await apiFetch("/api/admin/users", {
      method: "POST",
      body: JSON.stringify({ role: state.activeRegRole, data: payload })
    });
    showToast(`Registered ${res.user.full_name} (@${res.user.username})`, "success");
    renderDynamicRegForm();
    await loadAdminWorkspace();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  } finally {
    setLoading("reg-submit-btn", false);
  }
}

function renderUsersList() {
  const host = $("users-list");
  if (!host) return;
  const q = ($("users-search")?.value || "").trim().toLowerCase();
  const filtered = state.users.filter((u) => {
    const matchesSearch = !q ||
      u.full_name.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      (u.mobile || "").includes(q) ||
      (u.extra_data_json || "").toLowerCase().includes(q);
    return matchesSearch;
  });

  $("users-count-lbl").textContent = filtered.length;
  if (!filtered.length) {
    host.innerHTML = `<div class="muted-sm">No users found.</div>`;
    return;
  }

  host.innerHTML = filtered
    .map((u) => {
      let extra = {};
      try { extra = JSON.parse(u.extra_data_json || "{}"); } catch { extra = {}; }
      const veh = extra.vehicle_no ? ` &bull; ${extra.vehicle_no}` : "";
      const mob = u.mobile ? ` &bull; ${u.mobile}` : "";
      const statusText = Number(u.is_active) === 1 ? "Active" : "Disabled";
      const isMainAdmin = u.username === "admin";
      return `<div class="user-row">
        <div class="user-row-left">
          <div class="u-avatar">${esc(u.full_name.charAt(0).toUpperCase())}</div>
          <div class="u-info">
            <strong>${esc(u.full_name)} <span class="mono" style="color:var(--text-muted);font-weight:500;">@${esc(u.username)}</span></strong>
            <span>${esc(u.designation || u.department || "Depot User")}${esc(mob)}${esc(veh)}</span>
          </div>
        </div>
        <div class="user-row-actions">
          <span class="badge-role">${esc(u.role)}</span>
          ${isMainAdmin ? "" : `<button type="button" class="toggle-chip ${Number(u.is_active) === 1 ? "vis-on" : ""}" onclick="toggleUserActive(${u.id}, ${Number(u.is_active) === 1 ? "false" : "true"})">${statusText}</button>
          <button type="button" class="btn-icon danger" title="Delete User" onclick="deleteUser(${u.id}, '${esc(u.full_name)}')">&times;</button>`}
        </div>
      </div>`;
    })
    .join("");
}

async function toggleUserActive(id, nextState) {
  try {
    await apiFetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: nextState })
    });
    showToast("User status updated.", "success");
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function deleteUser(id, name) {
  if (!confirm(`Delete user "${name}"?`)) return;
  try {
    await apiFetch(`/api/admin/users/${id}`, { method: "DELETE" });
    showToast("User deleted.", "success");
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// ==================== USER TYPES & FIELD BUILDER ====================
function renderBuilderRoles() {
  const host = $("builder-roles-list");
  if (!host) return;
  const roles = state.roles.filter((r) => r.role_key !== "SUPER_ADMIN");
  host.innerHTML = roles
    .map((r) => {
      const active = r.role_key === state.activeBuilderRole ? "active" : "";
      return `<div class="b-role-card ${active}" onclick="selectBuilderRole('${esc(r.role_key)}')">
        <div>
          <strong>${esc(r.role_name)}</strong>
          <span>${esc(r.role_key)} &bull; ${r.field_count || 0} fields &bull; ${r.user_count || 0} users</span>
        </div>
        <div class="b-field-actions" onclick="event.stopPropagation()">
          <button type="button" class="btn-icon" title="Edit User Type" onclick="openRoleModal('${esc(r.role_key)}')">&#9998;</button>
          <button type="button" class="btn-icon danger" title="Delete User Type" onclick="deleteRole('${esc(r.role_key)}', '${esc(r.role_name)}')">&times;</button>
        </div>
      </div>`;
    })
    .join("");
}

async function selectBuilderRole(roleKey) {
  state.activeBuilderRole = roleKey;
  renderBuilderRoles();
  await loadFieldsForRole(roleKey);
}

function renderBuilderFields() {
  const host = $("builder-fields-list");
  if (!host) return;
  const roleObj = state.roles.find((r) => r.role_key === state.activeBuilderRole);
  $("builder-role-title").textContent = roleObj ? `${roleObj.role_name} — Form Fields` : "Form Fields";

  const fields = state.fieldsByRole[state.activeBuilderRole] || [];
  if (!fields.length) {
    host.innerHTML = `<div class="muted-sm">No fields yet. Click "Add Field" to create one.</div>`;
    return;
  }

  host.innerHTML = fields
    .map((f, idx) => {
      const isReq = Number(f.is_required) === 1;
      const isVis = Number(f.is_enabled) === 1;
      return `<div class="b-field-row ${isVis ? "" : "disabled-field"}">
        <div class="b-field-left">
          <span class="order-num">#${idx + 1}</span>
          <div class="b-field-meta">
            <strong>${esc(f.label)}</strong>
            <span class="mono">${esc(f.field_key)} &bull; ${esc(f.field_type)}</span>
          </div>
        </div>
        <div class="b-field-actions">
          <button type="button" class="btn-icon" title="Move Up" ${idx === 0 ? "disabled" : ""} onclick="moveField(${idx}, -1)">&uarr;</button>
          <button type="button" class="btn-icon" title="Move Down" ${idx === fields.length - 1 ? "disabled" : ""} onclick="moveField(${idx}, 1)">&darr;</button>
          <button type="button" class="toggle-chip ${isReq ? "req-on" : ""}" onclick="quickToggleField(${f.id}, 'is_required', ${!isReq})">${isReq ? "Required" : "Optional"}</button>
          <button type="button" class="toggle-chip ${isVis ? "vis-on" : ""}" onclick="quickToggleField(${f.id}, 'is_enabled', ${!isVis})">${isVis ? "Visible" : "Hidden"}</button>
          <button type="button" class="btn-icon" title="Edit Field" onclick="openFieldModal(${f.id})">&#9998;</button>
          <button type="button" class="btn-icon danger" title="Delete Field" onclick="deleteField(${f.id}, '${esc(f.label)}')">&times;</button>
        </div>
      </div>`;
    })
    .join("");
}

async function moveField(index, direction) {
  const fields = [...(state.fieldsByRole[state.activeBuilderRole] || [])];
  const target = index + direction;
  if (target < 0 || target >= fields.length) return;
  [fields[index], fields[target]] = [fields[target], fields[index]];
  state.fieldsByRole[state.activeBuilderRole] = fields;
  renderBuilderFields();
  if (state.activeRegRole === state.activeBuilderRole) renderDynamicRegForm();

  try {
    await apiFetch(`/api/admin/roles/${encodeURIComponent(state.activeBuilderRole)}/fields/reorder`, {
      method: "POST",
      body: JSON.stringify({ ordered_ids: fields.map((f) => f.id) })
    });
    showToast("Field order updated.", "success");
  } catch (err) {
    showToast(err.message, "error");
    await loadFieldsForRole(state.activeBuilderRole);
  }
}

async function quickToggleField(fieldId, key, val) {
  try {
    await apiFetch(`/api/admin/fields/${fieldId}`, {
      method: "PUT",
      body: JSON.stringify({ [key]: val })
    });
    await loadFieldsForRole(state.activeBuilderRole);
    if (state.activeRegRole === state.activeBuilderRole) renderDynamicRegForm();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function deleteField(fieldId, label) {
  if (!confirm(`Delete field "${label}"?`)) return;
  try {
    await apiFetch(`/api/admin/fields/${fieldId}`, { method: "DELETE" });
    showToast(`Deleted field "${label}".`, "success");
    await loadFieldsForRole(state.activeBuilderRole);
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// ==================== MODALS ====================
function openRoleModal(roleKey = "") {
  const existing = roleKey ? state.roles.find((r) => r.role_key === roleKey) : null;
  $("role-edit-key").value = existing ? existing.role_key : "";
  $("role-modal-title").textContent = existing ? `Edit User Type (${existing.role_name})` : "Create New User Type";
  $("role-name-input").value = existing ? existing.role_name : "";
  $("role-desc-input").value = existing ? existing.description || "" : "";
  $("role-modal").classList.remove("hidden");
}

function closeRoleModal() {
  $("role-modal").classList.add("hidden");
}

async function handleSaveRole(e) {
  e.preventDefault();
  const editKey = $("role-edit-key").value;
  const roleName = $("role-name-input").value.trim();
  const description = $("role-desc-input").value.trim();
  if (!roleName) return;

  try {
    if (editKey) {
      await apiFetch(`/api/admin/roles/${encodeURIComponent(editKey)}`, {
        method: "PUT",
        body: JSON.stringify({ role_name: roleName, description })
      });
      showToast("User Type updated.", "success");
    } else {
      const res = await apiFetch("/api/admin/roles", {
        method: "POST",
        body: JSON.stringify({ role_name: roleName, description })
      });
      state.activeRegRole = res.role.role_key;
      state.activeBuilderRole = res.role.role_key;
      showToast(`Created User Type "${roleName}" with starter fields!`, "success");
    }
    closeRoleModal();
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function deleteRole(roleKey, roleName) {
  if (!confirm(`Delete User Type "${roleName}" and all its fields?`)) return;
  try {
    await apiFetch(`/api/admin/roles/${encodeURIComponent(roleKey)}`, { method: "DELETE" });
    showToast(`Deleted "${roleName}".`, "success");
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function toggleOptionsInput() {
  const isSelect = $("field-type-input").value === "select";
  $("field-options-wrap").classList.toggle("hidden", !isSelect);
}

function openFieldModal(fieldId = null) {
  const fields = state.fieldsByRole[state.activeBuilderRole] || [];
  const existing = fieldId ? fields.find((f) => f.id === fieldId) : null;
  $("field-edit-id").value = existing ? existing.id : "";
  $("field-modal-title").textContent = existing ? `Edit Field (${existing.label})` : "Add Registration Field";
  $("field-label-input").value = existing ? existing.label : "";
  $("field-type-input").value = existing ? existing.field_type : "text";
  $("field-placeholder-input").value = existing ? existing.placeholder || "" : "";
  let opts = [];
  if (existing) {
    try { opts = JSON.parse(existing.options_json || "[]"); } catch { opts = []; }
  }
  $("field-options-input").value = opts.join(", ");
  $("field-required-input").checked = existing ? Number(existing.is_required) === 1 : false;
  $("field-enabled-input").checked = existing ? Number(existing.is_enabled) === 1 : true;
  toggleOptionsInput();
  $("field-modal").classList.remove("hidden");
}

function closeFieldModal() {
  $("field-modal").classList.add("hidden");
}

async function handleSaveField(e) {
  e.preventDefault();
  const editId = $("field-edit-id").value;
  const body = {
    label: $("field-label-input").value.trim(),
    field_type: $("field-type-input").value,
    placeholder: $("field-placeholder-input").value.trim(),
    options: $("field-options-input").value,
    is_required: $("field-required-input").checked,
    is_enabled: $("field-enabled-input").checked
  };
  if (!body.label) return;

  try {
    if (editId) {
      await apiFetch(`/api/admin/fields/${editId}`, { method: "PUT", body: JSON.stringify(body) });
      showToast("Field updated.", "success");
    } else {
      await apiFetch(`/api/admin/roles/${encodeURIComponent(state.activeBuilderRole)}/fields`, {
        method: "POST",
        body: JSON.stringify(body)
      });
      showToast(`Added field "${body.label}".`, "success");
    }
    closeFieldModal();
    await loadFieldsForRole(state.activeBuilderRole);
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// ==================== AUTH HANDLERS ====================
async function handleSignIn(e) {
  e.preventDefault();
  const errEl = $("signin-error");
  errEl.classList.add("hidden");

  const username = $("login-username").value.trim();
  const password = $("login-password").value;
  if (!username || !password) {
    errEl.textContent = "Please enter both username and password.";
    errEl.classList.remove("hidden");
    return;
  }

  setLoading("signin-btn", true);
  try {
    const data = await apiFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password })
    });

    if ($("remember-me").checked) {
      localStorage.setItem(TOKEN_KEY, data.token);
      sessionStorage.removeItem(TOKEN_KEY);
    } else {
      sessionStorage.setItem(TOKEN_KEY, data.token);
      localStorage.removeItem(TOKEN_KEY);
    }

    showToast(`Welcome, ${data.user.full_name}!`, "success");
    showDashboard(data.user);
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  } finally {
    setLoading("signin-btn", false);
  }
}

async function handleSignUp(e) {
  e.preventDefault();
  const errEl = $("signup-error");
  const okEl = $("signup-success");
  errEl.classList.add("hidden");
  okEl.classList.add("hidden");

  const payload = {
    full_name: $("reg-name").value.trim(),
    mobile: $("reg-mobile").value.trim(),
    vehicle_no: $("reg-vehicle").value.trim(),
    vehicle_type: $("reg-type").value,
    department: $("reg-dept").value.trim(),
    supervisor_id: $("reg-supervisor").value || null,
    password: $("reg-password").value
  };

  setLoading("signup-btn", true);
  try {
    const data = await apiFetch("/api/auth/self-register", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    okEl.innerHTML = `<strong>${data.request_code}</strong> &mdash; ${data.message}`;
    okEl.classList.remove("hidden");
    $("signup-form").reset();
    showToast(`Request ${data.request_code} submitted!`, "success");
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  } finally {
    setLoading("signup-btn", false);
  }
}

async function handleCheckStatus(e) {
  e.preventDefault();
  const q = $("status-query").value.trim();
  const resEl = $("status-result");
  resEl.classList.remove("hidden");
  resEl.textContent = "Checking...";
  try {
    const data = await apiFetch(`/api/auth/self-register/status?q=${encodeURIComponent(q)}`);
    const r = data.request;
    resEl.innerHTML = `<strong>${r.request_code}</strong> (${r.vehicle_no}) &bull; Status: <strong>${r.status}</strong>`;
  } catch (err) {
    resEl.textContent = err.message;
  }
}

function handleLogout() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  $("signin-form").reset();
  showAuth();
  showToast("Signed out safely.", "success");
}

async function init() {
  if (localStorage.getItem("ncrvs_sidebar_collapsed") === "1" && $("app-layout")) {
    $("app-layout").classList.add("collapsed");
  }
  checkApiHealth();
  loadSupervisors();

  const token = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
  if (token) {
    try {
      const data = await apiFetch("/api/auth/me");
      showDashboard(data.user);
      return;
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
    }
  }
  showAuth();
}

Object.assign(window, {
  setAuthMode,
  togglePassword,
  toggleStatusDrawer,
  handleSignIn,
  handleSignUp,
  handleCheckStatus,
  handleLogout,
  switchDashTab,
  toggleSidebar,
  toggleMobileSidebar,
  openBuilderForCurrentRole,
  selectRegRole,
  renderDynamicRegForm,
  handleAadhaarLive,
  handleCreateUser,
  renderUsersList,
  toggleUserActive,
  deleteUser,
  selectBuilderRole,
  moveField,
  quickToggleField,
  deleteField,
  openRoleModal,
  closeRoleModal,
  handleSaveRole,
  deleteRole,
  toggleOptionsInput,
  openFieldModal,
  closeFieldModal,
  handleSaveField
});

document.addEventListener("DOMContentLoaded", init);
