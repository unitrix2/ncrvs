// NCRVS Backend API - Cloudflare Worker + D1
// Coaching Depot Kanpur - Vehicle Safety & Gate Control System

import { CORS_HEADERS, jsonResponse } from "./utils.js";
import { handlePublicRoutes } from "./routes/public.js";
import { handleReportRoutes } from "./routes/reports.js";
import { handleGateRoutes } from "./routes/gate.js";
import { handleAuthRoutes } from "./routes/auth.js";
import { handleAdminRoutes } from "./routes/admin.js";

const ROUTE_HANDLERS = [
  handlePublicRoutes,
  handleReportRoutes,
  handleGateRoutes,
  handleAuthRoutes,
  handleAdminRoutes
];

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const secret = env.AUTH_SECRET || "ncrvs-kanpur-depot-2026-hmac-key";

    try {
      const ctx = { request, env, url, path, secret };
      for (const handler of ROUTE_HANDLERS) {
        const res = await handler(ctx);
        if (res) return res;
      }
      return jsonResponse({ ok: false, error: "Not Found" }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err.message || "Internal Server Error" }, 500);
    }
  }
};
