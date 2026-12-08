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

    localStorage.removeItem("ncrvs_active_tab");
    showToast(`Welcome, ${data.user.full_name}!`, "success");
    showDashboard(data.user);
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  } finally {
    setLoading("signin-btn", false);
  }
}

let selfRegFieldsCache = [];
let selfRegFirmsCache = [];
let selfRegApproversCache = [];
let selfRegShowApprover = true;
let selfRegApproverAdminMode = "none";

function getFirmsList() {
  return state.firms.length ? state.firms : selfRegFirmsCache;
}

function getApproversList() {
  if (state.users.length) {
    return state.users.filter((u) => {
      if (Number(u.is_active) !== 1) return false;
      if (u.role === "SUPERVISOR") return true;
      try { return !!JSON.parse(u.permissions_json || "{}").approve_requests; } catch { return false; }
    });
  }
  return selfRegApproversCache;
}

function buildFilteredApproverOptions(prefix) {
  const catEl = $(`${prefix}category`);
  const catValRaw = catEl ? getFieldValue(catEl) : "";
  const beh = getCategoryBehavior(catValRaw);
  const firmEl = $(`${prefix}firm_id`);
  const deptEl = $(`${prefix}department`);
  const deptVal = ((beh === "contractor" && firmEl ? getFieldValue(firmEl) : "") || (deptEl ? getFieldValue(deptEl) : "")).trim();

  const allApprovers = getApproversList();
  const approverMatchesScope = (a, catRaw, behType, dVal, firmIdVal) => {
    let scope = a.approval_scope || null;
    if (!scope && a.extra_data_json) {
      try { scope = JSON.parse(a.extra_data_json).approval_scope || null; } catch {}
    }
    if (scope && scope.enabled) {
      const cats = Array.isArray(scope.categories) ? scope.categories.map((c) => String(c).toLowerCase()) : [];
      const depts = Array.isArray(scope.departments) ? scope.departments.map((d) => String(d).toLowerCase()) : [];
      const firms = Array.isArray(scope.firm_ids) ? scope.firm_ids : [];
      const catOk = !cats.length || cats.includes("all") || (catRaw && cats.includes(catRaw.toLowerCase()));
      if (!catOk) return false;
      if (behType === "contractor") {
        if (firms.includes("all")) return true;
        if (firmIdVal && firms.map(Number).includes(Number(firmIdVal))) return true;
        if (!firms.length && depts.includes("all")) return true;
        return false;
      }
      if (behType === "railway") {
        if (depts.includes("all")) return true;
        return !!(dVal && depts.some((d) => d === dVal.toLowerCase() || d.includes(dVal.toLowerCase()) || dVal.toLowerCase().includes(d)));
      }
      return true;
    }
    if (behType === "contractor") {
      return !!(firmIdVal && Number(a.firm_id) === Number(firmIdVal));
    }
    if (behType === "railway") {
      return !a.firm_id && !!(dVal && String(a.department || "").toLowerCase().includes(dVal.toLowerCase()));
    }
    return true;
  };

  let filtered = [];
  if (beh === "contractor") {
    if (deptVal) {
      const firmObj = getFirmsList().find((f) => f.firm_name.toLowerCase() === deptVal.toLowerCase() || String(f.id) === deptVal);
      if (firmObj) {
        filtered = allApprovers.filter((a) => approverMatchesScope(a, catValRaw, "contractor", deptVal, firmObj.id));
      }
    }
  } else if (beh === "railway") {
    if (deptVal) {
      filtered = allApprovers.filter((a) => approverMatchesScope(a, catValRaw, "railway", deptVal, null));
    }
  } else if (catValRaw) {
    filtered = allApprovers.filter((a) => approverMatchesScope(a, catValRaw, beh, deptVal, null));
  }

  const adminMode = selfRegApproverAdminMode || "none";
  const adminOpt = `<option value="ADMIN">Depot Command (Super Admin)</option>`;

  let placeholder = "Select Approver";
  if (!catValRaw) placeholder = "Select Category first";
  else if (!deptVal && (beh === "contractor" || beh === "railway")) {
    placeholder = beh === "contractor" ? "Select Firm first" : "Select Department first";
  }

  let html = `<option value="">${placeholder}</option>`;
  if (adminMode === "top") html += adminOpt;
  filtered.forEach((a) => {
    const tag = a.firm_id ? "Firm Senior" : (a.designation || "Supervisor");
    html += `<option value="${esc(a.id)}">${esc(a.full_name)} (${esc(tag)})</option>`;
  });
  if (adminMode === "bottom") html += adminOpt;
  return html;
}

