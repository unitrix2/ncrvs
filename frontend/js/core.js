// NCRVS Frontend Application (Phase B: Modular Store, Lazy Photos & Cascading Master Tree)
// Core globals API_BASE, TOKEN_KEY, $, esc, safeJsonParse, slugifyFieldKey, ncrvsStore loaded from store.js

const DEFAULT_MASTER_TAXONOMY_CLIENT = {
  version: 2,
  root_field_label: "Category",
  root_field_key: "category",
  nodes: [
    {
      id: "cat_railway_staff",
      label: "Railway Staff",
      behavior: "railway",
      sub_fields: [
        {
          id: "sf_rs_dept",
          key: "department",
          label: "Department / Section",
          type: "select",
          items: [
            { id: "dept_cw", label: "C&W (Carriage & Wagon)", sub_fields: [] },
            { id: "dept_elec", label: "Electrical (TL / AC)", sub_fields: [] },
            { id: "dept_mech", label: "Mechanical", sub_fields: [] },
            { id: "dept_op", label: "Operating / Traffic", sub_fields: [] },
            { id: "dept_st", label: "S&T (Signal & Telecom)", sub_fields: [] },
            { id: "dept_eng", label: "Engineering / Works", sub_fields: [] },
            { id: "dept_rpf", label: "RPF / Security", sub_fields: [] },
            { id: "dept_store", label: "Store / Depot", sub_fields: [] },
            { id: "dept_admin", label: "Personnel / Accounts", sub_fields: [] }
          ]
        },
        {
          id: "sf_rs_desig",
          key: "designation",
          label: "Designation",
          type: "select",
          items: [
            { id: "desig_cdo", label: "Coaching Depot Officer (CDO)", sub_fields: [] },
            { id: "desig_sse", label: "Sr. Section Engineer (SSE)", sub_fields: [] },
            { id: "desig_je", label: "Junior Engineer (JE)", sub_fields: [] },
            { id: "desig_t1", label: "Technician-I", sub_fields: [] },
            { id: "desig_t2", label: "Technician-II", sub_fields: [] },
            { id: "desig_t3", label: "Technician-III", sub_fields: [] },
            { id: "desig_hlp", label: "Helper / Khallasi", sub_fields: [] },
            { id: "desig_safai", label: "Safaiwala / Housekeeping", sub_fields: [] },
            { id: "desig_os", label: "Office Superintendent (OS)", sub_fields: [] },
            { id: "desig_rpf", label: "RPF Constable / SI", sub_fields: [] }
          ]
        }
      ]
    },
    {
      id: "cat_contractual_staff",
      label: "Contractual Staff",
      behavior: "contractor",
      sub_fields: [
        { id: "sf_cs_firm", key: "firm_id", label: "Contractor Firm", type: "firm_select", items: [] },
        {
          id: "sf_cs_dept",
          key: "department",
          label: "Work Section",
          type: "select",
          items: [
            { id: "cs_cw", label: "C&W Maintenance", sub_fields: [] },
            { id: "cs_obhs", label: "OBHS / Linen", sub_fields: [] },
            { id: "cs_mcc", label: "MCC / Coach Cleaning", sub_fields: [] },
            { id: "cs_elec", label: "Electrical / AC", sub_fields: [] },
            { id: "cs_sec", label: "Private Security", sub_fields: [] },
            { id: "cs_civil", label: "Civil / Works", sub_fields: [] }
          ]
        },
        {
          id: "sf_cs_desig",
          key: "designation",
          label: "Designation",
          type: "select",
          items: [
            { id: "cs_sup", label: "Site Supervisor / In-charge", sub_fields: [] },
            { id: "cs_sk", label: "Skilled Technician", sub_fields: [] },
            { id: "cs_ssk", label: "Semi-Skilled", sub_fields: [] },
            { id: "cs_usk", label: "Unskilled / Safai Karmchari", sub_fields: [] },
            { id: "cs_drv", label: "Driver / Operator", sub_fields: [] },
            { id: "cs_grd", label: "Security Guard", sub_fields: [] }
          ]
        }
      ]
    },
    {
      id: "cat_visitor",
      label: "Visitor",
      behavior: "visitor",
      sub_fields: [
        {
          id: "sf_vis_purpose",
          key: "visit_purpose",
          label: "Purpose of Visit",
          type: "select",
          items: [
            { id: "vp_meet", label: "Official Meeting", sub_fields: [] },
            { id: "vp_insp", label: "Inspection / Audit", sub_fields: [] },
            { id: "vp_del", label: "Material / Spare Delivery", sub_fields: [] },
            { id: "vp_amc", label: "Vendor / AMC Service", sub_fields: [] }
          ]
        },
        {
          id: "sf_vis_dept",
          key: "department",
          label: "Visiting Department",
          type: "select",
          items: [
            { id: "vd_cmd", label: "Depot Command (CDO Office)", sub_fields: [] },
            { id: "vd_cw", label: "C&W", sub_fields: [] },
            { id: "vd_elec", label: "Electrical / AC", sub_fields: [] },
            { id: "vd_store", label: "Store", sub_fields: [] },
            { id: "vd_sec", label: "Security", sub_fields: [] }
          ]
        },
        {
          id: "sf_vis_desig",
          key: "designation",
          label: "Visitor Role / Designation",
          type: "select",
          items: [
            { id: "vd_ven", label: "Vendor / Supplier", sub_fields: [] },
            { id: "vd_eng", label: "Service Engineer", sub_fields: [] },
            { id: "vd_aud", label: "Inspector / Auditor", sub_fields: [] },
            { id: "vd_gst", label: "Official Guest / Visitor", sub_fields: [] }
          ]
        }
      ]
    }
  ],
  vehicle_types: ["2W", "4W", "EV", "Commercial"]
};

const state = {
  user: null,
  roles: [],
  firms: [],
  masterLists: {
    categories: ["Railway Staff", "Contractual Staff", "Visitor"],
    departments: ["C&W", "Electrical", "AC", "Mechanical", "Operating", "S&T", "Safety", "Security"],
    designations: ["SSE", "JE", "Technician-I", "Technician-II", "Helper", "Skilled", "Unskilled", "Supervisor"],
    vehicle_types: ["2W", "4W", "EV", "Commercial"]
  },
  masterTaxonomy: JSON.parse(JSON.stringify(DEFAULT_MASTER_TAXONOMY_CLIENT)),
  activeRegRole: "RIDER",
  selectedRegRoles: ["RIDER"],
  activeBuilderRole: "MATRIX",
  fieldsByRole: {},
  users: []
};

function parseAsDate(raw) {
  if (!raw) return null;
  if (raw instanceof Date) return raw;
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    return new Date(s.replace(" ", "T") + "Z");
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function getISTParts(raw = new Date()) {
  const d = parseAsDate(raw) || new Date();
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });
  const map = {};
  fmt.formatToParts(d).forEach((p) => { map[p.type] = p.value; });
  return {
    date: `${map.day}-${map.month}-${map.year}`,
    time24: `${map.hour}:${map.minute}:${map.second}`,
    timeFile: `${map.hour}-${map.minute}-${map.second}`
  };
}

function formatIST(raw) {
  const d = parseAsDate(raw);
  if (!d) return raw ? String(raw) : "—";
  const p = getISTParts(d);
  return `${p.date}, ${p.time24}`;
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
    enhanceAllSelects(document);
  } catch {
    // fallback
  }
}
