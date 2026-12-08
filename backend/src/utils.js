// NCRVS Shared Utilities, Crypto Helpers & Auth/Permission Middleware

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400"
};

export function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS
    }
  });
}

export function safeJsonParse(raw, fallback = {}) {
  try {
    const parsed = JSON.parse(raw || "");
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function normalizeVehicleNo(raw) {
  return String(raw || "").replace(/\s+/g, "").toUpperCase();
}

export function normalizeMobile(raw) {
  return String(raw || "").replace(/\D/g, "");
}

export function slugifyFieldKey(label) {
  return (
    String(label || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32) || `field_${Date.now().toString().slice(-4)}`
  );
}

export function stripPhotosFromUserRow(row, includePhotos = false) {
  const extra = safeJsonParse(row.extra_data_json, {});
  const hasRiderPhoto = !!extra.rider_photo;
  const hasVehiclePhotoInExtra = !!extra.vehicle_photo;
  if (includePhotos) {
    return {
      ...row,
      has_rider_photo: hasRiderPhoto,
      has_vehicle_photo: hasVehiclePhotoInExtra
    };
  }
  if ("rider_photo" in extra) delete extra.rider_photo;
  if ("vehicle_photo" in extra) delete extra.vehicle_photo;
  return {
    ...row,
    extra_data_json: JSON.stringify(extra),
    has_rider_photo: hasRiderPhoto,
    has_vehicle_photo: hasVehiclePhotoInExtra
  };
}

export async function hashPassword(password, salt = "ncrvs-salt-v1") {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function base64UrlEncode(str) {
  return btoa(unescape(encodeURIComponent(str)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function base64UrlDecode(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  return decodeURIComponent(escape(atob(padded)));
}

export function bytesToBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlToBytes(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function getPassKeystream(secret) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`NCRVS_ENC:${secret}`));
  return new Uint8Array(buf);
}

export async function encodeDigitalPassToken(vehNo, secret) {
  const clean = normalizeVehicleNo(vehNo);
  const plainBytes = new TextEncoder().encode(clean);
  const keystream = await getPassKeystream(secret);
  const cipher = new Uint8Array(plainBytes.length);
  for (let i = 0; i < plainBytes.length; i++) cipher[i] = plainBytes[i] ^ keystream[i % keystream.length];

  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sigFull = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`PASS:${clean}`)));
  return `${bytesToBase64Url(cipher)}.${bytesToBase64Url(sigFull.slice(0, 8))}`;
}

export async function encodeCompactIdToken(vehId, secret) {
  const n = Number(vehId) >>> 0;
  const idBytes = new Uint8Array([n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff]);
  const keystream = await getPassKeystream(secret);
  const cipher = new Uint8Array(3);
  for (let i = 0; i < 3; i++) cipher[i] = idBytes[i] ^ keystream[i];

  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sigFull = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`VID:${n}`)));
  return `${bytesToBase64Url(cipher)}_${bytesToBase64Url(sigFull.slice(0, 4))}`;
}

export async function decodeDigitalPassToken(token, secret) {
  try {
    const raw = String(token || "").trim();
    if (raw.includes(".")) {
      const parts = raw.split(".");
      if (parts.length !== 2) return null;
      const cipher = base64UrlToBytes(parts[0]);
      const keystream = await getPassKeystream(secret);
      const plain = new Uint8Array(cipher.length);
      for (let i = 0; i < cipher.length; i++) plain[i] = cipher[i] ^ keystream[i % keystream.length];
      const vehNo = normalizeVehicleNo(new TextDecoder().decode(plain));
      if (!vehNo) return null;
      const expected = await encodeDigitalPassToken(vehNo, secret);
      return expected === raw ? { type: "veh", value: vehNo } : null;
    }
    if (raw.length === 11 && raw[4] === "_") {
      const cStr = raw.slice(0, 4);
      const sStr = raw.slice(5);
      const cipher = base64UrlToBytes(cStr);
      if (cipher.length !== 3) return null;
      const keystream = await getPassKeystream(secret);
      const id = (cipher[0] ^ keystream[0]) | ((cipher[1] ^ keystream[1]) << 8) | ((cipher[2] ^ keystream[2]) << 16);
      const expected = await encodeCompactIdToken(id, secret);
      return expected === raw ? { type: "id", value: id } : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function computeGateHmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()
    .slice(0, 12);
}

export async function signToken(payload, secret) {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${header}.${body}`));
  const sigStr = btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${header}.${body}.${sigStr}`;
}

export async function verifyToken(token, secret) {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const sigBytes = Uint8Array.from(
    atob(sig.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((sig.length + 3) % 4)),
    (c) => c.charCodeAt(0)
  );
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes,
    new TextEncoder().encode(`${header}.${body}`)
  );
  if (!valid) return null;
  const payload = JSON.parse(base64UrlDecode(body));
  if (payload.exp && Date.now() > payload.exp) return null;
  return payload;
}

export async function requireAuth(request, env, secret) {
  const authHeader = request.headers.get("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const payload = await verifyToken(token, secret);
  if (!payload) return { error: jsonResponse({ ok: false, error: "Unauthorized" }, 401) };

  const user = await env.DB.prepare(
    "SELECT id, username, full_name, role, designation, department, permissions_json, is_active FROM users WHERE id = ?"
  )
    .bind(payload.sub)
    .first();

  if (!user || !user.is_active) {
    return { error: jsonResponse({ ok: false, error: "Session invalid or account disabled" }, 401) };
  }
  return { user, perms: safeJsonParse(user.permissions_json, {}) };
}

export async function requireSuperAdmin(request, env, secret) {
  const auth = await requireAuth(request, env, secret);
  if (auth.error) return auth;
  if (auth.user.role !== "SUPER_ADMIN") {
    return { error: jsonResponse({ ok: false, error: "Super Admin access required." }, 403) };
  }
  return auth;
}

export async function requirePermission(request, env, secret, checkFn, errMsg = "Permission denied.") {
  const auth = await requireAuth(request, env, secret);
  if (auth.error) return auth;
  const isSuper = auth.user.role === "SUPER_ADMIN" || !!auth.perms.all;
  if (!isSuper && !checkFn(auth.user, auth.perms)) {
    return { error: jsonResponse({ ok: false, error: errMsg }, 403) };
  }
  return { ...auth, isSuper };
}
