// ==================== REGISTRATION PAGE (UNIFIED FORM) ====================
function getUnifiedRegFields() {
  const riderFields = (state.fieldsByRole["RIDER"] || []).filter((f) => Number(f.is_enabled) === 1);
  if (riderFields.length) return riderFields;
  return (state.fieldsByRole[state.activeRegRole] || []).filter((f) => Number(f.is_enabled) === 1);
}

function getRoleMetaVisual(roleKey) {
  if (roleKey === "RIDER") {
    return {
      accent: "rider",
      hint: "Depot staff, vehicle pass & QR entry",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M5 20v-1a7 7 0 0 1 14 0v1"/></svg>`
    };
  }
  if (roleKey === "GUARD") {
    return {
      accent: "guard",
      hint: "Gate QR scanning & entry verification",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>`
    };
  }
  if (roleKey === "ADMIN") {
    return {
      accent: "admin",
      hint: "Approvals, directory & depot control",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3 7h7l-5.5 4.5 2 7L12 16l-6.5 4.5 2-7L2 9h7z"/></svg>`
    };
  }
  return {
    accent: "custom",
    hint: "Custom depot access role",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/></svg>`
  };
}

function renderRolePills() {
  const host = $("reg-role-pills");
  if (!host) return;
  const roles = state.roles.filter((r) => r.role_key !== "SUPER_ADMIN");
  if (!Array.isArray(state.selectedRegRoles) || !state.selectedRegRoles.length) {
    state.selectedRegRoles = [state.activeRegRole || "RIDER"];
  }
  host.innerHTML = roles
    .map((r) => {
      const selected = state.selectedRegRoles.includes(r.role_key);
      const vis = getRoleMetaVisual(r.role_key);
      const cnt = state.users.filter((u) => {
        if (u.role === r.role_key) return true;
        if (r.role_key === "RIDER" && u.vehicles && u.vehicles.length > 0) return true;
        try {
          const ex = JSON.parse(u.extra_data_json || "{}");
          if (Array.isArray(ex.assigned_roles) && ex.assigned_roles.includes(r.role_key)) return true;
        } catch {}
        return false;
      }).length;
      return `<button type="button" class="reg-role-card ${vis.accent} ${selected ? "selected" : ""}" onclick="selectRegRole('${esc(r.role_key)}')">
        <div class="rrc-top">
          <span class="rrc-icon">${vis.icon}</span>
          <span class="rrc-check" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
          </span>
        </div>
        <div class="rrc-body">
          <div class="rrc-name-row">
            <strong>${esc(r.role_name)}</strong>
            <span class="rrc-cnt">${cnt}</span>
          </div>
          <span class="rrc-hint">${esc(r.description || vis.hint)}</span>
        </div>
      </button>`;
    })
    .join("");

  const submitTxt = $("reg-submit-btn")?.querySelector(".btn-text");
  if (submitTxt) {
    const names = state.selectedRegRoles
      .map((rk) => state.roles.find((r) => r.role_key === rk)?.role_name || rk)
      .filter(Boolean);
    submitTxt.textContent = names.length > 1
      ? `Register User (${names.join(" + ")})`
      : `Register as ${names[0] || "User"}`;
  }
}

async function selectRegRole(roleKey) {
  if (!Array.isArray(state.selectedRegRoles)) state.selectedRegRoles = ["RIDER"];
  const idx = state.selectedRegRoles.indexOf(roleKey);
  if (idx >= 0) {
    if (state.selectedRegRoles.length > 1) {
      state.selectedRegRoles.splice(idx, 1);
    }
  } else {
    state.selectedRegRoles.push(roleKey);
  }
  const priority = ["ADMIN", "SUPERVISOR", "GUARD", "RIDER"];
  state.activeRegRole = priority.find((k) => state.selectedRegRoles.includes(k)) || state.selectedRegRoles[0] || "RIDER";
  renderRolePills();
}

function renderDynamicRegForm() {
  const grid = $("dynamic-fields-grid");
  const errEl = $("reg-form-error");
  if (errEl) errEl.classList.add("hidden");
  if (!grid) return;

  if ($("reg-form-title")) $("reg-form-title").textContent = "New User Registration";
  if ($("reg-form-sub")) $("reg-form-sub").textContent = "Enter personnel & vehicle details below. Only Full Name is mandatory.";

  const fields = getUnifiedRegFields();
  if (!fields.length) {
    grid.innerHTML = `<div class="muted-sm full-span">No visible fields configured. Click "Customize Fields" to add fields.</div>`;
    return;
  }

  const regularFields = fields.filter((f) => f.field_type !== "photo");
  const photoFields = fields.filter((f) => f.field_type === "photo");

  const renderRegField = (f) => {
    const isNameField = f.field_key === "full_name";
    const reqStar = isNameField ? " *" : "";
    const reqAttr = isNameField ? "required" : "";
    const id = `dyn_${f.field_key}`;
    const spanClass = f.field_type === "textarea" ? "full-span" : "";
    const permAttr = f.field_type === "textarea" ? ' data-perm-full="1"' : "";
    let opts = [];
    try { opts = JSON.parse(f.options_json || "[]"); } catch { opts = []; }

    let controlHtml = "";
    if (f.field_type === "select" || f.field_type === "firm_select" || f.field_type === "approver") {
      controlHtml = buildDynamicControlHtml(f);
    } else if (f.field_type === "textarea") {
      controlHtml = `<div class="input-wrap no-icon">
        <textarea id="${esc(id)}" data-field-key="${esc(f.field_key)}" placeholder="${esc(f.placeholder)}" ${reqAttr}></textarea>
      </div>`;
    } else if (f.field_type === "aadhaar") {
      controlHtml = `<div class="input-wrap no-icon">
        <input id="${esc(id)}" data-field-key="${esc(f.field_key)}" type="text" maxlength="12" inputmode="numeric"
          placeholder="${esc(f.placeholder || "12-digit Aadhaar")}"
          oninput="handleAadhaarLive(this)" ${reqAttr} />
        <span class="aadhaar-status-icon hidden" id="${esc(id)}_icon"></span>
      </div>`;
    } else if (f.field_type === "photo") {
      controlHtml = buildPhotoControlHtml(id, f, reqAttr);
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

    return `<div class="field ${spanClass}" id="field_wrap_${esc(f.field_key)}"${permAttr}>
      <label for="${esc(id)}">${esc(f.label)}${reqStar}</label>
      <div class="dyn-control-host">${controlHtml}</div>
    </div>`;
  };

  const regHtml = regularFields.map(renderRegField).join("");
  const photoHtml = photoFields.length
    ? `<div class="photo-fields-row full-span">${photoFields.map(renderRegField).join("")}</div>`
    : "";
  grid.innerHTML = regHtml + photoHtml;
  enhanceAllSelects(grid);
  applyConditionalRules();
  applyTaxonomyCascade("dyn_", grid);
  balanceGridColumns(grid);

  // Bind conditional rules evaluation on any field change
  grid.querySelectorAll("input, select, textarea").forEach((inp) => {
    inp.addEventListener("change", () => {
      applyConditionalRules();
      applyTaxonomyCascade("dyn_", grid);
    });
    if (inp.tagName !== "SELECT") inp.addEventListener("input", applyConditionalRules);
  });
}

function getMasterListKeyForField(fieldKey) {
  const k = String(fieldKey || "").toLowerCase();
  if (k === "category" || k === "staff_category") return "categories";
  if (k === "department" || k === "dept" || k === "section") return "departments";
  if (k === "designation") return "designations";
  if (k === "vehicle_type") return "vehicle_types";
  return null;
}

function getMergedMasterOptions(fieldKey, rawOpts = []) {
  const mk = getMasterListKeyForField(fieldKey);
  if (!mk) return rawOpts;
  // STRICT Single Source of Truth: never merge stale form_fields options!
  if (mk === "vehicle_types") {
    const vt = state.masterTaxonomy?.vehicle_types || state.masterLists?.vehicle_types || [];
    return [...new Set(vt.map((x) => String(x || "").trim()).filter(Boolean))];
  }
  if (mk === "categories") {
    const nodes = state.masterTaxonomy?.nodes || [];
    const cats = nodes.length ? nodes.map((n) => n.label) : (state.masterLists?.categories || []);
    return [...new Set(cats.map((x) => String(x || "").trim()).filter(Boolean))];
  }
  const master = state.masterLists?.[mk] || [];
  return [...new Set(master.map((x) => String(x || "").trim()).filter(Boolean))];
}

function buildDynamicControlHtml(f, overrideMode = null, overrideOptions = null, overridePlaceholder = null, overrideReq = null, prefix = "dyn_") {
  const id = `${prefix}${f.field_key}`;
  const mode = overrideMode || f.field_type;
  const placeholder = overridePlaceholder !== null ? overridePlaceholder : (f.placeholder || "");
  const isReq = overrideReq !== null ? overrideReq : (Number(f.is_required) === 1);
  const reqAttr = isReq ? "required" : "";
  let opts = overrideOptions;
  if (!Array.isArray(opts)) {
    try { opts = JSON.parse(f.options_json || "[]"); } catch { opts = []; }
  }
  opts = getMergedMasterOptions(f.field_key, opts);

  if (mode === "select") {
    return `<div class="input-wrap no-icon">
      <select id="${esc(id)}" data-field-key="${esc(f.field_key)}" ${reqAttr}>
        <option value="">Select ${esc(f.label)}</option>
        ${opts.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}
      </select>
    </div>`;
  }
  if (mode === "firm_select") {
    const firms = getFirmsList();
    return `<div class="input-wrap no-icon">
      <select id="${esc(id)}" data-field-key="${esc(f.field_key)}" ${reqAttr}>
        <option value="">Select Contractor Firm</option>
        ${firms.map((fm) => `<option value="${esc(fm.firm_name)}">${esc(fm.firm_name)}</option>`).join("")}
      </select>
    </div>`;
  }
  if (mode === "approver") {
    return `<div class="input-wrap no-icon">
      <select id="${esc(id)}" data-field-key="${esc(f.field_key)}" ${reqAttr}>
        ${buildFilteredApproverOptions(prefix)}
      </select>
    </div>`;
  }
  const inputType = ["number", "date"].includes(mode) ? mode : "text";
  return `<div class="input-wrap no-icon">
    <input id="${esc(id)}" data-field-key="${esc(f.field_key)}" type="${inputType}" placeholder="${esc(placeholder)}" ${reqAttr} />
  </div>`;
}

function getCategoryBehavior(catLabel) {
  const lbl = String(catLabel || "").trim().toLowerCase();
  if (!lbl) return "";
  const node = (state.masterTaxonomy?.nodes || []).find((n) => n.label.toLowerCase() === lbl);
  if (node?.behavior) return node.behavior;
  if (/contract|vendor/i.test(lbl)) return "contractor";
  if (/visitor/i.test(lbl)) return "visitor";
  return "railway";
}

function getTaxonomyControlledKeys() {
  const keys = new Set(["department", "dept", "section", "designation", "firm_id"]);
  const walk = (sfs) => {
    for (const sf of sfs || []) {
      if (sf.key) keys.add(sf.key);
      for (const it of sf.items || []) walk(it.sub_fields);
    }
  };
  for (const n of state.masterTaxonomy?.nodes || []) walk(n.sub_fields);
  return keys;
}

function applyConditionalRules() {
  const fields = (state.fieldsByRole[state.activeRegRole] || []).filter((f) => Number(f.is_enabled) === 1);
  const taxControlled = getTaxonomyControlledKeys();
  const hasCatField = !!$("dyn_category");
  for (const f of fields) {
    if (f.field_type === "approver") {
      const apSel = $(`dyn_${f.field_key}`);
      if (apSel) {
        const prev = apSel.value;
        apSel.innerHTML = buildFilteredApproverOptions("dyn_");
        if (prev) apSel.value = prev;
        syncCustomSelect(apSel);
      }
    }
    if (hasCatField && taxControlled.has(f.field_key)) continue;
    let rules = {};
    try { rules = JSON.parse(f.rules_json || "{}"); } catch { rules = {}; }
    if (!rules.depends_on || !Array.isArray(rules.cases) || !rules.cases.length) continue;

    const wrap = $(`field_wrap_${f.field_key}`);
    const parentEl = $(`dyn_${rules.depends_on}`);
    if (!wrap || !parentEl) continue;

    const parentVal = getFieldValue(parentEl).toLowerCase();
    const matched = rules.cases.find((c) => String(c.when || "").trim().toLowerCase() === parentVal);

    if (matched && matched.action === "hide") {
      wrap.classList.add("hidden");
      const cur = $(`dyn_${f.field_key}`);
      if (cur) cur.value = "";
      continue;
    }

    wrap.classList.remove("hidden");
    const host = wrap.querySelector(".dyn-control-host");
    if (!host) continue;

    const targetSig = matched
      ? `${matched.input_mode}|${(matched.options || []).join(",")}|${matched.placeholder || ""}|${matched.required ? 1 : 0}`
      : `DEFAULT|${f.field_type}`;

    if (wrap.dataset.condSig === targetSig) continue;
    wrap.dataset.condSig = targetSig;

    const lbl = wrap.querySelector("label");
    if (matched) {
      if (lbl) lbl.textContent = `${f.label}${matched.required ? " *" : ""}`;
      host.innerHTML = buildDynamicControlHtml(f, matched.input_mode, matched.options || [], matched.placeholder || "", !!matched.required);
    } else {
      if (lbl) lbl.textContent = `${f.label}${Number(f.is_required) === 1 ? " *" : ""}`;
      host.innerHTML = buildDynamicControlHtml(f);
    }
    // Remove stale other-wrap if any
    const oldOther = wrap.querySelector(".cselect-other-wrap");
    if (oldOther) oldOther.remove();
    enhanceAllSelects(host);
    host.querySelectorAll("input, select, textarea").forEach((inp) => {
      inp.addEventListener("change", applyConditionalRules);
    });
  }
  balanceGridColumns($("dynamic-fields-grid"));
}
