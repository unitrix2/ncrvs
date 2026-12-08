// ==================== REPORTS & LOGS + PREMIUM EXCELJS EXPORT ====================
let activeReportTab = "gate";
let gateLogsCache = [];
let auditLogsCache = [];
let directoryReportCache = [];
let approvalsReportCache = [];
let reportExportSettings = {
  export_include_user: true,
  export_include_datetime: true,
  export_filename_template: "NCRVS_{report}_{date}_{time}",
  export_aadhaar_format: "masked",
  export_selected_fields: []
};

const EXPORT_FIELD_CATALOG = [
  { key: "user_id", label: "User ID" },
  { key: "full_name", label: "Full Name" },
  { key: "username", label: "Username" },
  { key: "role", label: "Role" },
  { key: "mobile", label: "Mobile" },
  { key: "designation", label: "Designation" },
  { key: "firm_or_dept", label: "Dept / Firm" },
  { key: "is_active", label: "User Status" },
  { key: "vehicle_no", label: "Vehicle No" },
  { key: "vehicle_type", label: "Vehicle Type" },
  { key: "vehicle_model", label: "Vehicle Model" },
  { key: "category", label: "Category" },
  { key: "dl_no", label: "DL No" },
  { key: "pass_status", label: "Pass Status" },
  { key: "is_primary", label: "Primary / Extra" },
  { key: "has_vehicle_photo", label: "Vehicle Photo" },
  { key: "aadhaar_no", label: "Aadhaar Number" },
  { key: "rider_photo", label: "Rider Photo" },
  { key: "created_at", label: "Registered (IST)" }
];

function getExportFieldChoices() {
  const seen = new Set(EXPORT_FIELD_CATALOG.map((f) => f.key));
  const list = [...EXPORT_FIELD_CATALOG];
  const labelMap = getDynamicFieldLabelMap();
  for (const [k, lbl] of Object.entries(labelMap)) {
    if (!seen.has(k) && !["full_name", "mobile", "vehicle_no", "vehicle_type", "designation", "department", "firm_id", "password", "approver_id"].includes(k)) {
      seen.add(k);
      list.push({ key: k, label: lbl });
    }
  }
  return list;
}

function renderExportFieldsSelector(selectedArr = []) {
  const grid = $("cp-exp-fields-grid");
  if (!grid) return;
  const choices = getExportFieldChoices();
  const useAll = !Array.isArray(selectedArr) || !selectedArr.length;
  const selectedSet = new Set(selectedArr || []);
  grid.innerHTML = choices.map((c) => `
    <label class="exp-field-chk">
      <input type="checkbox" class="cp-exp-field-cb" value="${esc(c.key)}" ${useAll || selectedSet.has(c.key) ? "checked" : ""} />
      <span>${esc(c.label)}</span>
    </label>
  `).join("");
}

function toggleAllExportFields(checked) {
  document.querySelectorAll(".cp-exp-field-cb").forEach((cb) => { cb.checked = checked; });
}

function formatAadhaarForExport(rawVal) {
  const digits = String(rawVal || "").replace(/\D/g, "");
  if (!digits) return "";
  if (reportExportSettings.export_aadhaar_format === "full") return digits;
  if (digits.length >= 4) return `XXXX-XXXX-${digits.slice(-4)}`;
  return "XXXX-XXXX";
}

async function loadReportExportSettings() {
  try {
    const res = await apiFetch("/api/reports/export-settings");
    if (res.settings) reportExportSettings = { ...reportExportSettings, ...res.settings };
  } catch {}
}

