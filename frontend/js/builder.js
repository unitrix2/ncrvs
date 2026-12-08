// ==================== USER TYPES & FIELD BUILDER ====================
let builderMatrixFilter = "ALL";

function setBuilderMatrixFilter(filterKey) {
  builderMatrixFilter = filterKey || "ALL";
  renderBuilderFields();
}

function getFieldTypeIconSvg(fieldType) {
  const t = String(fieldType || "text").toLowerCase();
  if (t === "tel") return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
  if (t === "vehicle_no") return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="10" width="18" height="7" rx="2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/><path d="M5 10l2-5h10l2 5"/></svg>`;
  if (t === "photo") return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`;
  if (t === "aadhaar") return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="12" r="2"/><line x1="14" y1="10" x2="18" y2="10"/><line x1="14" y1="14" x2="18" y2="14"/></svg>`;
  if (t === "select" || t === "firm_select" || t === "approver") return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><polyline points="8 10 12 14 16 10"/></svg>`;
  if (t === "password") return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="16" y2="12"/><line x1="4" y1="17" x2="12" y2="17"/></svg>`;
}

function getMergedMatrixFields() {
  const riderList = state.fieldsByRole.RIDER || [];
  const selfList = state.fieldsByRole.SELF_REG || [];
  const byKey = new Map();

  for (const f of riderList) {
    byKey.set(f.field_key, { field_key: f.field_key, sample: f, rider: f, self: null });
  }
  for (const f of selfList) {
    if (byKey.has(f.field_key)) {
      byKey.get(f.field_key).self = f;
    } else {
      byKey.set(f.field_key, { field_key: f.field_key, sample: f, rider: null, self: f });
    }
  }
  return [...byKey.values()];
}

