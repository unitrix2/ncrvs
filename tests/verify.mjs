import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  haversineMeters,
  computeGateHmacHex,
  encodeDigitalPassToken,
  encodeCompactIdToken,
  decodeDigitalPassToken,
  normalizeVehicleNo,
  normalizeMobile,
  slugifyFieldKey,
  stripPhotosFromUserRow
} from "../backend/src/utils.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

console.log("=== NCRVS Phase B Verification Suite ===");

// 1. Unit tests for backend/src/utils.js
{
  const distSame = haversineMeters(28.6139, 77.2090, 28.6139, 77.2090);
  assert.equal(distSame, 0, "haversineMeters same point should be 0");

  const distApprox = haversineMeters(28.6139, 77.2090, 28.6239, 77.2090);
  assert.ok(distApprox > 1000 && distApprox < 1200, `haversineMeters 0.01 deg lat should be ~1111m, got ${distApprox}`);

  const hmac1 = await computeGateHmacHex("secret-key", "gate-1|2026");
  const hmac2 = await computeGateHmacHex("secret-key", "gate-1|2026");
  assert.equal(hmac1, hmac2, "computeGateHmacHex should be deterministic");
  assert.match(hmac1, /^[0-9A-F]{12}$/, "computeGateHmacHex should return 12-char uppercase hex");

  const vehToken = await encodeDigitalPassToken("DL01AB1234", "my-pass-secret");
  const decodedVeh = await decodeDigitalPassToken(vehToken, "my-pass-secret");
  assert.deepEqual(decodedVeh, { type: "veh", value: "DL01AB1234" }, "encode/decode DigitalPassToken mismatch");

  const idToken = await encodeCompactIdToken(42, "my-pass-secret");
  const decodedId = await decodeDigitalPassToken(idToken, "my-pass-secret");
  assert.deepEqual(decodedId, { type: "id", value: 42 }, "encode/decode CompactIdToken mismatch");

  const tampered = await decodeDigitalPassToken(idToken + "x", "my-pass-secret");
  assert.equal(tampered, null, "Tampered token must fail verification");

  assert.equal(normalizeVehicleNo(" dl 01-ab 1234 "), "DL01-AB1234");
  assert.equal(normalizeMobile("+91 98765-43210"), "919876543210");
  assert.equal(slugifyFieldKey("Contractor Firm!"), "contractor_firm");

  const rowWithPhotos = {
    id: 1,
    full_name: "Test User",
    extra_data_json: JSON.stringify({
      department: "Engg",
      rider_photo: "data:image/jpeg;base64,AAAA",
      vehicle_photo: "data:image/jpeg;base64,BBBB"
    })
  };
  const stripped = stripPhotosFromUserRow(rowWithPhotos, false);
  const strippedExtra = JSON.parse(stripped.extra_data_json);
  assert.equal(strippedExtra.rider_photo, undefined);
  assert.equal(strippedExtra.vehicle_photo, undefined);
  assert.equal(strippedExtra.department, "Engg");
  assert.equal(stripped.has_rider_photo, true);
  assert.equal(stripped.has_vehicle_photo, true);

  const kept = stripPhotosFromUserRow(rowWithPhotos, true);
  const keptExtra = JSON.parse(kept.extra_data_json);
  assert.equal(keptExtra.rider_photo, "data:image/jpeg;base64,AAAA");
  assert.equal(keptExtra.vehicle_photo, "data:image/jpeg;base64,BBBB");
  console.log("[PASS] 1. backend/src/utils.js unit tests");
}