async function loadExportAdminSettings() {
  try {
    const res = await apiFetch("/api/admin/settings");
    const s = res.settings || {};
    if ($("cp-exp-user")) $("cp-exp-user").checked = s.export_include_user !== "0";
    if ($("cp-exp-dt")) $("cp-exp-dt").checked = s.export_include_datetime !== "0";
    if ($("cp-exp-tpl")) $("cp-exp-tpl").value = s.export_filename_template || "NCRVS_{report}_{date}_{time}";
    if ($("cp-exp-aadhaar")) {
      $("cp-exp-aadhaar").value = s.export_aadhaar_format || "masked";
      syncCustomSelect($("cp-exp-aadhaar"));
    }
    let sel = [];
    try { sel = JSON.parse(s.export_selected_fields || "[]"); } catch { sel = []; }
    renderExportFieldsSelector(sel);
    updateExportPreview();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function buildExportFilename(reportSlug) {
  const parts = getISTParts(new Date());
  const dateStr = parts.date;
  const timeStr = parts.timeFile;
  const userStr = (state.user?.username || "admin").replace(/[^a-zA-Z0-9_-]/g, "");
  const tpl = ($("cp-exp-tpl")?.value || reportExportSettings.export_filename_template || "NCRVS_{report}_{date}_{time}").trim();
  const clean = tpl
    .replace(/\{report\}/gi, reportSlug)
    .replace(/\{date\}/gi, dateStr)
    .replace(/\{time\}/gi, timeStr)
    .replace(/\{user\}/gi, userStr)
    .replace(/[\\/:*?"<>|]/g, "_");
  return `${clean}.xlsx`;
}

function updateExportPreview() {
  if ($("cp-exp-preview")) {
    $("cp-exp-preview").textContent = buildExportFilename("GateLogs");
  }
}

async function handleSaveExportSettings(e) {
  e.preventDefault();
  const checkedFields = Array.from(document.querySelectorAll(".cp-exp-field-cb:checked")).map((cb) => cb.value);
  const aadhaarFmt = $("cp-exp-aadhaar")?.value || "masked";
  const payload = {
    export_include_user: $("cp-exp-user")?.checked ? "1" : "0",
    export_include_datetime: $("cp-exp-dt")?.checked ? "1" : "0",
    export_filename_template: $("cp-exp-tpl")?.value.trim() || "NCRVS_{report}_{date}_{time}",
    export_aadhaar_format: aadhaarFmt,
    export_selected_fields: JSON.stringify(checkedFields)
  };
  try {
    await apiFetch("/api/admin/settings", {
      method: "PUT",
      body: JSON.stringify(payload)
    });
    reportExportSettings = {
      export_include_user: payload.export_include_user === "1",
      export_include_datetime: payload.export_include_datetime === "1",
      export_filename_template: payload.export_filename_template,
      export_aadhaar_format: aadhaarFmt,
      export_selected_fields: checkedFields
    };
    showToast("Export settings saved!", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

function switchReportTab(repTab) {
  activeReportTab = repTab;
  localStorage.setItem("ncrvs_active_rep_tab", repTab);
  document.querySelectorAll('.cp-tab[data-rep]').forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.rep === repTab);
  });
  $("rep-individual-wrap")?.classList.toggle("hidden", repTab !== "individual");
  renderCurrentReport();
}

function openIndividualDossier(value) {
  activeReportTab = "individual";
  document.querySelectorAll('.cp-tab[data-rep]').forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.rep === "individual");
  });
  $("rep-individual-wrap")?.classList.remove("hidden");
  const sel = $("rep-individual-select");
  if (sel && value) {
    sel.value = value;
    syncCustomSelect(sel);
  }
  renderCurrentReport();
}

function populateIndividualReportSelect() {
  const sel = $("rep-individual-select");
  if (!sel) return;
  const prev = sel.value;
  const userOpts = directoryReportCache.map((u) => {
    const vehSummary = (u.vehicles || []).map((v) => v.vehicle_no).join(", ");
    return `<option value="user:${u.id}">${esc(u.full_name)} (@${esc(u.username)})${vehSummary ? ` — ${esc(vehSummary)}` : ""}</option>`;
  });
  const vehOpts = [];
  for (const u of directoryReportCache) {
    for (const v of u.vehicles || []) {
      vehOpts.push(`<option value="veh:${esc(v.vehicle_no)}">${esc(v.vehicle_no)} (${esc(v.vehicle_type || "2W")}) — ${esc(u.full_name)}</option>`);
    }
  }
  sel.innerHTML = `<option value="">Select Rider or Vehicle...</option>
    ${userOpts.length ? `<optgroup label="Riders / Staff">${userOpts.join("")}</optgroup>` : ""}
    ${vehOpts.length ? `<optgroup label="Vehicles">${vehOpts.join("")}</optgroup>` : ""}`;
  if (prev) sel.value = prev;
  enhanceAllSelects($("rep-individual-wrap") || document);
}

function clearReportFilters() {
  if ($("rep-from")) $("rep-from").value = "";
  if ($("rep-to")) $("rep-to").value = "";
  if ($("rep-search")) $("rep-search").value = "";
  loadCurrentReport();
}

async function loadCurrentReport() {
  const from = $("rep-from")?.value || "";
  const to = $("rep-to")?.value || "";
  const qs = new URLSearchParams();
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);

  try {
    const perms = state.user?.permissions || {};
    const isSuper = state.user?.role === "SUPER_ADMIN" || !!perms.all;
    const canGate = isSuper || !!perms.view_gate_logs || !!perms.view_logs_reports || state.user?.role === "SUPERVISOR" || state.user?.role === "GUARD";
    const canAudit = isSuper || !!perms.view_audit_logs;
    const canApprovals = isSuper || !!perms.approve_requests || state.user?.role === "SUPERVISOR";

    document.querySelector('.cp-tab[data-rep="audit"]')?.classList.toggle("hidden", !canAudit);
    document.querySelector('.cp-tab[data-rep="approvals"]')?.classList.toggle("hidden", !canApprovals);

    const jobs = [];
    if (canGate) {
      jobs.push(apiFetch(`/api/reports/gate-logs?${qs}`).then((r) => { gateLogsCache = r.logs || []; }));
      jobs.push(apiFetch("/api/reports/directory").then((r) => { directoryReportCache = r.users || []; }));
    }
    if (canApprovals) {
      jobs.push(apiFetch("/api/approvals?status=ALL").then((r) => { approvalsReportCache = r.requests || []; }));
    }
    if (canAudit) {
      jobs.push(apiFetch(`/api/reports/audit-logs?${qs}`).then((r) => { auditLogsCache = r.logs || []; }));
    }
    await Promise.all(jobs);

    populateIndividualReportSelect();
    $("rep-individual-wrap")?.classList.toggle("hidden", activeReportTab !== "individual");

    if ($("rep-kpi-gate-total")) $("rep-kpi-gate-total").textContent = gateLogsCache.length;
    if ($("rep-kpi-inside")) $("rep-kpi-inside").textContent = gateLogsCache.filter((l) => l.movement_type === "ENTRY" && !l.exit_time).length;
    if ($("rep-kpi-flags")) $("rep-kpi-flags").textContent = gateLogsCache.filter((l) => l.safety_status === "FLAGGED" || Number(l.is_overstay) === 1).length;
    if ($("rep-kpi-audit")) $("rep-kpi-audit").textContent = auditLogsCache.length;

    renderCurrentReport();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function getFlattenedDirectoryRows() {
  const flat = [];
  for (const u of directoryReportCache) {
    let extra = {};
    try { extra = JSON.parse(u.extra_data_json || "{}"); } catch { extra = {}; }
    const vehs = u.vehicles && u.vehicles.length ? u.vehicles : [null];
    for (const v of vehs) {
      flat.push({
        user_id: u.id,
        full_name: u.full_name || "",
        username: u.username || "",
        role: u.role || "",
        mobile: u.mobile || "",
        designation: u.designation || "",
        firm_or_dept: u.firm_name || u.department || "",
        is_active: Number(u.is_active) === 1 ? "ACTIVE" : "DISABLED",
        extra,
        rider_photo: extra.rider_photo || "",
        created_at: u.created_at || "",
        vehicle_no: v ? v.vehicle_no : "—",
        vehicle_type: v ? (v.vehicle_type || "2W") : "—",
        vehicle_model: v ? (v.vehicle_model || "") : "",
        category: v ? (v.category || extra.category || "") : (extra.category || ""),
        dl_no: v ? (v.dl_no || extra.dl_no || "") : (extra.dl_no || ""),
        pass_status: v ? (v.pass_status || "ACTIVE") : "NO VEHICLE",
        has_vehicle_photo: v ? (Number(v.has_vehicle_photo) === 1 || !!v.vehicle_photo || !!extra.vehicle_photo) : !!extra.vehicle_photo,
        is_primary: v ? (Number(v.is_primary) === 1 ? "Primary" : "Extra") : "—"
      });
    }
  }
  return flat;
}

function getDynamicFieldLabelMap() {
  const map = {
    aadhaar_no: "Aadhaar Number",
    dl_no: "DL No",
    rider_photo: "Rider Photo",
    vehicle_photo: "Vehicle Photo",
    vehicle_model: "Vehicle Model",
    category: "Category",
    firm_id: "Contractor Firm"
  };
  for (const list of Object.values(state.fieldsByRole || {})) {
    for (const f of list || []) {
      if (f.field_key && f.label) map[f.field_key] = f.label;
    }
  }
  for (const f of selfRegFieldsCache || []) {
    if (f.field_key && f.label) map[f.field_key] = f.label;
  }
  return map;
}

function formatFieldKeyLabel(key, labelMap) {
  if (labelMap[key]) return labelMap[key];
  return String(key || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function collectExtraKeys(extraObjects, skipKeys = new Set()) {
  const keys = new Set();
  for (const ex of extraObjects) {
    if (!ex || typeof ex !== "object") continue;
    for (const k of Object.keys(ex)) {
      if (!skipKeys.has(k)) keys.add(k);
    }
  }
  return Array.from(keys);
}

function formatExtraValueForExcel(val, key = "") {
  if (key === "aadhaar_no") return formatAadhaarForExport(val);
  const s = String(val ?? "").trim();
  if (!s) return "";
  if (s.startsWith("data:image/") || /photo/i.test(key)) {
    return "Attached";
  }
  return s;
}

function getIndividualDossierData() {
  const selVal = $("rep-individual-select")?.value || "";
  let user = null;
  let targetVeh = "";
  if (selVal.startsWith("user:")) {
    const uid = Number(selVal.slice(5));
    user = directoryReportCache.find((u) => Number(u.id) === uid) || null;
  } else if (selVal.startsWith("veh:")) {
    targetVeh = selVal.slice(4).toUpperCase();
    user = directoryReportCache.find((u) => (u.vehicles || []).some((v) => (v.vehicle_no || "").toUpperCase() === targetVeh)) || null;
  }

  const vehSet = new Set();
  if (targetVeh) vehSet.add(targetVeh);
  if (user) {
    for (const v of user.vehicles || []) {
      if (v.vehicle_no) vehSet.add(v.vehicle_no.toUpperCase());
    }
  }

  const gateLogs = gateLogsCache.filter((l) => {
    if (targetVeh) return (l.vehicle_no || "").toUpperCase() === targetVeh;
    if (user) {
      return Number(l.user_id) === Number(user.id) || vehSet.has((l.vehicle_no || "").toUpperCase());
    }
    return false;
  });

  const approvals = approvalsReportCache.filter((a) => {
    if (targetVeh) return (a.vehicle_no || "").toUpperCase() === targetVeh;
    if (user) {
      return (user.mobile && a.mobile === user.mobile) || vehSet.has((a.vehicle_no || "").toUpperCase());
    }
    return false;
  });

  return { selVal, user, targetVeh, vehicles: user?.vehicles || [], gateLogs, approvals };
}

function getFilteredReportRows(tabOverride = activeReportTab) {
  const q = ($("rep-search")?.value || "").trim().toLowerCase();
  if (tabOverride === "gate") {
    return gateLogsCache.filter((l) => !q ||
      (l.vehicle_no || "").toLowerCase().includes(q) ||
      (l.owner_name || "").toLowerCase().includes(q) ||
      (l.guard_name || "").toLowerCase().includes(q) ||
      (l.firm_name || "").toLowerCase().includes(q) ||
      (l.department || "").toLowerCase().includes(q)
    );
  }
  if (tabOverride === "directory") {
    return getFlattenedDirectoryRows().filter((r) => !q ||
      r.full_name.toLowerCase().includes(q) ||
      r.username.toLowerCase().includes(q) ||
      r.mobile.toLowerCase().includes(q) ||
      r.vehicle_no.toLowerCase().includes(q) ||
      r.firm_or_dept.toLowerCase().includes(q) ||
      r.designation.toLowerCase().includes(q) ||
      r.role.toLowerCase().includes(q)
    );
  }
  if (tabOverride === "approvals") {
    return approvalsReportCache.filter((a) => !q ||
      (a.request_code || "").toLowerCase().includes(q) ||
      (a.full_name || "").toLowerCase().includes(q) ||
      (a.vehicle_no || "").toLowerCase().includes(q) ||
      (a.mobile || "").toLowerCase().includes(q) ||
      (a.linked_firm_name || a.department || "").toLowerCase().includes(q) ||
      (a.status || "").toLowerCase().includes(q)
    );
  }
  if (tabOverride === "audit") {
    return auditLogsCache.filter((a) => !q ||
      (a.actor_username || "").toLowerCase().includes(q) ||
      (a.action || "").toLowerCase().includes(q) ||
      (a.target || "").toLowerCase().includes(q) ||
      (a.details_json || "").toLowerCase().includes(q)
    );
  }
  return [];
}

function renderCurrentReport() {
  const host = $("rep-table-host");
  if (!host) return;

  if (activeReportTab === "individual") {
    const dossier = getIndividualDossierData();
    if (!dossier.selVal || (!dossier.user && !dossier.targetVeh)) {
      host.innerHTML = `<div class="glass-panel muted-sm" style="padding:1.4rem;">
        Select any <strong>Rider / Staff</strong> or <strong>Vehicle Number</strong> from the dropdown above (or click <em>Dossier</em> in the Riders &amp; Vehicles tab) to view their complete profile, attached vehicles, and full Entry/Exit log history.
      </div>`;
      return;
    }

    const u = dossier.user;
    let extra = {};
    try { extra = JSON.parse(u?.extra_data_json || "{}"); } catch { extra = {}; }
    const avatarHtml = extra.rider_photo
      ? `<img src="${esc(extra.rider_photo)}" alt="${esc(u?.full_name || "")}" class="u-avatar-img" onclick="openPhotoLightbox('${esc(extra.rider_photo)}', '${esc(u?.full_name || "Rider")} - Photo')" />`
      : esc((u?.full_name || dossier.targetVeh || "R").charAt(0).toUpperCase());

    const vehBadges = (dossier.vehicles || []).map((v) => `
      <span class="pass-pill">
        <strong class="mono">${esc(v.vehicle_no)}</strong> (${esc(v.vehicle_type || "2W")})${v.vehicle_model ? ` • ${esc(v.vehicle_model)}` : ""}${v.dl_no ? ` • DL: ${esc(v.dl_no)}` : ""} &bull; ${esc(v.pass_status || "ACTIVE")}
      </span>
    `).join("") || `<span class="muted-sm">No registered vehicles</span>`;

    const labelMap = getDynamicFieldLabelMap();
    const skipDossier = new Set(["full_name", "mobile", "vehicle_no", "vehicle_type", "designation", "department", "password", "approver_id", "rider_photo", "vehicle_photo"]);
    const extraChips = Object.entries(extra)
      .filter(([k, v]) => !skipDossier.has(k) && v !== undefined && v !== null && String(v).trim() !== "" && !String(v).startsWith("data:image/"))
      .map(([k, v]) => `<span class="pass-pill">${esc(formatFieldKeyLabel(k, labelMap))}: <strong>${esc(String(v))}</strong></span>`)
      .join("");

    const gateTrs = dossier.gateLogs.map((l) => `<tr>
      <td class="mono">#${l.id}</td>
      <td class="mono" style="font-weight:700;">${esc(l.vehicle_no)}</td>
      <td><span class="u-role-tag ${l.movement_type === "ENTRY" ? "rider" : "admin"}">${esc(l.movement_type)}</span></td>
      <td>${esc(l.gate_name || "Main Gate")}<span class="tbl-sub-txt">${esc(l.guard_name || "—")}</span></td>
      <td><span class="u-role-tag ${l.safety_status === "PASS" ? "rider" : "admin"}">${esc(l.safety_status || "PASS")}</span></td>
      <td class="mono" style="font-size:0.72rem;">In: ${esc(formatIST(l.entry_time))}<span class="tbl-sub-txt">Out: ${l.exit_time ? esc(formatIST(l.exit_time)) : "Inside"}</span></td>
    </tr>`).join("");

    host.innerHTML = `
      <div class="glass-panel dossier-summary-card" style="margin-bottom:1rem;padding:1.15rem 1.25rem;">
        <div class="dossier-head">
          <div class="u-card-identity">
            <div class="u-card-avatar">${avatarHtml}</div>
            <div>
              <h3 style="margin:0;font-size:1.08rem;">${esc(u?.full_name || dossier.targetVeh)}</h3>
              <div class="muted-sm mono">@${esc(u?.username || "—")} &bull; ${esc(u?.role || "RIDER")} &bull; ${esc(u?.mobile || "No Mobile")}</div>
              <div class="muted-sm">${esc(u?.firm_name || u?.department || "No Dept/Firm")}${u?.designation ? ` &bull; ${esc(u.designation)}` : ""}</div>
            </div>
          </div>
          <div class="dossier-stats">
            <span class="u-role-tag ${Number(u?.is_active) === 1 ? "rider" : "admin"}">${Number(u?.is_active) === 1 ? "ACTIVE" : "DISABLED"}</span>
            <span class="pass-pill">Gate Logs: <strong>${dossier.gateLogs.length}</strong></span>
          </div>
        </div>
        <div class="dossier-vehs">
          ${vehBadges}
          ${(u?.has_rider_photo || extra.rider_photo) ? `<button type="button" class="ap-photo-chip" onclick="openUserPhotoLightbox(${u?.id}, 'rider', '${esc(u?.full_name || "Rider")} - Rider Photo')"><span>&#128247; Rider Photo</span></button>` : ""}
          ${(u?.has_vehicle_photo || extra.vehicle_photo || (dossier.vehicles || []).some((v) => v.has_vehicle_photo)) ? `<button type="button" class="ap-photo-chip" onclick="openUserPhotoLightbox(${u?.id}, 'vehicle', '${esc(u?.full_name || "Rider")} - Vehicle Photo')"><span>&#128661; Vehicle Photo</span></button>` : ""}
          ${extraChips}
        </div>
      </div>
      ${dossier.gateLogs.length
        ? `<div class="dir-table-wrap"><table class="dir-table">
            <thead><tr><th>Log</th><th>Vehicle</th><th>Movement</th><th>Gate &amp; Guard</th><th>Safety</th><th>Timing (IST)</th></tr></thead>
            <tbody>${gateTrs}</tbody>
          </table></div>`
        : `<div class="glass-panel muted-sm">No Gate Entry/Exit logs recorded yet for this Rider / Vehicle.</div>`}
    `;
    return;
  }

  const rows = getFilteredReportRows(activeReportTab);
  if (!rows.length) {
    host.innerHTML = `<div class="glass-panel muted-sm">No records found for the selected filter.</div>`;
    return;
  }

  if (activeReportTab === "gate") {
    const trs = rows.map((l) => `<tr>
      <td class="mono" style="font-weight:700;color:#fff;">${esc(l.vehicle_no)}<span class="tbl-sub-txt">${esc(l.vehicle_type || "2W")}</span></td>
      <td><strong>${esc(l.owner_name || "—")}</strong><span class="tbl-sub-txt">${esc(l.firm_name || l.department || l.category || "—")}</span></td>
      <td><span class="u-role-tag ${l.movement_type === "ENTRY" ? "rider" : "admin"}">${esc(l.movement_type)}</span></td>
      <td>${esc(l.gate_name || "Main Gate")}<span class="tbl-sub-txt">${esc(l.guard_name || "—")}</span></td>
      <td><span class="u-role-tag ${l.safety_status === "PASS" ? "rider" : "admin"}">${esc(l.safety_status || "PASS")}</span></td>
      <td class="mono" style="font-size:0.72rem;">In: ${esc(formatIST(l.entry_time))}<span class="tbl-sub-txt">Out: ${l.exit_time ? esc(formatIST(l.exit_time)) : "Inside"}</span></td>
    </tr>`).join("");

    host.innerHTML = `<div class="dir-table-wrap"><table class="dir-table">
      <thead><tr><th>Vehicle</th><th>Owner / Dept / Firm</th><th>Movement</th><th>Gate &amp; Guard</th><th>Safety</th><th>Timing</th></tr></thead>
      <tbody>${trs}</tbody>
    </table></div>`;
  } else if (activeReportTab === "directory") {
    const trs = rows.map((r) => `<tr>
      <td><strong>${esc(r.full_name)}</strong><span class="tbl-sub-txt mono">@${esc(r.username)} &bull; ${esc(getFriendlyRoleName(r.role))}</span></td>
      <td class="mono">${esc(r.mobile || "—")}<span class="tbl-sub-txt">${esc(r.firm_or_dept || "—")}</span></td>
      <td class="mono" style="font-weight:700;">${esc(r.vehicle_no)}<span class="tbl-sub-txt">${esc(r.vehicle_type)} ${r.vehicle_model ? `• ${esc(r.vehicle_model)}` : ""}</span></td>
      <td>${esc(r.category || r.designation || "—")}<span class="tbl-sub-txt">${esc(r.dl_no ? `DL: ${r.dl_no}` : r.is_primary)}</span></td>
      <td><span class="u-role-tag ${r.pass_status === "ACTIVE" ? "rider" : "admin"}">${esc(r.pass_status)}</span></td>
      <td><button type="button" class="btn-ghost-sm" onclick="openIndividualDossier('user:${r.user_id}')">View Dossier</button></td>
    </tr>`).join("");

    host.innerHTML = `<div class="dir-table-wrap"><table class="dir-table">
      <thead><tr><th>Rider / Staff</th><th>Mobile &amp; Firm</th><th>Vehicle</th><th>Category / DL</th><th>Pass Status</th><th>History</th></tr></thead>
      <tbody>${trs}</tbody>
    </table></div>`;
  } else if (activeReportTab === "approvals") {
    const trs = rows.map((a) => {
      const cls = a.status === "APPROVED" ? "rider" : a.status === "REJECTED" ? "admin" : "";
      return `<tr>
        <td class="mono" style="font-weight:700;">${esc(a.request_code)}<span class="tbl-sub-txt">${esc(formatIST(a.created_at))}</span></td>
        <td><strong>${esc(a.full_name)}</strong><span class="tbl-sub-txt mono">${esc(a.mobile || "—")}</span></td>
        <td class="mono">${esc(a.vehicle_no)}<span class="tbl-sub-txt">${esc(a.vehicle_type || "2W")}</span></td>
        <td>${esc(a.linked_firm_name || a.department || "—")}<span class="tbl-sub-txt">${esc(a.approver_name || "Depot Command")}</span></td>
        <td><span class="u-role-tag ${cls}">${esc(a.status)}</span></td>
        <td style="font-size:0.74rem;">${esc(a.remarks || "—")}<span class="tbl-sub-txt">${a.reviewed_at ? esc(formatIST(a.reviewed_at)) : ""}</span></td>
      </tr>`;
    }).join("");

    host.innerHTML = `<div class="dir-table-wrap"><table class="dir-table">
      <thead><tr><th>Request</th><th>Applicant</th><th>Vehicle</th><th>Firm &amp; Approver</th><th>Status</th><th>Review</th></tr></thead>
      <tbody>${trs}</tbody>
    </table></div>`;
  } else {
    const trs = rows.map((a) => {
      const isAlert = /FAIL|DELETE|REJECT/.test(a.action);
      const isGood = /APPROVE|CREATE|LOGIN$/.test(a.action);
      return `<tr>
        <td class="mono" style="font-size:0.72rem;">#${a.id}<span class="tbl-sub-txt">${esc(formatIST(a.created_at))}</span></td>
        <td><strong class="mono">@${esc(a.actor_username || "system")}</strong></td>
        <td><span class="u-role-tag ${isAlert ? "admin" : isGood ? "rider" : ""}">${esc(a.action)}</span></td>
        <td class="mono">${esc(a.target || "—")}</td>
        <td style="max-width:300px;word-break:break-word;font-size:0.73rem;">${esc(a.details_json || "{}")}</td>
      </tr>`;
    }).join("");

    host.innerHTML = `<div class="dir-table-wrap"><table class="dir-table">
      <thead><tr><th>ID &amp; Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
      <tbody>${trs}</tbody>
    </table></div>`;
  }
}

function appendStyledExcelSheet(wb, { sheetName, title, headers, rows }) {
  const safeSheet = String(sheetName || "Report").replace(/[\\/*?:[\]]/g, "_").slice(0, 31);
  const ws = wb.addWorksheet(safeSheet, { views: [{ state: "frozen", ySplit: 5 }] });
  const colCount = headers.length;

  ws.mergeCells(1, 1, 1, colCount);
  const r1 = ws.getCell(1, 1);
  r1.value = title;
  r1.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
  r1.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
  r1.alignment = { vertical: "middle", horizontal: "center" };
  ws.getRow(1).height = 30;

  ws.mergeCells(2, 1, 2, colCount);
  const r2 = ws.getCell(2, 1);
  r2.value = `North Central Railway • Coaching Depot Kanpur | Total Records: ${rows.length}`;
  r2.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFF59E0B" } };
  r2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
  r2.alignment = { vertical: "middle", horizontal: "center" };
  ws.getRow(2).height = 22;

  ws.mergeCells(3, 1, 3, colCount);
  const metaParts = [];
  if (reportExportSettings.export_include_user) {
    metaParts.push(`Exported By: ${state.user?.full_name || "Admin"} (@${state.user?.username || "admin"} • ${state.user?.role || ""})`);
  }
  if (reportExportSettings.export_include_datetime) {
    metaParts.push(`Exported On: ${formatIST(new Date())} IST`);
  }
  const r3 = ws.getCell(3, 1);
  r3.value = metaParts.length ? metaParts.join("   |   ") : "Official NCRVS Depot Report";
  r3.font = { name: "Calibri", size: 9.5, italic: true, color: { argb: "FF334155" } };
  r3.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  r3.alignment = { vertical: "middle", horizontal: "center" };
  ws.getRow(3).height = 20;

  ws.getRow(4).height = 8;

  const headerRow = ws.getRow(5);
  headerRow.height = 24;
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = {
      top: { style: "thin", color: { argb: "FF334155" } },
      bottom: { style: "medium", color: { argb: "FFF59E0B" } },
      left: { style: "thin", color: { argb: "FF334155" } },
      right: { style: "thin", color: { argb: "FF334155" } }
    };
  });

  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: colCount } };

  rows.forEach((vals, idx) => {
    const row = ws.addRow(vals);
    row.height = 20;
    const zebraBg = idx % 2 === 0 ? "FFFFFFFF" : "FFF8FAFC";

    row.eachCell((cell, colNum) => {
      cell.font = { name: "Calibri", size: 10, color: { argb: "FF0F172A" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: zebraBg } };
      cell.alignment = { vertical: "middle", horizontal: colNum === 1 ? "center" : "left", wrapText: true };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } }
      };

      const vStr = String(cell.value || "");
      if (/^(PASS|ENTRY|APPROVED|ACTIVE|LOGIN|APPROVE_REQUEST)$/.test(vStr)) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCFCE7" } };
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF166534" } };
      } else if (/FLAGGED|FAIL|DELETE|REJECT|DISABLED|SUSPENDED/.test(vStr)) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFE4E6" } };
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF9F1239" } };
      } else if (/EXIT|PROMOTE|PENDING/.test(vStr)) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF92400E" } };
      }
    });
  });

  ws.columns.forEach((col, i) => {
    let maxLen = headers[i].length + 4;
    col.eachCell({ includeEmpty: true }, (cell, rowNum) => {
      if (rowNum >= 5 && cell.value != null) {
        maxLen = Math.max(maxLen, Math.min(48, String(cell.value).length + 3));
      }
    });
    col.width = maxLen;
  });
}

function mapGateRowsForExcel(rows) {
  return rows.map((item) => [
    item.id,
    item.vehicle_no,
    item.vehicle_type || "2W",
    item.owner_name || "",
    item.category || "",
    item.firm_name || item.department || "",
    item.movement_type || "",
    item.gate_name || "Main Gate",
    item.guard_name || "",
    item.safety_status || "PASS",
    formatIST(item.entry_time),
    item.exit_time ? formatIST(item.exit_time) : "Inside",
    item.safety_notes || ""
  ]);
}

function buildDirectoryExcelPayload(rows) {
  const labelMap = getDynamicFieldLabelMap();
  const skip = new Set(["full_name", "mobile", "vehicle_no", "vehicle_type", "designation", "department", "firm_id", "password", "approver_id", "category", "dl_no", "vehicle_model", "vehicle_photo"]);
  const extraKeys = collectExtraKeys(rows.map((r) => r.extra), skip);
  if (!extraKeys.includes("aadhaar_no")) extraKeys.unshift("aadhaar_no");

  const allCols = [
    { key: "user_id", header: "User ID", get: (r) => r.user_id },
    { key: "full_name", header: "Full Name", get: (r) => r.full_name },
    { key: "username", header: "Username", get: (r) => `@${r.username}` },
    { key: "role", header: "Role", get: (r) => getFriendlyRoleName(r.role) },
    { key: "mobile", header: "Mobile", get: (r) => r.mobile },
    { key: "designation", header: "Designation", get: (r) => r.designation },
    { key: "firm_or_dept", header: "Dept / Firm", get: (r) => r.firm_or_dept },
    { key: "is_active", header: "User Status", get: (r) => r.is_active },
    { key: "vehicle_no", header: "Vehicle No", get: (r) => r.vehicle_no },
    { key: "vehicle_type", header: "Type", get: (r) => r.vehicle_type },
    { key: "vehicle_model", header: "Model", get: (r) => r.vehicle_model },
    { key: "category", header: "Category", get: (r) => r.category },
    { key: "dl_no", header: "DL No", get: (r) => r.dl_no },
    { key: "pass_status", header: "Pass Status", get: (r) => r.pass_status },
    { key: "is_primary", header: "Primary/Extra", get: (r) => r.is_primary },
    { key: "has_vehicle_photo", header: "Vehicle Photo", get: (r) => (r.has_vehicle_photo ? "Attached" : "—") },
    ...extraKeys.map((k) => ({ key: k, header: formatFieldKeyLabel(k, labelMap), get: (r) => formatExtraValueForExcel(r.extra?.[k], k) })),
    { key: "created_at", header: "Registered (IST)", get: (r) => formatIST(r.created_at) }
  ];

  const sel = reportExportSettings.export_selected_fields;
  const activeCols = (Array.isArray(sel) && sel.length)
    ? allCols.filter((c) => sel.includes(c.key))
    : allCols;
  const finalCols = activeCols.length ? activeCols : allCols;

  return {
    headers: finalCols.map((c) => c.header),
    rows: rows.map((r) => finalCols.map((c) => c.get(r)))
  };
}

function buildApprovalsExcelPayload(rows) {
  const labelMap = getDynamicFieldLabelMap();
  const parsedExtras = rows.map((a) => {
    try { return JSON.parse(a.extra_data_json || "{}"); } catch { return {}; }
  });
  const skip = new Set(["full_name", "mobile", "vehicle_no", "vehicle_type", "designation", "department", "firm_id", "password", "approver_id"]);
  const extraKeys = collectExtraKeys(parsedExtras, skip);
  if (!extraKeys.includes("aadhaar_no")) extraKeys.unshift("aadhaar_no");

  const headers = [
    "Request Code", "Applicant Name", "Mobile", "Designation", "Vehicle No", "Type", "Dept / Firm", "Approver",
    ...extraKeys.map((k) => formatFieldKeyLabel(k, labelMap)),
    "Status", "Remarks", "Submitted (IST)", "Reviewed (IST)"
  ];

  const excelRows = rows.map((a, idx) => {
    const ex = parsedExtras[idx] || {};
    return [
      a.request_code,
      a.full_name,
      a.mobile || "",
      a.designation || "",
      a.vehicle_no,
      a.vehicle_type || "2W",
      a.linked_firm_name || a.department || "",
      a.approver_name || "Depot Command",
      ...extraKeys.map((k) => formatExtraValueForExcel(ex[k], k)),
      a.status,
      a.remarks || "",
      formatIST(a.created_at),
      a.reviewed_at ? formatIST(a.reviewed_at) : ""
    ];
  });

  return { headers, rows: excelRows };
}

function mapAuditRowsForExcel(rows) {
  return rows.map((a) => [
    a.id,
    formatIST(a.created_at),
    a.actor_username || "system",
    a.action,
    a.target || "",
    a.details_json || "{}"
  ]);
}

async function downloadExcelWorkbook(wb, reportSlug) {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = buildExportFilename(reportSlug);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Styled Excel report downloaded!", "success");
}

async function exportStyledExcel() {
  if (!window.ExcelJS) {
    showToast("Excel library still loading, please retry in a moment.", "error");
    return;
  }

  const wb = new window.ExcelJS.Workbook();

  if (activeReportTab === "individual") {
    const dossier = getIndividualDossierData();
    if (!dossier.selVal || (!dossier.user && !dossier.targetVeh)) {
      showToast("Please select a Rider or Vehicle first.", "error");
      return;
    }
    const u = dossier.user;
    const label = u ? `${u.full_name} (${dossier.targetVeh || u.username})` : dossier.targetVeh;
    let uExtra = {};
    try { uExtra = JSON.parse(u?.extra_data_json || "{}"); } catch { uExtra = {}; }
    const dossierRows = (dossier.vehicles.length ? dossier.vehicles : [null]).map((v) => ({
      user_id: u?.id || "",
      full_name: u?.full_name || "",
      username: u?.username || "",
      role: u?.role || "",
      mobile: u?.mobile || "",
      designation: u?.designation || "",
      firm_or_dept: u?.firm_name || u?.department || "",
      is_active: Number(u?.is_active) === 1 ? "ACTIVE" : "DISABLED",
      extra: uExtra,
      created_at: u?.created_at || "",
      vehicle_no: v ? v.vehicle_no : "—",
      vehicle_type: v ? (v.vehicle_type || "2W") : "—",
      vehicle_model: v ? (v.vehicle_model || "") : "",
      category: v ? (v.category || uExtra.category || "") : (uExtra.category || ""),
      dl_no: v ? (v.dl_no || uExtra.dl_no || "") : (uExtra.dl_no || ""),
      pass_status: v ? (v.pass_status || "ACTIVE") : "NO VEHICLE",
      is_primary: v ? (Number(v.is_primary) === 1 ? "Primary" : "Extra") : "—",
      has_vehicle_photo: v ? (Number(v.has_vehicle_photo) === 1 || !!v.vehicle_photo || !!uExtra.vehicle_photo) : !!uExtra.vehicle_photo
    }));
    const dirPayload = buildDirectoryExcelPayload(dossierRows);

    appendStyledExcelSheet(wb, {
      sheetName: "Rider & Vehicles",
      title: `NCRVS — INDIVIDUAL DOSSIER: ${label}`,
      headers: dirPayload.headers,
      rows: dirPayload.rows
    });

    appendStyledExcelSheet(wb, {
      sheetName: "Entry-Exit History",
      title: `NCRVS — GATE ENTRY / EXIT HISTORY: ${label}`,
      headers: ["Log ID", "Vehicle No", "Type", "Owner Name", "Category", "Dept / Firm", "Movement", "Gate", "Guard", "Safety", "Entry Time (IST)", "Exit Time (IST)", "Remarks"],
      rows: mapGateRowsForExcel(dossier.gateLogs)
    });

    await downloadExcelWorkbook(wb, `Dossier_${(dossier.targetVeh || u?.username || "Rider").replace(/[^a-zA-Z0-9_-]/g, "")}`);
    return;
  }

  const rows = getFilteredReportRows(activeReportTab);
  if (!rows.length) {
    showToast("No records to export.", "error");
    return;
  }

  if (activeReportTab === "gate") {
    appendStyledExcelSheet(wb, {
      sheetName: "Gate & Vehicle Logs",
      title: "NCRVS — COACHING DEPOT KANPUR | VEHICLE GATE & SAFETY REPORT",
      headers: ["Log ID", "Vehicle No", "Type", "Owner Name", "Category", "Dept / Firm", "Movement", "Gate", "Guard", "Safety", "Entry Time (IST)", "Exit Time (IST)", "Remarks"],
      rows: mapGateRowsForExcel(rows)
    });
    await downloadExcelWorkbook(wb, "GateLogs");
  } else if (activeReportTab === "directory") {
    const dirPayload = buildDirectoryExcelPayload(rows);
    appendStyledExcelSheet(wb, {
      sheetName: "Riders & Vehicles",
      title: "NCRVS — COACHING DEPOT KANPUR | ALL RIDERS & VEHICLES DIRECTORY",
      headers: dirPayload.headers,
      rows: dirPayload.rows
    });
    await downloadExcelWorkbook(wb, "RidersVehicles");
  } else if (activeReportTab === "approvals") {
    const appPayload = buildApprovalsExcelPayload(rows);
    appendStyledExcelSheet(wb, {
      sheetName: "Approvals & Requests",
      title: "NCRVS — COACHING DEPOT KANPUR | SELF-REGISTRATION APPROVALS",
      headers: appPayload.headers,
      rows: appPayload.rows
    });
    await downloadExcelWorkbook(wb, "Approvals");
  } else {
    appendStyledExcelSheet(wb, {
      sheetName: "Admin Audit Logs",
      title: "NCRVS — COACHING DEPOT KANPUR | SYSTEM & ADMIN AUDIT LOGS",
      headers: ["Log ID", "Date & Time (IST)", "Actor Username", "Action", "Target", "Details"],
      rows: mapAuditRowsForExcel(rows)
    });
    await downloadExcelWorkbook(wb, "AuditLogs");
  }
}

async function exportPhotosZip() {
  if (!window.JSZip) {
    showToast("ZIP library loading, please try again in a moment.", "error");
    return;
  }
  let users = [];
  try {
    showToast("Fetching full-res photos for ZIP...", "info");
    const res = await apiFetch("/api/reports/directory?include_photos=1");
    users = res.users || [];
  } catch (err) {
    showToast(err.message || "Failed to load directory for photos", "error");
    return;
  }
  const q = ($("rep-search")?.value || "").trim().toLowerCase();
  if (q && activeReportTab !== "individual") {
    users = users.filter((u) => {
      const vehs = (u.vehicles || []).map((v) => v.vehicle_no).join(" ");
      return `${u.full_name} ${u.username} ${u.mobile || ""} ${u.department || ""} ${u.firm_name || ""} ${vehs}`.toLowerCase().includes(q);
    });
  }
  if (activeReportTab === "individual") {
    const d = getIndividualDossierData();
    if (d?.user) users = [d.user];
  }

  const zip = new window.JSZip();
  const csvRows = ["File,Type,Full Name,Username,Role,Dept/Firm,Mobile,Vehicles"];
  let count = 0;

  for (const u of users) {
    let extra = {};
    try { extra = JSON.parse(u.extra_data_json || "{}"); } catch { extra = {}; }
    const vehTag = (u.vehicles || []).map((v) => v.vehicle_no).join("_") || u.username || `U${u.id}`;
    const safeName = `${vehTag}_${u.full_name || "User"}`.replace(/[^a-zA-Z0-9_-]+/g, "_");
    const vehList = (u.vehicles || []).map((v) => v.vehicle_no).join(" | ");
    const dept = u.firm_name || u.department || "";

    const addImg = (dataUrl, folder, suffix, typeLabel) => {
      if (!dataUrl || !String(dataUrl).startsWith("data:image/")) return;
      const m = String(dataUrl).match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
      if (!m) return;
      const ext = m[1] === "jpeg" ? "jpg" : m[1];
      const fname = `${folder}/${safeName}_${suffix}.${ext}`;
      zip.file(fname, m[2], { base64: true });
      csvRows.push(`"${fname}","${typeLabel}","${String(u.full_name || "").replace(/"/g, '""')}","${u.username}","${u.role}","${dept.replace(/"/g, '""')}","${u.mobile || ""}","${vehList}"`);
      count++;
    };

    addImg(extra.rider_photo, "Rider_Photos", "Rider", "Rider Photo");
    addImg(extra.vehicle_photo, "Vehicle_Photos", "Vehicle", "Vehicle Photo");
  }

  if (!count) {
    showToast("No rider or vehicle photos found for the selected records.", "info");
    return;
  }

  zip.file("PHOTO_INDEX.csv", csvRows.join("\n"));
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `NCRVS_Photos_${getISTParts(new Date()).date}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`Exported ${count} photo(s) in ZIP!`, "success");
}

async function exportAllReportsWorkbook() {
  if (!window.ExcelJS) {
    showToast("Excel library still loading, please retry in a moment.", "error");
    return;
  }
  const wb = new window.ExcelJS.Workbook();
  const dirRows = getFilteredReportRows("directory");
  const gateRows = getFilteredReportRows("gate");
  const appRows = getFilteredReportRows("approvals");
  const audRows = getFilteredReportRows("audit");

  if (dirRows.length) {
    const dirPayload = buildDirectoryExcelPayload(dirRows);
    appendStyledExcelSheet(wb, {
      sheetName: "Riders & Vehicles",
      title: "NCRVS — ALL RIDERS & VEHICLES DIRECTORY",
      headers: dirPayload.headers,
      rows: dirPayload.rows
    });
  }
  if (gateRows.length) {
    appendStyledExcelSheet(wb, {
      sheetName: "Gate Entry-Exit Logs",
      title: "NCRVS — VEHICLE GATE & SAFETY LOGS",
      headers: ["Log ID", "Vehicle No", "Type", "Owner Name", "Category", "Dept / Firm", "Movement", "Gate", "Guard", "Safety", "Entry Time (IST)", "Exit Time (IST)", "Remarks"],
      rows: mapGateRowsForExcel(gateRows)
    });
  }
  if (appRows.length) {
    const appPayload = buildApprovalsExcelPayload(appRows);
    appendStyledExcelSheet(wb, {
      sheetName: "Self-Reg Approvals",
      title: "NCRVS — SELF-REGISTRATION APPROVALS",
      headers: appPayload.headers,
      rows: appPayload.rows
    });
  }
  if (audRows.length) {
    appendStyledExcelSheet(wb, {
      sheetName: "Admin Audit Logs",
      title: "NCRVS — SYSTEM & ADMIN AUDIT LOGS",
      headers: ["Log ID", "Date & Time (IST)", "Actor Username", "Action", "Target", "Details"],
      rows: mapAuditRowsForExcel(audRows)
    });
  }

  if (!wb.worksheets.length) {
    showToast("No report records available to export.", "error");
    return;
  }

  await downloadExcelWorkbook(wb, "MasterReport");
}
