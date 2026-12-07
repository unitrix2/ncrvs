// NCRVS Frontend Application (Phase 1: Animated Auth + Self Registration)
const API_BASE = "https://ncrvs-api.clickworld.workers.dev";
const TOKEN_KEY = "ncrvs_auth_token";

const $ = (id) => document.getElementById(id);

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
  btn.disabled = loading;
  btn.querySelector(".btn-arrow").classList.toggle("hidden", loading);
  btn.querySelector(".spinner").classList.toggle("hidden", !loading);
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
    select.innerHTML = `<option value="">Main Admin (Depot In-Charge)</option>`;
    (data.supervisors || []).forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.designation ? `${s.full_name} (${s.designation})` : s.full_name;
      select.appendChild(opt);
    });
  } catch {
    // Keep default fallback option
  }
}

function showDashboard(user) {
  $("auth-view").classList.add("hidden");
  $("app-view").classList.remove("hidden");

  const name = user.full_name || user.username;
  $("dash-name").textContent = name;
  $("welcome-user").textContent = name;
  $("dash-role").textContent = user.role;
  $("dash-username").textContent = user.username;
  $("dash-avatar").textContent = name.charAt(0).toUpperCase();
}

function showAuth() {
  $("app-view").classList.add("hidden");
  $("auth-view").classList.remove("hidden");
}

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

window.setAuthMode = setAuthMode;
window.togglePassword = togglePassword;
window.toggleStatusDrawer = toggleStatusDrawer;
window.handleSignIn = handleSignIn;
window.handleSignUp = handleSignUp;
window.handleCheckStatus = handleCheckStatus;
window.handleLogout = handleLogout;

document.addEventListener("DOMContentLoaded", init);