// 2. Check index.html for duplicate id="..." attributes
const indexHtml = fs.readFileSync(path.join(rootDir, "frontend", "index.html"), "utf8");
{
  const idMatches = [...indexHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  const seen = new Set();
  const duplicates = [];
  for (const id of idMatches) {
    if (seen.has(id)) duplicates.push(id);
    seen.add(id);
  }
  assert.deepEqual(duplicates, [], `Duplicate IDs in index.html: ${duplicates.join(", ")}`);
  console.log(`[PASS] 2. index.html unique IDs check (${seen.size} IDs checked)`);
}

// 3. Check all <script src="js/..."> in index.html exist and check inline event handlers across index.html & frontend/js/*.js
const jsDir = path.join(rootDir, "frontend", "js");
const jsFiles = fs.readdirSync(jsDir).filter((f) => f.endsWith(".js")).sort();
const combinedJs = jsFiles.map((f) => fs.readFileSync(path.join(jsDir, f), "utf8")).join("\n");
{
  const scriptSrcs = [...indexHtml.matchAll(/<script\s+src="(js\/[^"]+)"/g)].map((m) => m[1]);
  for (const srcPath of scriptSrcs) {
    assert.ok(fs.existsSync(path.join(rootDir, "frontend", srcPath)), `Missing script file referenced in index.html: ${srcPath}`);
  }
  assert.equal(new Set(scriptSrcs).size, scriptSrcs.length, "Duplicate <script> tags in index.html");
  assert.ok(scriptSrcs.includes("js/store.js") && scriptSrcs.includes("js/app.js"), "store.js and app.js must be loaded in index.html");

  const handlerNames = new Set();
  const attrRegex = /\bon(?:click|change|input|submit|keydown|keyup|focus|blur)="([^"]+)"/g;
  for (const source of [indexHtml, combinedJs]) {
    for (const m of source.matchAll(attrRegex)) {
      const expr = m[1];
      for (const fnMatch of expr.matchAll(/(?<![.\w$])([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(/g)) {
        const fn = fnMatch[1];
        if (!["if", "return", "event", "this", "window", "document", "console", "confirm", "alert", "print", "Number", "String", "Boolean", "Math", "encodeURIComponent", "decodeURIComponent"].includes(fn)) {
          handlerNames.add(fn);
        }
      }
    }
  }

  const missingHandlers = [];
  for (const fn of handlerNames) {
    const escapedFn = fn.replace(/\$/g, "\\$");
    const defRegex = new RegExp(
      `(?:function\\s+${escapedFn}(?![\\w$])|window\\.${escapedFn}\\s*=|(?:const|let|var)\\s+${escapedFn}\\s*=)`
    );
    if (!defRegex.test(combinedJs)) {
      missingHandlers.push(fn);
    }
  }
  assert.deepEqual(missingHandlers, [], `Missing inline handler definitions: ${missingHandlers.join(", ")}`);
  console.log(`[PASS] 3. Scripts (${scriptSrcs.length}) & Inline handler check (${handlerNames.size} handlers verified)`);
}

// 4. Verify every apiFetch("/api/...") call in frontend/js/*.js matches a route in backend/src/
const routesDir = path.join(rootDir, "backend", "src", "routes");
const routeFiles = fs.existsSync(routesDir)
  ? fs.readdirSync(routesDir).filter((f) => f.endsWith(".js")).map((f) => path.join(routesDir, f))
  : [];
const backendIndex = [
  fs.readFileSync(path.join(rootDir, "backend", "src", "index.js"), "utf8"),
  ...routeFiles.map((f) => fs.readFileSync(f, "utf8"))
].join("\n");
{
  const apiCalls = new Set();
  for (const m of combinedJs.matchAll(/apiFetch\(\s*([`"'])(\/api\/[^`"']+)\1/g)) {
    const raw = m[2].split("?")[0];
    const normalized = raw.replace(/\$\{[^}]+\}/g, ":param");
    apiCalls.add(normalized);
  }

  // Extract backend route patterns
  const exactRoutes = new Set();
  for (const m of backendIndex.matchAll(/path\s*===\s*"(\/api\/[^"]+)"/g)) {
    exactRoutes.add(m[1]);
  }
  const regexRoutes = [];
  for (const m of backendIndex.matchAll(/path\.match\(\s*\/\^(\\\/api\\\/.+?)\$\/\s*\)/g)) {
    const rawPattern = m[1].replace(/\\\//g, "/");
    regexRoutes.push(new RegExp(`^${rawPattern}$`));
  }

  const unmatched = [];
  for (const callPath of apiCalls) {
    const testPath = callPath.replace(/:param/g, "123");
    if (exactRoutes.has(callPath)) continue;
    if (regexRoutes.some((rx) => rx.test(testPath))) continue;
    // Also check startsWith("/api/...") routes in backend
    const prefixMatch = backendIndex.includes(`"${callPath}"`) ||
      (callPath.includes(":param") && backendIndex.includes(callPath.split(":param")[0]));
    if (!prefixMatch) {
      unmatched.push(callPath);
    }
  }

  assert.deepEqual(unmatched, [], `Unmatched frontend apiFetch routes: ${unmatched.join(", ")}`);
  console.log(`[PASS] 4. Frontend -> Backend API route check (${apiCalls.size} endpoints verified)`);
}

console.log("=== ALL PHASE B VERIFICATION CHECKS PASSED ===");