async function loadSelfRegConfig() {
  try {
    const res = await apiFetch("/api/public/self-reg-config");
    const s = res.settings || {};
    selfRegFieldsCache = res.fields || [];
    selfRegFirmsCache = res.firms || [];
    if (res.master_lists && typeof res.master_lists === "object") {
      state.masterLists = { ...state.masterLists, ...res.master_lists };
    }
    if (res.master_taxonomy && Array.isArray(res.master_taxonomy.nodes)) {
      state.masterTaxonomy = res.master_taxonomy;
    }
    selfRegApproversCache = res.approvers || res.supervisors || [];
    selfRegShowApprover = s.self_reg_show_supervisor !== false;
    selfRegApproverAdminMode = s.self_reg_approver_admin_mode || "none";

    if ($("sr-title")) $("sr-title").textContent = s.self_reg_title || "Register Vehicle";
    if ($("sr-subtitle")) $("sr-subtitle").textContent = s.self_reg_subtitle || "";

    const enabled = s.self_reg_enabled !== false;
    if ($("sr-disabled-banner")) $("sr-disabled-banner").classList.toggle("hidden", enabled);
    if ($("signup-form")) $("signup-form").classList.toggle("hidden", !enabled);

    renderSelfRegFormFields();
    enhanceAllSelects(document);
  } catch {
    // fallback
  }
}

