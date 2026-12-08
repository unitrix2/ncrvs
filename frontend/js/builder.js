// ==================== USER TYPES & FIELD BUILDER ====================
function renderBuilderRoles() {
  const host = $("builder-roles-list");
  if (!host) return;
  const roles = state.roles.filter((r) => r.role_key !== "SUPER_ADMIN");
  const allItems = [
    ...roles,
    { role_key: "SELF_REG", role_name: "Self-Registration (Public)", field_count: (state.fieldsByRole.SELF_REG || []).length, user_count: "Public", is_virtual: true }
  ];
  host.innerHTML = allItems
    .map((r) => {
      const active = r.role_key === state.activeBuilderRole ? "active" : "";
      return `<div class="b-role-card ${active}" onclick="selectBuilderRole('${esc(r.role_key)}')">
        <div>
          <strong>${esc(r.role_name)}</strong>
          <span>${esc(r.role_key)} &bull; ${r.field_count || 0} fields${r.is_virtual ? "" : ` &bull; ${r.user_count || 0} users`}</span>
        </div>
        ${r.is_virtual ? "" : `<div class="b-field-actions" onclick="event.stopPropagation()">
          <button type="button" class="btn-icon" title="Edit User Type" onclick="openRoleModal('${esc(r.role_key)}')">&#9998;</button>
          <button type="button" class="btn-icon danger" title="Delete User Type" onclick="deleteRole('${esc(r.role_key)}', '${esc(r.role_name)}')">&times;</button>
        </div>`}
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
  const ok = await openInAppDialog({
    title: "Delete Form Field",
    message: `Delete field "${label}"?`,
    confirmLabel: "Delete Field",
    danger: true
  });
  if (!ok) return;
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
  const ok = await openInAppDialog({
    title: "Delete User Type",
    message: `Delete User Type "${roleName}" and all its fields?`,
    confirmLabel: "Delete Type",
    danger: true
  });
  if (!ok) return;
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

function addConditionRuleRow(rule = {}) {
  const list = $("cond-rules-list");
  if (!list) return;
  const row = document.createElement("div");
  row.className = "cond-rule-row";
  const action = rule.action || "show";
  const mode = rule.input_mode || "select";
  const opts = Array.isArray(rule.options) ? rule.options.join(", ") : (rule.options || "");
  row.innerHTML = `
    <div class="cond-rule-top">
      <input type="text" class="cr-when" placeholder="When parent value = (e.g. Railway Staff)" value="${esc(rule.when || "")}" />
      <select class="cr-action">
        <option value="show" ${action === "show" ? "selected" : ""}>Show Field</option>
        <option value="hide" ${action === "hide" ? "selected" : ""}>Hide Field</option>
      </select>
      <select class="cr-mode">
        <option value="select" ${mode === "select" ? "selected" : ""}>Dropdown</option>
        <option value="firm_select" ${mode === "firm_select" ? "selected" : ""}>Firms Dropdown</option>
        <option value="text" ${mode === "text" ? "selected" : ""}>Text Box</option>
        <option value="number" ${mode === "number" ? "selected" : ""}>Number</option>
        <option value="date" ${mode === "date" ? "selected" : ""}>Date</option>
      </select>
      <button type="button" class="btn-icon danger" onclick="this.closest('.cond-rule-row').remove()">&times;</button>
    </div>
    <div class="cond-rule-bottom">
      <input type="text" class="cr-options" placeholder="Dropdown options (comma separated)" value="${esc(opts)}" />
      <input type="text" class="cr-placeholder" placeholder="Placeholder hint" value="${esc(rule.placeholder || "")}" />
    </div>
  `;
  list.appendChild(row);
}

function openFieldModal(fieldId = null) {
  const fields = state.fieldsByRole[state.activeBuilderRole] || [];
  const existing = fieldId ? fields.find((f) => f.id === fieldId) : null;
  $("field-edit-id").value = existing ? existing.id : "";
  $("field-modal-title").textContent = existing ? `Edit Field (${existing.label})` : "Add Registration Field";
  $("field-label-input").value = existing ? existing.label : "";
  $("field-type-input").value = existing ? existing.field_type : "text";
  syncCustomSelect($("field-type-input"));
  $("field-placeholder-input").value = existing ? existing.placeholder || "" : "";
  let opts = [];
  if (existing) {
    try { opts = JSON.parse(existing.options_json || "[]"); } catch { opts = []; }
  }
  $("field-options-input").value = opts.join(", ");
  $("field-required-input").checked = existing ? Number(existing.is_required) === 1 : false;
  $("field-enabled-input").checked = existing ? Number(existing.is_enabled) === 1 : true;

  // Populate Depends-On dropdown + conditional rules
  const depSel = $("field-depends-on");
  depSel.innerHTML = `<option value="">None (Always use default type above)</option>` +
    fields
      .filter((f) => !existing || f.field_key !== existing.field_key)
      .map((f) => `<option value="${esc(f.field_key)}">${esc(f.label)} (${esc(f.field_key)})</option>`)
      .join("");

  let rules = {};
  if (existing) {
    try { rules = JSON.parse(existing.rules_json || "{}"); } catch { rules = {}; }
  }
  depSel.value = rules.depends_on || "";
  syncCustomSelect(depSel);

  $("cond-rules-list").innerHTML = "";
  (rules.cases || []).forEach((c) => addConditionRuleRow(c));

  toggleOptionsInput();
  $("field-modal").classList.remove("hidden");
}

function closeFieldModal() {
  $("field-modal").classList.add("hidden");
}

async function handleSaveField(e) {
  e.preventDefault();
  const editId = $("field-edit-id").value;
  const dependsOn = $("field-depends-on").value;
  const cases = [];
  document.querySelectorAll("#cond-rules-list .cond-rule-row").forEach((row) => {
    const when = row.querySelector(".cr-when").value.trim();
    if (!when) return;
    const optsStr = row.querySelector(".cr-options").value;
    cases.push({
      when,
      action: row.querySelector(".cr-action").value,
      input_mode: row.querySelector(".cr-mode").value,
      options: optsStr.split(",").map((s) => s.trim()).filter(Boolean),
      placeholder: row.querySelector(".cr-placeholder").value.trim(),
      required: false
    });
  });

  const body = {
    label: $("field-label-input").value.trim(),
    field_type: $("field-type-input").value,
    placeholder: $("field-placeholder-input").value.trim(),
    options: $("field-options-input").value,
    is_required: $("field-required-input").checked,
    is_enabled: $("field-enabled-input").checked,
    rules: dependsOn ? { depends_on: dependsOn, cases } : {}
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


// ==================== CONTROL PANEL ROLES GRID & FIELD BUILDER ====================
function renderBuilderRolesGrid() {
  const host = $("builder-roles-grid");
  if (!host) return;
  const roles = state.roles.filter((r) => r.role_key !== "SUPER_ADMIN");
  if (!roles.length) {
    host.innerHTML = `<div class="muted-sm">No user types created yet.</div>`;
    return;
  }
  host.innerHTML = roles
    .map((r) => `<div class="cp-role-card">
      <div>
        <div class="cp-role-top">
          <div>
            <strong>${esc(r.role_name)}</strong>
            <span class="mono">${esc(r.role_key)}</span>
          </div>
          <div class="b-field-actions">
            <button type="button" class="btn-icon" title="Edit User Type" onclick="openRoleModal('${esc(r.role_key)}')">&#9998;</button>
            <button type="button" class="btn-icon danger" title="Delete User Type" onclick="deleteRole('${esc(r.role_key)}', '${esc(r.role_name)}')">&times;</button>
          </div>
        </div>
        <p class="cp-role-desc" style="margin-top:0.55rem;">${esc(r.description || "Custom depot user type")}</p>
      </div>
      <div class="cp-role-foot">
        <span class="muted-sm">${r.field_count || 0} fields &bull; ${r.user_count || 0} users</span>
        <button type="button" class="btn-ghost-sm" onclick="openRoleFieldsFromGrid('${esc(r.role_key)}')">Edit Fields &rarr;</button>
      </div>
    </div>`)
    .join("");
}

function openRoleFieldsFromGrid(roleKey) {
  state.activeBuilderRole = roleKey;
  switchControlPanelTab("fields");
  renderBuilderRoles();
  loadFieldsForRole(roleKey);
}
