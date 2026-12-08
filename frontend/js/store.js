// NCRVS Core Store, Reactive Event Bus & Shared Helpers
const API_BASE = "https://ncrvs-api.clickworld.workers.dev";
const TOKEN_KEY = "ncrvs_auth_token";

const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeJsonParse(raw, fallback = {}) {
  try {
    const parsed = JSON.parse(raw || "");
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function slugifyFieldKey(label) {
  return (
    String(label || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32) || `field_${Date.now().toString().slice(-4)}`
  );
}

function getFriendlyRoleName(roleKey, fallbackName = "") {
  const k = String(roleKey || "").toUpperCase();
  const found = (typeof state !== "undefined" && Array.isArray(state.roles))
    ? state.roles.find((r) => String(r.role_key || "").toUpperCase() === k)
    : null;
  if (found?.role_name) return found.role_name;
  if (fallbackName) return fallbackName;
  if (k === "SUPER_ADMIN") return "Super Admin";
  if (k === "SUPERVISOR") return "Admin";
  if (k === "GUARD") return "Security Guard";
  if (k === "RIDER") return "Rider / Staff";
  return roleKey || "User";
}

const ncrvsStore = {
  _listeners: {},
  subscribe(event, fn) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(fn);
    return () => {
      this._listeners[event] = (this._listeners[event] || []).filter((f) => f !== fn);
    };
  },
  emit(event, payload) {
    (this._listeners[event] || []).forEach((fn) => {
      try { fn(payload); } catch (e) { console.error("Store listener error:", e); }
    });
  }
};

// Smart 2-column form balancer: fills both columns cleanly and stretches any trailing orphan field
function balanceGridColumns(grid) {
  if (!grid) return;
  const items = Array.from(grid.children).filter(
    (el) => !el.classList.contains("hidden") && !el.classList.contains("photo-fields-row")
  );
  items.forEach((el) => {
    if (el.dataset.permFull !== "1") el.classList.remove("full-span");
  });

  let col = 0;
  for (let i = 0; i < items.length; i++) {
    const el = items[i];
    if (el.classList.contains("full-span")) {
      if (col === 1 && i > 0) {
        items[i - 1].classList.add("full-span");
      }
      col = 0;
    } else {
      col = (col + 1) % 2;
    }
  }
  if (col === 1 && items.length > 0) {
    items[items.length - 1].classList.add("full-span");
  }

  const photoRow = grid.querySelector(".photo-fields-row");
  if (photoRow) {
    const visiblePhotos = Array.from(photoRow.children).filter((el) => !el.classList.contains("hidden"));
    visiblePhotos.forEach((el) => el.classList.remove("full-span"));
    if (visiblePhotos.length === 1) visiblePhotos[0].classList.add("full-span");
  }
}