function renderBuilderRoles() {
  const host = $("builder-roles-list");
  if (!host) return;
  if (!["MATRIX", "RIDER", "SELF_REG"].includes(state.activeBuilderRole)) {
    state.activeBuilderRole = "MATRIX";
  }
  const riderFields = state.fieldsByRole.RIDER || [];
  const selfFields = state.fieldsByRole.SELF_REG || [];
  const merged = getMergedMatrixFields();
  const riderVisCnt = riderFields.filter((f) => Number(f.is_enabled) === 1).length;
  const selfVisCnt = selfFields.filter((f) => Number(f.is_enabled) === 1).length;

  const templates = [
    {
      role_key: "MATRIX",
      role_name: "All Fields Matrix (Compare & Sync)",
      meta: `${merged.length} unique fields • Toggle for Unified / Self-Reg`,
      badge: "Compare",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`
    },
    {
      role_key: "RIDER",
      role_name: "Unified Registration Form",
      meta: `Rider, Guard, Admin • ${riderVisCnt}/${riderFields.length} active`,
      badge: "Order",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><polyline points="17 11 19 13 23 9"/></svg>`
    },
    {
      role_key: "SELF_REG",
      role_name: "Public Self-Registration",
      meta: `Public Sign-up & Approvals • ${selfVisCnt}/${selfFields.length} active`,
      badge: "Order",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`
    }
  ];
  host.innerHTML = templates
    .map((t) => {
      const active = t.role_key === state.activeBuilderRole ? "active" : "";
      return `<div class="b-role-card b-tpl-card ${active}" onclick="selectBuilderRole('${esc(t.role_key)}')">
        <span class="b-tpl-ico">${t.icon}</span>
        <div class="b-tpl-info">
          <div class="b-tpl-top">
            <strong>${esc(t.role_name)}</strong>
            <span class="b-tpl-badge">${esc(t.badge)}</span>
          </div>
          <span>${esc(t.meta)}</span>
        </div>
      </div>`;
    })
    .join("");
}

async function selectBuilderRole(roleKey) {
  state.activeBuilderRole = roleKey;
  renderBuilderRoles();
  if (roleKey === "MATRIX") {
    await Promise.all([loadFieldsForRole("RIDER"), loadFieldsForRole("SELF_REG")]);
    renderBuilderFields();
    return;
  }
  await loadFieldsForRole(roleKey);
}

async function toggleMatrixFieldForm(fieldKey, targetRole) {
  const merged = getMergedMatrixFields();
  const entry = merged.find((x) => x.field_key === fieldKey);
  if (!entry) return;
  const existing = targetRole === "RIDER" ? entry.rider : entry.self;

  try {
    if (existing) {
      const nextEnabled = Number(existing.is_enabled) !== 1;
      await apiFetch(`/api/admin/fields/${existing.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_enabled: nextEnabled })
      });
      existing.is_enabled = nextEnabled ? 1 : 0;
      showToast(`${entry.sample.label}: ${nextEnabled ? "Enabled" : "Disabled"} in ${targetRole === "RIDER" ? "Unified Form" : "Self-Registration"}`, "success");
    } else {
      const src = entry.sample;
      let opts = [];
      try { opts = JSON.parse(src.options_json || "[]"); } catch { opts = []; }
      let rules = {};
      try { rules = JSON.parse(src.rules_json || "{}"); } catch { rules = {}; }
      await apiFetch(`/api/admin/roles/${encodeURIComponent(targetRole)}/fields`, {
        method: "POST",
        body: JSON.stringify({
          field_key: src.field_key,
          label: src.label,
          field_type: src.field_type,
          placeholder: src.placeholder || "",
          is_required: Number(src.is_required) === 1,
          is_enabled: true,
          options: opts,
          rules
        })
      });
      await loadFieldsForRole(targetRole);
      showToast(`Added '${src.label}' to ${targetRole === "RIDER" ? "Unified Form" : "Self-Registration"}`, "success");
    }
    renderBuilderRoles();
    renderBuilderFields();
    renderDynamicRegForm();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function renderBuilderFields() {
  const host = $("builder-fields-list");
  if (!host) return;

  if (state.activeBuilderRole === "MATRIX") {
    $("builder-role-title").textContent = "All Fields Matrix (Unified vs Self-Registration)";
    if ($("builder-role-sub")) {
      $("builder-role-sub").textContent = "See which fields are in both forms or missing in one, and toggle them on/off instantly.";
    }
    const merged = getMergedMatrixFields();
    const withStatus = merged.map((m) => {
      const inRider = !!(m.rider && Number(m.rider.is_enabled) === 1);
      const inSelf = !!(m.self && Number(m.self.is_enabled) === 1);
      const status = (inRider && inSelf) ? "BOTH" : inRider ? "RIDER_ONLY" : inSelf ? "SELF_ONLY" : "HIDDEN";
      return { ...m, inRider, inSelf, status };
    });

    const cntAll = withStatus.length;
    const cntBoth = withStatus.filter((x) => x.status === "BOTH").length;
    const cntRiderOnly = withStatus.filter((x) => x.status === "RIDER_ONLY").length;
    const cntSelfOnly = withStatus.filter((x) => x.status === "SELF_ONLY").length;

    const visibleItems = withStatus.filter((x) => {
      if (builderMatrixFilter === "BOTH") return x.status === "BOTH";
      if (builderMatrixFilter === "RIDER_ONLY") return x.status === "RIDER_ONLY";
      if (builderMatrixFilter === "SELF_ONLY") return x.status === "SELF_ONLY";
      return true;
    });

    const filterBarHtml = `<div class="bm-filter-bar">
      <button type="button" class="bm-pill ${builderMatrixFilter === "ALL" ? "active" : ""}" onclick="setBuilderMatrixFilter('ALL')">All Fields <span>${cntAll}</span></button>
      <button type="button" class="bm-pill both ${builderMatrixFilter === "BOTH" ? "active" : ""}" onclick="setBuilderMatrixFilter('BOTH')">In Both <span>${cntBoth}</span></button>
      <button type="button" class="bm-pill rider-only ${builderMatrixFilter === "RIDER_ONLY" ? "active" : ""}" onclick="setBuilderMatrixFilter('RIDER_ONLY')">Missing in Self-Reg <span>${cntRiderOnly}</span></button>
      <button type="button" class="bm-pill self-only ${builderMatrixFilter === "SELF_ONLY" ? "active" : ""}" onclick="setBuilderMatrixFilter('SELF_ONLY')">Self-Reg Only <span>${cntSelfOnly}</span></button>
    </div>`;

    const rowsHtml = visibleItems.length
      ? visibleItems.map((item) => {
          const f = item.sample;
          const statusTag = item.status === "BOTH"
            ? `<span class="bm-status-tag both">Both Forms</span>`
            : item.status === "RIDER_ONLY"
              ? `<span class="bm-status-tag rider-only">Unified Only</span>`
              : item.status === "SELF_ONLY"
                ? `<span class="bm-status-tag self-only">Self-Reg Only</span>`
                : `<span class="bm-status-tag hidden-both">Hidden</span>`;

          const checkSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`;
          const plusSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`;
          const editTargetId = (item.rider || item.self)?.id;

          return `<div class="bm-row">
            <div class="bm-left">
              <span class="bm-type-ico">${getFieldTypeIconSvg(f.field_type)}</span>
              <div class="bm-meta">
                <div class="bm-title-line">
                  <strong>${esc(f.label)}</strong>
                  ${statusTag}
                </div>
                <span class="mono">${esc(f.field_key)} &bull; ${esc(f.field_type)}</span>
              </div>
            </div>
            <div class="bm-toggles">
              <button type="button" class="bm-form-toggle unified ${item.inRider ? "on" : ""}" title="Toggle in Unified Registration Form" onclick="toggleMatrixFieldForm('${esc(item.field_key)}', 'RIDER')">
                <span class="bm-chk">${item.inRider ? checkSvg : plusSvg}</span>
                <span>Unified Form</span>
              </button>
              <button type="button" class="bm-form-toggle selfreg ${item.inSelf ? "on" : ""}" title="Toggle in Public Self-Registration Form" onclick="toggleMatrixFieldForm('${esc(item.field_key)}', 'SELF_REG')">
                <span class="bm-chk">${item.inSelf ? checkSvg : plusSvg}</span>
                <span>Self-Reg</span>
              </button>
              ${editTargetId ? `<button type="button" class="btn-icon" title="Edit Field" onclick="openFieldModal(${editTargetId})">&#9998;</button>` : ""}
            </div>
          </div>`;
        }).join("")
      : `<div class="muted-sm" style="padding:1rem;">No fields match this filter.</div>`;

    host.innerHTML = `${filterBarHtml}<div class="bm-list">${rowsHtml}</div>`;
    return;
  }

  $("builder-role-title").textContent = state.activeBuilderRole === "SELF_REG"
    ? "Public Self-Registration — Form Fields"
    : "Unified User Registration — Form Fields";
  if ($("builder-role-sub")) {
    $("builder-role-sub").textContent = "Use arrows to set which field appears first or later.";
  }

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
  if (state.activeBuilderRole === "RIDER" || state.activeRegRole === state.activeBuilderRole) renderDynamicRegForm();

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
    if (state.activeBuilderRole === "RIDER" || state.activeRegRole === state.activeBuilderRole) renderDynamicRegForm();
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
  const fields = state.activeBuilderRole === "MATRIX"
    ? [...(state.fieldsByRole.RIDER || []), ...(state.fieldsByRole.SELF_REG || [])]
    : (state.fieldsByRole[state.activeBuilderRole] || []);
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
      const targetRole = state.activeBuilderRole === "MATRIX" ? "RIDER" : state.activeBuilderRole;
      await apiFetch(`/api/admin/roles/${encodeURIComponent(targetRole)}/fields`, {
        method: "POST",
        body: JSON.stringify(body)
      });
      showToast(`Added field "${body.label}".`, "success");
    }
    closeFieldModal();
    if (state.activeBuilderRole === "MATRIX") {
      await Promise.all([loadFieldsForRole("RIDER"), loadFieldsForRole("SELF_REG")]);
    } else {
      await loadFieldsForRole(state.activeBuilderRole);
    }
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
