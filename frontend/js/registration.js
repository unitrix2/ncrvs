// ==================== REGISTRATION PAGE (UNIFIED FORM) ====================
function getUnifiedRegFields() {
  const riderFields = (state.fieldsByRole["RIDER"] || []).filter((f) => Number(f.is_enabled) === 1);
  if (riderFields.length) return riderFields;
  return (state.fieldsByRole[state.activeRegRole] || []).filter((f) => Number(f.is_enabled) === 1);
}

function renderRolePills() {
  const host = $("reg-role-pills");
  if (!host) return;
  const roles = state.roles.filter((r) => r.role_key !== "SUPER_ADMIN");
  host.innerHTML = roles
    .map((r) => {
      const active = r.role_key === state.activeRegRole ? "active" : "";
      const cnt = state.users.filter((u) => u.role === r.role_key || (r.role_key === "RIDER" && u.vehicles && u.vehicles.length > 0)).length;
      return `<button type="button" class="role-pill ${active}" onclick="selectRegRole('${esc(r.role_key)}')">
        <span>${esc(r.role_name)}</span>
        <span class="pill-cnt">${cnt}</span>
      </button>`;
    })
    .join("");
  const roleObj = state.roles.find((r) => r.role_key === state.activeRegRole);
  const submitTxt = $("reg-submit-btn")?.querySelector(".btn-text");
  if (submitTxt) submitTxt.textContent = roleObj ? `Register as ${roleObj.role_name}` : "Register User";
}

async function selectRegRole(roleKey) {
  state.activeRegRole = roleKey;
  renderRolePills();
  const roleObj = state.roles.find((r) => r.role_key === roleKey);
  if ($("reg-form-title")) $("reg-form-title").textContent = roleObj ? `Register Depot User · ${roleObj.role_name}` : "Register Depot User";
}

function renderDynamicRegForm() {
  const grid = $("dynamic-fields-grid");
  const errEl = $("reg-form-error");
  if (errEl) errEl.classList.add("hidden");
  if (!grid) return;

  const roleObj = state.roles.find((r) => r.role_key === state.activeRegRole);
  if ($("reg-form-title")) $("reg-form-title").textContent = roleObj ? `Register Depot User · ${roleObj.role_name}` : "Register Depot User";
  if ($("reg-form-sub")) $("reg-form-sub").textContent = "Quick-Create: Only Full Name is mandatory — Mobile, Vehicle, Category & other fields are optional.";

  const fields = getUnifiedRegFields();
  if (!fields.length) {
    grid.innerHTML = `<div class="muted-sm full-span">No visible fields configured. Click "Customize Fields" to add fields.</div>`;
    return;
  }

  grid.innerHTML = fields
    .map((f) => {
      const isNameField = f.field_key === "full_name";
      const reqStar = isNameField ? " *" : "";
      const reqAttr = isNameField ? "required" : "";
      const id = `dyn_${f.field_key}`;
      const spanClass = f.field_type === "textarea" ? "full-span" : "";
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

      return `<div class="field ${spanClass}" id="field_wrap_${esc(f.field_key)}">
        <label for="${esc(id)}">${esc(f.label)}${reqStar}</label>
        <div class="dyn-control-host">${controlHtml}</div>
      </div>`;
    })
    .join("");
  enhanceAllSelects(grid);
  applyConditionalRules();
  applyTaxonomyCascade("dyn_", grid);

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
}
