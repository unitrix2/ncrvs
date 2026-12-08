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