function renderSelfRegFormFields() {
  const grid = $("sr-fields-grid");
  if (!grid) return;
  const visibleFields = selfRegFieldsCache.filter((f) => selfRegShowApprover || f.field_type !== "approver");
  if (!visibleFields.length) {
    grid.innerHTML = `<div class="muted-sm full-span">No fields configured.</div>`;
    return;
  }

  const regularFields = visibleFields.filter((f) => f.field_type !== "photo");
  const photoFields = visibleFields.filter((f) => f.field_type === "photo");

  const renderSrField = (f) => {
    const reqStar = Number(f.is_required) === 1 ? " *" : "";
    const reqAttr = Number(f.is_required) === 1 ? "required" : "";
    const id = `sr_dyn_${f.field_key}`;
    const isPermFull = f.field_type === "textarea";
    const spanClass = isPermFull ? "full-span" : "";
    const permAttr = isPermFull ? ' data-perm-full="1"' : "";
    let opts = [];
    try { opts = JSON.parse(f.options_json || "[]"); } catch { opts = []; }

    let controlHtml = "";
    if (f.field_type === "select" || f.field_type === "firm_select" || f.field_type === "approver") {
      controlHtml = buildDynamicControlHtml(f, null, null, null, null, "sr_dyn_");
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

    return `<div class="field ${spanClass}" id="sr_wrap_${esc(f.field_key)}"${permAttr}>
      <label for="${esc(id)}">${esc(f.label)}${reqStar}</label>
      <div class="dyn-control-host">${controlHtml}</div>
    </div>`;
  };

  const regHtml = regularFields.map(renderSrField).join("");
  const photoHtml = photoFields.length
    ? `<div class="photo-fields-row full-span">${photoFields.map(renderSrField).join("")}</div>`
    : "";
  grid.innerHTML = regHtml + photoHtml;

  enhanceAllSelects(grid);
  applySelfRegConditionalRules();
  applyTaxonomyCascade("sr_dyn_", grid);
  balanceGridColumns(grid);
  grid.querySelectorAll("input, select, textarea").forEach((inp) => {
    inp.addEventListener("change", () => {
      applySelfRegConditionalRules();
      applyTaxonomyCascade("sr_dyn_", grid);
    });
    if (inp.tagName !== "SELECT") inp.addEventListener("input", applySelfRegConditionalRules);
  });
}

function applySelfRegConditionalRules() {
  const taxControlled = getTaxonomyControlledKeys();
  const hasCatField = !!$("sr_dyn_category");
  for (const f of selfRegFieldsCache) {
    if (f.field_type === "approver") {
      const apSel = $(`sr_dyn_${f.field_key}`);
      if (apSel) {
        const prev = apSel.value;
        apSel.innerHTML = buildFilteredApproverOptions("sr_dyn_");
        if (prev) apSel.value = prev;
        syncCustomSelect(apSel);
      }
    }
    if (hasCatField && taxControlled.has(f.field_key)) continue;

    let rules = {};
    try { rules = JSON.parse(f.rules_json || "{}"); } catch { rules = {}; }
    if (!rules.depends_on || !Array.isArray(rules.cases) || !rules.cases.length) continue;

    const wrap = $(`sr_wrap_${f.field_key}`);
    const parentEl = $(`sr_dyn_${rules.depends_on}`);
    if (!wrap || !parentEl) continue;

    const parentVal = getFieldValue(parentEl).toLowerCase();
    const matched = rules.cases.find((c) => String(c.when || "").trim().toLowerCase() === parentVal);

    if (matched && matched.action === "hide") {
      wrap.classList.add("hidden");
      const cur = $(`sr_dyn_${f.field_key}`);
      if (cur) cur.value = "";
      continue;
    }

    wrap.classList.remove("hidden");
    const host = wrap.querySelector(".dyn-control-host");
    if (!host) continue;

    const targetSig = matched
      ? `${matched.input_mode}|${(matched.options || []).join(",")}|${matched.placeholder || ""}`
      : `DEFAULT|${f.field_type}`;

    if (wrap.dataset.condSig === targetSig) continue;
    wrap.dataset.condSig = targetSig;

    const id = `sr_dyn_${f.field_key}`;
    const mode = matched ? matched.input_mode : f.field_type;
    const opts = matched ? (matched.options || []) : (() => { try { return JSON.parse(f.options_json || "[]"); } catch { return []; } })();
    const ph = matched ? (matched.placeholder || "") : (f.placeholder || "");

    if (mode === "select") {
      host.innerHTML = `<div class="input-wrap no-icon">
        <select id="${esc(id)}" data-field-key="${esc(f.field_key)}">
          <option value="">Select ${esc(f.label)}</option>
          ${opts.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}
        </select>
      </div>`;
    } else if (mode === "firm_select") {
      const firms = getFirmsList();
      host.innerHTML = `<div class="input-wrap no-icon">
        <select id="${esc(id)}" data-field-key="${esc(f.field_key)}">
          <option value="">Select Contractor Firm</option>
          ${firms.map((fm) => `<option value="${esc(fm.firm_name)}">${esc(fm.firm_name)}</option>`).join("")}
        </select>
      </div>`;
    } else {
      const inputType = ["number", "date"].includes(mode) ? mode : "text";
      host.innerHTML = `<div class="input-wrap no-icon">
        <input id="${esc(id)}" data-field-key="${esc(f.field_key)}" type="${inputType}" placeholder="${esc(ph)}" />
      </div>`;
    }

    const oldOther = wrap.querySelector(".cselect-other-wrap");
    if (oldOther) oldOther.remove();
    enhanceAllSelects(host);
    host.querySelectorAll("input, select, textarea").forEach((inp) => {
      inp.addEventListener("change", applySelfRegConditionalRules);
    });
  }
  balanceGridColumns($("sr-fields-grid"));
}

async function handleSignUp(e) {
  e.preventDefault();
  const errEl = $("signup-error");
  const okEl = $("signup-success");
  errEl.classList.add("hidden");
  okEl.classList.add("hidden");

  const dataPayload = {};
  for (const f of selfRegFieldsCache) {
    const wrap = $(`sr_wrap_${f.field_key}`);
    if (wrap && wrap.classList.contains("hidden")) continue;
    const el = $(`sr_dyn_${f.field_key}`);
    if (!el) continue;
    const val = getFieldValue(el);
    if (Number(f.is_required) === 1 && !val) {
      errEl.textContent = `${f.label} is required.`;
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
    dataPayload[f.field_key] = val;
  }

  $("sr-fields-grid")?.querySelectorAll("[data-cascade-field='1']").forEach((el) => {
    const k = el.dataset.fieldKey;
    if (k) dataPayload[k] = getFieldValue(el);
  });

  setLoading("signup-btn", true);
  try {
    const data = await apiFetch("/api/auth/self-register", {
      method: "POST",
      body: JSON.stringify({
        data: dataPayload,
        supervisor_id: $("reg-supervisor")?.value || null
      })
    });
    okEl.innerHTML = `<strong>${data.request_code}</strong> &mdash; ${data.message}`;
    okEl.classList.remove("hidden");
    renderSelfRegFormFields();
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
  localStorage.removeItem("ncrvs_active_tab");
  $("signin-form").reset();
  showAuth();
  showToast("Signed out safely.", "success");
}
