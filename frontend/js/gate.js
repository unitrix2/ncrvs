// ==================== DIGITAL QR GATE PASS & GATE CONTROL SCANNER ====================
let gateHtml5Qr = null;
let gateScannerRunning = false;
let gateTorchOn = false;
let gateLastScan = { text: "", at: 0 };
let activeGateLookup = null;

async function openQrPassModal(userId, vehicleNo = "") {
  const u = (state.users || []).find((x) => Number(x.id) === Number(userId)) ||
            (directoryReportCache || []).find((x) => Number(x.id) === Number(userId)) ||
            (state.user && Number(state.user.id) === Number(userId) ? state.user : null);
  if (!u) {
    showToast("User record not loaded.", "error");
    return;
  }
  const vehs = u.vehicles || [];
  const veh = vehicleNo
    ? vehs.find((v) => (v.vehicle_no || "").toUpperCase() === vehicleNo.toUpperCase())
    : vehs[0];
  if (!veh) {
    showToast("No vehicle registered for this user.", "error");
    return;
  }

  await loadStickerPolicyOnce();

  let extra = {};
  try { extra = JSON.parse(u.extra_data_json || "{}"); } catch { extra = {}; }

  let resolvedCat = veh.category || extra.category || u.category || (u.firm_id || u.firm_name ? "Contractual Staff" : "Railway Staff");
  if (/^contractor$/i.test(resolvedCat)) resolvedCat = "Contractual Staff";
  else if (/^staff$/i.test(resolvedCat)) resolvedCat = "Railway Staff";
  const qrItem = {
    vehicle_id: veh.id,
    vehicle_no: veh.vehicle_no,
    vehicle_type: veh.vehicle_type || "2W",
    vehicle_model: veh.vehicle_model || "",
    category: resolvedCat,
    pass_status: veh.pass_status || "ACTIVE",
    user_id: u.id,
    username: u.username || "",
    full_name: u.full_name || "Rider",
    designation: u.designation || "",
    dl_no: veh.dl_no || extra.dl_no || "",
    mobile: u.mobile || "",
    aadhaar_no: extra.aadhaar_no || "",
    dept: u.firm_name || u.department || u.designation || "Kanpur Depot",
    rider_photo: extra.rider_photo || "",
    extra,
    digital_token: veh.digital_token || "",
    qr_payload: `NCRVS:VEH:${veh.vehicle_no}:U${u.id}`
  };

  const qrPayload = buildStickerQrPayload(qrItem);
  $("qr-pass-name").textContent = u.full_name || "Rider";
  $("qr-pass-meta").textContent = `@${u.username} • ${getFriendlyRoleName(u.role, u.role_name)} • ${u.mobile || "No Mobile"}`;
  $("qr-pass-veh").textContent = `${veh.vehicle_no} (${veh.vehicle_type || "2W"})`;
  $("qr-pass-dept").textContent = u.firm_name || u.department || u.designation || "Coaching Depot Kanpur";
  const qrMode = $("stk-qr-mode")?.value || "COMPACT_ID";
  $("qr-code-caption").textContent = qrMode === "DIGITAL_URL"
    ? `Digital Pass QR • ${veh.vehicle_no}`
    : (qrPayload.length > 48 ? `NCRVS:VEH:${veh.vehicle_no}:U${u.id}` : qrPayload);

  const stEl = $("qr-pass-status");
  if (stEl) {
    stEl.textContent = veh.pass_status || "ACTIVE";
    stEl.className = `u-role-tag ${veh.pass_status === "ACTIVE" ? "rider" : "admin"}`;
  }

  const av = $("qr-pass-avatar");
  if (av) {
    av.innerHTML = extra.rider_photo
      ? `<img src="${esc(extra.rider_photo)}" alt="Rider" />`
      : esc((u.full_name || "R").charAt(0).toUpperCase());
  }

  const canvasHost = $("qr-code-canvas");
  if (canvasHost) {
    canvasHost.innerHTML = "";
    if (window.QRCode) {
      const ecKey = String(stickerElementStyles.qr?.ec || "M").toUpperCase();
      const ecLvl = window.QRCode.CorrectLevel?.[ecKey] ?? window.QRCode.CorrectLevel.M;
      const qrDark = (stickerElementStyles.qr?.color && stickerElementStyles.qr.color !== "#000000") ? stickerElementStyles.qr.color : "#000000";
      const qrBgMode = stickerElementStyles.qr?.bg_mode || "MATCH";
      const qrLight = qrBgMode === "CUSTOM" ? (stickerElementStyles.qr?.bg_color || "#ffffff") : "#ffffff";
      new window.QRCode(canvasHost, {
        text: qrPayload,
        width: 156,
        height: 156,
        colorDark: qrDark,
        colorLight: qrLight,
        correctLevel: ecLvl
      });
    } else {
      canvasHost.textContent = qrPayload;
    }
  }
  $("qr-pass-modal")?.classList.remove("hidden");
}

function closeQrPassModal() {
  $("qr-pass-modal")?.classList.add("hidden");
}

function downloadQrPassPng() {
  const host = $("qr-code-canvas");
  const canvas = host?.querySelector("canvas");
  const img = host?.querySelector("img");
  const dataUrl = canvas ? canvas.toDataURL("image/png") : img?.src;
  if (!dataUrl) {
    showToast("QR image not ready.", "error");
    return;
  }
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `${($("qr-pass-veh")?.textContent || "NCRVS_QR").replace(/[^a-zA-Z0-9_-]/g, "_")}_QR.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast("QR Pass downloaded!", "success");
}

async function loadGateDashboard() {
  try {
    const res = await apiFetch("/api/gate/inside");
    const inside = res.inside || [];
    const recent = res.recent || [];
    if ($("sb-inside-pill")) $("sb-inside-pill").textContent = inside.length;
    if ($("gate-inside-badge")) $("gate-inside-badge").textContent = `Inside Depot: ${inside.length}`;
    if ($("gate-stat-inside")) $("gate-stat-inside").textContent = inside.length;
    if ($("gate-stat-recent")) $("gate-stat-recent").textContent = recent.length;

    const insideHost = $("gate-inside-host");
    if (insideHost) {
      insideHost.innerHTML = inside.length
        ? `<div class="dir-table-wrap"><table class="dir-table">
            <thead><tr><th>Vehicle</th><th>Owner</th><th>Gate &amp; In Time (IST)</th><th>Action</th></tr></thead>
            <tbody>${inside.map((r) => `<tr>
              <td class="mono" style="font-weight:700;">${esc(r.vehicle_no)}<span class="tbl-sub-txt">${esc(r.vehicle_type || "2W")}</span></td>
              <td><strong>${esc(r.owner_name || "—")}</strong><span class="tbl-sub-txt">${esc(r.firm_name || r.department || "—")}</span></td>
              <td class="mono" style="font-size:0.72rem;">${esc(r.gate_name || "Main Gate")}<span class="tbl-sub-txt">${esc(formatIST(r.entry_time))}</span></td>
              <td><button type="button" class="btn-secondary amber" onclick="quickGateExit('${esc(r.vehicle_no)}')">Mark Exit</button></td>
            </tr>`).join("")}</tbody>
          </table></div>`
        : `<div class="muted-sm" style="padding:0.75rem 0;">No vehicles currently inside Depot.</div>`;
    }

    const recentHost = $("gate-recent-host");
    if (recentHost) {
      recentHost.innerHTML = recent.length
        ? `<div class="dir-table-wrap"><table class="dir-table">
            <thead><tr><th>Vehicle</th><th>Movement</th><th>Source / GPS</th><th>Timing (IST)</th></tr></thead>
            <tbody>${recent.map((r) => {
              const isSelf = String(r.entry_source || "").startsWith("RIDER_SELF");
              const srcLabel = r.entry_source === "RIDER_SELF_DYNAMIC" ? "Self-Dyn QR" : r.entry_source === "RIDER_SELF_POSTER" ? "Self-Poster" : "Guard";
              const gpsTxt = r.gps_info ? ` • ${r.gps_info}` : "";
              const flagBtns = isSelf && r.verification_flag !== "GUARD_PHOTO_OK"
                ? `<div style="display:flex;gap:0.25rem;margin-top:0.25rem;">
                    <button type="button" class="btn-ghost-sm" style="padding:0.15rem 0.4rem;font-size:0.65rem;" onclick="verifyRiderSelfScan(${r.id},'OK')">OK</button>
                    <button type="button" class="btn-ghost-sm" style="padding:0.15rem 0.4rem;font-size:0.65rem;color:#f87171;" onclick="verifyRiderSelfScan(${r.id},'FLAG')">Flag</button>
                  </div>`
                : (r.verification_flag === "GUARD_PHOTO_OK" ? `<span class="tbl-sub-txt" style="color:var(--emerald);">Guard Verified</span>` : "");
              return `<tr>
              <td class="mono" style="font-weight:700;">${esc(r.vehicle_no)}<span class="tbl-sub-txt">${esc(r.owner_name || "—")}</span></td>
              <td><span class="u-role-tag ${r.movement_type === "ENTRY" ? "rider" : "admin"}">${esc(r.movement_type)}</span></td>
              <td><span class="pass-pill" style="font-size:0.68rem;">${esc(srcLabel)}${esc(gpsTxt)}</span>${flagBtns}</td>
              <td class="mono" style="font-size:0.72rem;">${esc(formatIST(r.exit_time || r.entry_time))}</td>
            </tr>`;
            }).join("")}</tbody>
          </table></div>`
        : `<div class="muted-sm" style="padding:0.75rem 0;">No gate movements recorded yet.</div>`;
    }
  } catch {}
}

let gateScanAudioCtx = null;

function warmScanAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!gateScanAudioCtx) gateScanAudioCtx = new AC();
    if (gateScanAudioCtx.state === "suspended") gateScanAudioCtx.resume();
  } catch {}
}

function playScanSuccessBeep() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!gateScanAudioCtx) gateScanAudioCtx = new AC();
    const ctx = gateScanAudioCtx;
    if (ctx.state === "suspended") ctx.resume();
    const now = ctx.currentTime;

    const tone = (freq, start, dur, vol = 0.16) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(vol, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    tone(980, now, 0.08, 0.16);
    tone(1480, now + 0.075, 0.13, 0.18);
  } catch {}
}

async function toggleGateQrScanner() {
  if (gateScannerRunning) {
    await stopGateQrScanner();
    return;
  }
  if (!window.Html5Qrcode) {
    showToast("QR Scanner library still loading.", "error");
    return;
  }
  warmScanAudio();
  try {
    const stage = $("gate-qr-stage");
    stage?.classList.remove("hidden", "scan-success-glow");
    $("gate-qr-placeholder")?.classList.add("hidden");
    const qrOpts = {
      verbose: false,
      experimentalFeatures: { useBarCodeDetectorIfSupported: true }
    };
    if (window.Html5QrcodeSupportedFormats?.QR_CODE !== undefined) {
      qrOpts.formatsToSupport = [window.Html5QrcodeSupportedFormats.QR_CODE];
    }
    gateHtml5Qr = new window.Html5Qrcode("gate-qr-reader", qrOpts);
    await gateHtml5Qr.start(
      { facingMode: "environment" },
      {
        fps: 20,
        disableFlip: false,
        videoConstraints: {
          facingMode: "environment",
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        qrbox: (vw, vh) => {
          const s = Math.max(170, Math.min(300, Math.floor(Math.min(vw, vh) * 0.82)));
          return { width: s, height: s };
        }
      },
      async (decodedText) => {
        const now = Date.now();
        if (decodedText === gateLastScan.text && now - gateLastScan.at < 2500) return;
        gateLastScan = { text: decodedText, at: now };
        playScanSuccessBeep();
        if (navigator.vibrate) navigator.vibrate([50, 30, 70]);
        stage?.classList.add("scan-success-glow");
        await new Promise((r) => setTimeout(r, 340));
        await stopGateQrScanner();
        await lookupGateVehicle(decodedText, true);
      },
      () => {}
    );
    try { await gateHtml5Qr.applyVideoConstraints({ focusMode: "continuous" }); } catch {}
    gateScannerRunning = true;
    gateTorchOn = false;
    $("gate-scan-toggle-btn")?.classList.add("is-scanning");
    if ($("gate-scan-btn-lbl")) $("gate-scan-btn-lbl").textContent = "Stop Scanner";
    if ($("gate-scan-btn-sub")) $("gate-scan-btn-sub").textContent = "Camera active — point at QR";
    $("gate-torch-btn")?.classList.remove("hidden");
  } catch (err) {
    $("gate-qr-stage")?.classList.add("hidden");
    $("gate-qr-placeholder")?.classList.remove("hidden");
    showToast("Camera error: " + (err?.message || err), "error");
  }
}

async function stopGateQrScanner() {
  if (gateHtml5Qr && gateScannerRunning) {
    try { await gateHtml5Qr.stop(); } catch {}
    try { gateHtml5Qr.clear(); } catch {}
  }
  gateHtml5Qr = null;
  gateScannerRunning = false;
  gateTorchOn = false;
  $("gate-scan-toggle-btn")?.classList.remove("is-scanning");
  if ($("gate-scan-btn-lbl")) $("gate-scan-btn-lbl").textContent = "Start QR Scanner";
  if ($("gate-scan-btn-sub")) $("gate-scan-btn-sub").textContent = "Tap to open camera & scan pass";
  if ($("gate-torch-btn")) {
    $("gate-torch-btn").textContent = "Flash Off";
    $("gate-torch-btn").classList.add("hidden");
  }
  $("gate-qr-stage")?.classList.remove("scan-success-glow");
  $("gate-qr-stage")?.classList.add("hidden");
  $("gate-qr-placeholder")?.classList.remove("hidden");
}

async function toggleGateTorch() {
  if (!gateHtml5Qr || !gateScannerRunning) return;
  try {
    const next = !gateTorchOn;
    await gateHtml5Qr.applyVideoConstraints({ advanced: [{ torch: next }] });
    gateTorchOn = next;
    if ($("gate-torch-btn")) $("gate-torch-btn").textContent = next ? "Flash On" : "Flash Off";
  } catch {
    showToast("Flashlight not supported on this camera.", "error");
  }
}

async function scanGateQrFromFile(input) {
  const file = input.files?.[0];
  if (!file || !window.Html5Qrcode) return;
  try {
    warmScanAudio();
    const qr = new window.Html5Qrcode("gate-qr-reader");
    const decoded = await qr.scanFile(file, false);
    qr.clear();
    playScanSuccessBeep();
    lookupGateVehicle(decoded, true);
  } catch {
    showToast("No valid QR code found in image.", "error");
  } finally {
    input.value = "";
  }
}

function handleManualGateLookup(e) {
  e.preventDefault();
  const q = $("gate-manual-input")?.value.trim();
  if (!q) return;
  lookupGateVehicle(q);
}

async function lookupGateVehicle(query, scrollToCard = false) {
  const host = $("gate-verify-host");
  if (!host) return;
  let cleanQuery = String(query || "").trim();
  if (/^https?:\/\//i.test(cleanQuery) && cleanQuery.includes("pass=")) {
    try {
      const u = new URL(cleanQuery);
      cleanQuery = u.searchParams.get("pass") || cleanQuery;
    } catch {}
  }
  try {
    const res = await apiFetch(`/api/gate/lookup?q=${encodeURIComponent(cleanQuery)}`);
    if (res.multiple && Array.isArray(res.matches)) {
      host.classList.remove("hidden");
      host.innerHTML = `
        <div class="gate-verify-card gv-reveal-anim">
          <div class="gv-status-strip ok" style="margin-bottom:0.75rem;">
            <span class="gv-strip-left">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <strong>${res.matches.length} MATCHES FOR "${esc(res.query || cleanQuery)}"</strong>
            </span>
            <span class="muted-sm">Tap a vehicle to verify</span>
          </div>
          <div class="gv-match-list">
            ${res.matches.map((m) => `
              <button type="button" class="gv-match-item" onclick="lookupGateVehicle('${esc(m.vehicle_no)}', true)">
                <div class="gv-match-avatar">
                  ${m.rider_photo ? `<img src="${esc(m.rider_photo)}" alt="Rider" />` : `<span>${esc((m.full_name || "U").charAt(0).toUpperCase())}</span>`}
                </div>
                <div class="gv-match-info">
                  <div class="gv-match-top">
                    <span class="mono gv-match-veh">${esc(m.vehicle_no)}</span>
                    <span class="u-role-tag ${m.pass_status === "ACTIVE" ? "rider" : "admin"}">${esc(m.pass_status)}</span>
                  </div>
                  <strong>${esc(m.full_name)}</strong>
                  <small>${esc(m.mobile || m.username || "—")}${m.dept ? ` &bull; ${esc(m.dept)}` : ""}</small>
                </div>
                <span class="gv-match-go">&rarr;</span>
              </button>
            `).join("")}
          </div>
        </div>
      `;
      if (scrollToCard) host.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    activeGateLookup = res;
    const v = res.vehicle;
    const o = res.owner;
    const isInside = !!res.inside;
    const nextAction = isInside ? "EXIT" : "ENTRY";
    const passActive = (v.pass_status || "ACTIVE") === "ACTIVE";

    const riderMedia = o?.rider_photo
      ? `<img src="${esc(o.rider_photo)}" alt="Rider" onclick="openPhotoLightbox('${esc(o.rider_photo)}', '${esc(o.full_name || "Rider")} - Rider Photo')" />`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;

    const vehMedia = v.vehicle_photo
      ? `<img src="${esc(v.vehicle_photo)}" alt="Vehicle" onclick="openPhotoLightbox('${esc(v.vehicle_photo)}', '${esc(v.vehicle_no)} - Vehicle Photo')" />`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="5.5" cy="17.5" r="2.5"/><circle cx="18.5" cy="17.5" r="2.5"/><path d="M15 6h-4l-2 5H4.5"/><path d="M8 17.5h7l2.5-6.5H13l-1.5-5"/><path d="M15 6l2 2"/></svg>`;

    host.classList.remove("hidden");
    host.innerHTML = `
      <div class="gate-verify-card gv-reveal-anim ${passActive ? "is-verified" : "is-revoked"}">
        <div class="gv-status-strip ${passActive ? "ok" : "warn"}">
          <span class="gv-strip-left">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
            <strong>${passActive ? "VERIFIED GATE PASS" : "PASS INACTIVE / REVOKED"}</strong>
          </span>
          <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
            <span class="u-role-tag ${passActive ? "rider" : "admin"}">${esc(v.pass_status || "ACTIVE")}</span>
            <span class="u-role-tag ${isInside ? "admin" : "rider"}">${isInside ? "INSIDE DEPOT" : "OUTSIDE"}</span>
          </div>
        </div>

        <div class="gv-hero-head">
          <div class="gv-veh-pill mono">${esc(v.vehicle_no)}</div>
          <div class="gv-veh-meta">${esc(v.vehicle_type || "2W")}${v.vehicle_model ? ` &bull; ${esc(v.vehicle_model)}` : ""}${v.category ? ` &bull; ${esc(v.category)}` : ""}</div>
        </div>

        <div class="gv-photos-row">
          <div class="gv-photo-card ${o?.rider_photo ? "clickable" : ""}">
            <div class="gv-photo-box">${riderMedia}</div>
            <span>Rider Photo</span>
          </div>
          <div class="gv-photo-card ${v.vehicle_photo ? "clickable" : ""}">
            <div class="gv-photo-box">${vehMedia}</div>
            <span>Vehicle Photo</span>
          </div>
          <div class="gv-rider-info">
            <h4>${esc(o?.full_name || "Unknown Rider")}</h4>
            <div class="gv-info-pills">
              <div class="gv-info-line">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                <span class="mono">${esc(o?.mobile || "No Mobile")}</span>
              </div>
              <div class="gv-info-line">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/></svg>
                <span>${esc(o?.firm_name || o?.department || "Kanpur Depot")}${o?.designation ? ` &bull; ${esc(o.designation)}` : ""}</span>
              </div>
              <div class="gv-info-line">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="7" y1="9" x2="17" y2="9"/><line x1="7" y1="13" x2="13" y2="13"/></svg>
                <span>${esc(o?.role || "RIDER")}${v.dl_no ? ` &bull; DL: ${esc(v.dl_no)}` : ""}</span>
              </div>
              ${isInside && res.open_entry?.entry_time ? `<div class="gv-info-line is-amber">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                <span class="mono">In: ${esc(formatIST(res.open_entry.entry_time))} (${esc(res.open_entry.gate_name || "Main Gate")})</span>
              </div>` : ""}
            </div>
          </div>
        </div>

        ${res.active_exit_pass ? `<div class="gv-exit-pass-banner ok">
          <div class="gv-ep-head">
            <span class="gv-ep-title">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>
              <strong>EXIT PERMISSION APPROVED (${esc(res.active_exit_pass.pass_code)})</strong>
            </span>
            ${res.active_exit_pass.is_proxy ? `<span class="gv-proxy-badge">PROXY DRIVER</span>` : ""}
          </div>
          <div class="gv-ep-meta">
            <span><strong>Approved By:</strong> ${esc(res.active_exit_pass.approver_name || "SSE / Admin")}${res.active_exit_pass.approver_designation ? ` (${esc(res.active_exit_pass.approver_designation)})` : ""}</span>
            <span><strong>Driver Taking Vehicle:</strong> ${esc(res.active_exit_pass.driver_name || o?.full_name || "Owner")}${res.active_exit_pass.driver_mobile ? ` (${esc(res.active_exit_pass.driver_mobile)})` : ""}</span>
            ${(res.active_exit_pass.approver_remarks || res.active_exit_pass.reason) ? `<span><strong>Remark:</strong> ${esc(res.active_exit_pass.approver_remarks || res.active_exit_pass.reason)}</span>` : ""}
          </div>
        </div>` : (isInside && res.require_exit_permission ? `<div class="gv-exit-pass-banner warn">
          <div class="gv-ep-head">
            <span class="gv-ep-title">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              <strong>EXIT PERMISSION REQUIRED (NO ACTIVE PASS)</strong>
            </span>
          </div>
          <div class="gv-ep-meta">
            <span>Ask SSE / JE or authorized Admin to grant a Gate Exit Pass before marking EXIT.</span>
          </div>
        </div>` : "")}

        <div class="gv-controls-box">
          <div class="grid-2" style="gap:0.65rem;margin-bottom:0.65rem;">
            <div class="field" style="margin:0;">
              <label for="gate-name-sel">Gate Name</label>
              <div class="input-wrap no-icon">
                <select id="gate-name-sel">
                  <option value="Main Gate">Main Gate</option>
                  <option value="Yard Gate">Yard Gate</option>
                  <option value="Workshop Gate">Workshop Gate</option>
                </select>
              </div>
            </div>
            <div class="field" style="margin:0;">
              <label for="gate-safety-sel">Safety Check (Helmet / DL / Pass)</label>
              <div class="input-wrap no-icon">
                <select id="gate-safety-sel">
                  <option value="PASS">PASS (All Compliant)</option>
                  <option value="FLAGGED">FLAGGED (No Helmet / Violation)</option>
                </select>
              </div>
            </div>
          </div>

          <div class="field" style="margin:0;">
            <label for="gate-notes-inp">Remarks (Optional)</label>
            <div class="input-wrap no-icon">
              <input id="gate-notes-inp" type="text" placeholder="e.g. Helmet worn, DL verified" />
            </div>
          </div>
        </div>

        <div class="gv-actions-bar">
          <button type="button" class="gv-btn-main ${isInside ? "exit" : "entry"}" onclick="submitGateScan('${esc(v.vehicle_no)}', '${nextAction}')">
            ${isInside
              ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg><span>Mark EXIT (OUT)</span>`
              : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg><span>Allow ENTRY (IN)</span>`}
          </button>
          <button type="button" class="btn-secondary amber" onclick="toggleGateQrScanner()" title="Scan Next QR">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
            <span>Scan Next</span>
          </button>
        </div>
      </div>
    `;
    enhanceAllSelects(host);
    if (scrollToCard) {
      host.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } catch (err) {
    host.classList.remove("hidden");
    showToast(err.message, "error");
    host.innerHTML = `<div class="alert-error" style="margin:0;">${esc(err.message)}</div>`;
    if (scrollToCard) host.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

async function submitGateScan(vehicleNo, action) {
  try {
    const res = await apiFetch("/api/gate/scan", {
      method: "POST",
      body: JSON.stringify({
        vehicle_no: vehicleNo,
        action,
        gate_name: $("gate-name-sel")?.value || "Main Gate",
        safety_status: $("gate-safety-sel")?.value || "PASS",
        safety_notes: $("gate-notes-inp")?.value.trim() || ""
      })
    });
    showToast(res.message || `${action} recorded!`, "success");
    await lookupGateVehicle(vehicleNo);
    await loadGateDashboard();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function quickGateExit(vehicleNo) {
  try {
    const res = await apiFetch("/api/gate/scan", {
      method: "POST",
      body: JSON.stringify({ vehicle_no: vehicleNo, action: "EXIT", gate_name: "Main Gate", safety_status: "PASS" })
    });
    showToast(res.message || "Exit recorded!", "success");
    await loadGateDashboard();
  } catch (err) {
    showToast(err.message, "error");
  }
}


// ==================== DYNAMIC GATE QR, RIDER SELF-SCAN & GPS GEOFENCE ====================
let dynGateQrTimer = null;
let dynGateSecLeft = 60;
let dynGateIntervalSec = 60;

function haversineClientMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function openDynamicGateQrModal() {
  $("dyn-gate-qr-modal")?.classList.remove("hidden");
  fetchAndRenderDynamicGateQr();
  clearInterval(dynGateQrTimer);
  dynGateQrTimer = setInterval(() => {
    dynGateSecLeft--;
    if (dynGateSecLeft <= 0) {
      fetchAndRenderDynamicGateQr();
      return;
    }
    if ($("dyn-gate-qr-timer")) $("dyn-gate-qr-timer").textContent = `Refreshing in ${dynGateSecLeft}s (Interval: ${dynGateIntervalSec}s)`;
    if ($("dyn-gate-qr-bar")) $("dyn-gate-qr-bar").style.width = `${Math.max(0, Math.min(100, (dynGateSecLeft / Math.max(1, dynGateIntervalSec)) * 100))}%`;
  }, 1000);
}

function closeDynamicGateQrModal() {
  clearInterval(dynGateQrTimer);
  dynGateQrTimer = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  $("dyn-gate-qr-modal")?.classList.add("hidden");
}

function toggleDynGateFullscreen() {
  const card = $("dyn-gate-qr-card");
  if (!card) return;
  if (!document.fullscreenElement) {
    card.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

async function fetchAndRenderDynamicGateQr() {
  try {
    const res = await apiFetch("/api/gate/qr-token");
    dynGateIntervalSec = Number(res.interval_sec || 60);
    dynGateSecLeft = Number(res.expires_in_sec || dynGateIntervalSec);
    if ($("dyn-gate-qr-timer")) $("dyn-gate-qr-timer").textContent = `Refreshing in ${dynGateSecLeft}s (Interval: ${dynGateIntervalSec}s)`;
    if ($("dyn-gate-qr-bar")) $("dyn-gate-qr-bar").style.width = `${Math.max(0, Math.min(100, (dynGateSecLeft / Math.max(1, dynGateIntervalSec)) * 100))}%`;
    const kioskBtn = document.querySelector("#dyn-gate-qr-card button[onclick='toggleDynGateFullscreen()']");
    if (kioskBtn) kioskBtn.classList.toggle("hidden", res.kiosk_enabled === false);
    const box = $("dyn-gate-qr-box");
    if (box) {
      box.innerHTML = "";
      if (res.dynamic_enabled === false) {
        box.innerHTML = `<div class="muted-sm" style="padding:1.5rem;color:#ef4444;">Dynamic Gate QR is disabled in Control Panel &rarr; GPS &amp; Gate Policy.</div>`;
      } else if (window.QRCode) {
        new window.QRCode(box, {
          text: res.payload,
          width: 240,
          height: 240,
          colorDark: "#000000",
          colorLight: "#ffffff",
          correctLevel: window.QRCode.CorrectLevel.M
        });
      }
    }
  } catch (err) {
    showToast(err.message || "Failed to load Dynamic Gate QR", "error");
  }
}

async function verifyRiderSelfScan(logId, verdict) {
  try {
    await apiFetch("/api/gate/verify-self-scan", {
      method: "POST",
      body: JSON.stringify({ log_id: logId, verdict })
    });
    showToast(verdict === "OK" ? "Rider self-scan verified OK!" : "Rider self-scan flagged!", verdict === "OK" ? "success" : "error");
    loadGateDashboard();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// ==================== RIDER SELF-SCAN & GPS ====================
let riderProfileCache = null;
let riderGatePolicy = null;
let riderGpsCoords = null;
let riderScanAction = "ENTRY";
let riderQrScanner = null;
let riderQrRunning = false;
let riderTorchOn = false;

async function loadRiderSelfDashboard() {
  try {
    const res = await apiFetch("/api/rider/me");
    riderProfileCache = res;
    riderGatePolicy = res.policy || {};
    if ($("rider-welcome-name")) $("rider-welcome-name").textContent = res.user?.full_name || state.user?.full_name || "Rider";

    const vehSel = $("rider-veh-select");
    const vehicles = res.vehicles || [];
    if (vehSel) {
      const prev = vehSel.value;
      vehSel.innerHTML = vehicles.length
        ? vehicles.map((v) => `<option value="${esc(v.vehicle_no)}">${esc(v.vehicle_no)} (${esc(v.vehicle_type || "2W")}) &bull; ${v.inside ? "INSIDE" : "OUTSIDE"}</option>`).join("")
        : `<option value="">No vehicle registered</option>`;
      if (prev && vehicles.some((v) => v.vehicle_no === prev)) vehSel.value = prev;
      syncCustomSelect(vehSel);
    }
    onRiderVehicleChange();

    const logs = res.logs || [];
    if ($("rider-logs-count")) $("rider-logs-count").textContent = String(logs.length);
    const logsHost = $("rider-logs-host");
    if (logsHost) {
      logsHost.innerHTML = logs.length
        ? `<div class="dir-table-wrap"><table class="dir-table">
            <thead><tr><th>Vehicle</th><th>Action</th><th>Source / GPS</th><th>Timing (IST)</th></tr></thead>
            <tbody>${logs.map((l) => {
              const src = l.entry_source === "RIDER_SELF_DYNAMIC" ? "Dynamic QR" : l.entry_source === "RIDER_SELF_POSTER" ? "Poster QR" : "Guard";
              return `<tr>
                <td class="mono" style="font-weight:700;">${esc(l.vehicle_no)}</td>
                <td><span class="u-role-tag ${l.movement_type === "ENTRY" ? "rider" : "admin"}">${esc(l.movement_type)}</span></td>
                <td><span class="pass-pill" style="font-size:0.68rem;">${esc(src)}${l.gps_info ? ` &bull; ${esc(l.gps_info)}` : ""}</span></td>
                <td class="mono" style="font-size:0.72rem;">${esc(formatIST(l.exit_time || l.entry_time))}</td>
              </tr>`;
            }).join("")}</tbody>
          </table></div>`
        : `<div class="muted-sm" style="padding:1rem 0;">No gate movements recorded yet.</div>`;
    }
    refreshRiderGps(false);
  } catch (err) {
    showToast(err.message || "Failed to load Rider pass", "error");
  }
}

function onRiderVehicleChange() {
  const vehNo = $("rider-veh-select")?.value || "";
  const v = (riderProfileCache?.vehicles || []).find((x) => x.vehicle_no === vehNo) || (riderProfileCache?.vehicles || [])[0];
  const inside = !!v?.inside;
  const stEl = $("rider-inside-status-val");
  if (stEl) {
    stEl.textContent = inside ? "INSIDE DEPOT" : "OUTSIDE";
    stEl.style.color = inside ? "var(--emerald)" : "var(--amber)";
  }
  const pill = $("sb-rider-status-pill");
  if (pill) {
    pill.textContent = inside ? "IN" : "OUT";
    pill.className = `sb-pill ${inside ? "emerald" : ""}`;
  }
  const defMode = riderGatePolicy?.default_scan_mode || "AUTO_TOGGLE";
  if (defMode === "ENTRY_FIRST") setRiderScanAction("ENTRY");
  else if (defMode === "EXIT_FIRST") setRiderScanAction("EXIT");
  else setRiderScanAction(inside ? "EXIT" : "ENTRY");
}

function setRiderScanAction(act) {
  riderScanAction = act === "EXIT" ? "EXIT" : "ENTRY";
  const inBtn = $("rider-act-entry");
  const outBtn = $("rider-act-exit");
  if (inBtn) {
    inBtn.className = riderScanAction === "ENTRY" ? "btn-secondary emerald active-fx" : "btn-ghost-sm";
  }
  if (outBtn) {
    outBtn.className = riderScanAction === "EXIT" ? "btn-secondary amber active-fx" : "btn-ghost-sm";
  }
}

function updateRiderGpsPill() {
  const pill = $("rider-gps-pill");
  if (!pill) return;
  const pol = riderGatePolicy || {};
  if (!riderGpsCoords) {
    pill.textContent = pol.gps_enabled ? "GPS Required • Waiting for location..." : "GPS Check Off • Location optional";
    pill.style.color = pol.gps_enabled ? "#fbbf24" : "var(--text-muted)";
    return;
  }
  if (pol.gate_configured && typeof pol.gate_lat === "number" && typeof pol.gate_lng === "number") {
    const dist = Math.round(haversineClientMeters(riderGpsCoords.lat, riderGpsCoords.lng, pol.gate_lat, pol.gate_lng));
    const ok = dist <= Number(pol.gps_radius_m || 150);
    pill.textContent = ok
      ? `GPS OK • ${dist}m from Gate (±${Math.round(riderGpsCoords.acc || 0)}m)`
      : `Outside Gate • ${dist}m away (Allowed: ${pol.gps_radius_m}m)`;
    pill.style.color = ok ? "var(--emerald)" : "#f87171";
  } else {
    pill.textContent = `GPS Ready (±${Math.round(riderGpsCoords.acc || 0)}m)`;
    pill.style.color = "var(--emerald)";
  }
}

function refreshRiderGps(showToastMsg = false) {
  if (!navigator.geolocation) {
    if ($("rider-gps-pill")) $("rider-gps-pill").textContent = "GPS not supported on this device";
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        riderGpsCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
        updateRiderGpsPill();
        if (showToastMsg) showToast("GPS location updated!", "success");
        resolve(riderGpsCoords);
      },
      (err) => {
        updateRiderGpsPill();
        if (showToastMsg) showToast(`GPS Error: ${err.message}`, "error");
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  });
}

function openMyDigitalPass() {
  if (state.user?.id) openQrPassModal(state.user.id);
}

async function toggleRiderQrScanner() {
  if (riderQrRunning) {
    await stopRiderQrScanner();
    return;
  }
  if (!window.Html5Qrcode) {
    showToast("QR Scanner library loading...", "error");
    return;
  }
  warmScanAudio();
  refreshRiderGps(false);
  const stage = $("rider-qr-stage");
  const ph = $("rider-qr-placeholder");
  const btn = $("rider-scan-toggle-btn");
  const lbl = $("rider-scan-btn-lbl");
  const sub = $("rider-scan-btn-sub");
  stage?.classList.remove("hidden");
  if (ph) ph.classList.remove("hidden");
  if (lbl) lbl.textContent = "Starting Camera...";
  if (sub) sub.textContent = "Point camera at Dynamic Gate QR";
  try {
    const readerCfg = { experimentalFeatures: { useBarCodeDetectorIfSupported: true } };
    if (window.Html5QrcodeSupportedFormats) {
      readerCfg.formatsToSupport = [window.Html5QrcodeSupportedFormats.QR_CODE];
    }
    riderQrScanner = new window.Html5Qrcode("rider-qr-reader", readerCfg);
    await riderQrScanner.start(
      { facingMode: "environment" },
      { fps: 18, qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.72); return { width: s, height: s }; } },
      async (decodedText) => {
        playScanSuccessBeep();
        await stopRiderQrScanner();
        await submitRiderSelfScan(decodedText);
      },
      () => {}
    );
    riderQrRunning = true;
    if (ph) ph.classList.add("hidden");
    if (lbl) lbl.textContent = "Stop Gate Scanner";
    if (sub) sub.textContent = "Camera active • Scan Gate QR";
    btn?.classList.add("scanning");
    $("rider-torch-btn")?.classList.remove("hidden");
  } catch (err) {
    stage?.classList.add("hidden");
    if (lbl) lbl.textContent = "Start Gate QR Scanner";
    if (sub) sub.textContent = "Tap to scan Dynamic Gate QR";
    showToast(`Camera error: ${err?.message || err}`, "error");
  }
}

async function stopRiderQrScanner() {
  riderTorchOn = false;
  $("rider-torch-btn")?.classList.add("hidden");
  $("rider-scan-toggle-btn")?.classList.remove("scanning");
  if ($("rider-scan-btn-lbl")) $("rider-scan-btn-lbl").textContent = "Start Gate QR Scanner";
  if ($("rider-scan-btn-sub")) $("rider-scan-btn-sub").textContent = "Tap to scan Dynamic Gate QR";
  if (riderQrScanner && riderQrRunning) {
    try { await riderQrScanner.stop(); } catch {}
    try { await riderQrScanner.clear(); } catch {}
  }
  riderQrScanner = null;
  riderQrRunning = false;
  $("rider-qr-stage")?.classList.add("hidden");
}

async function toggleRiderTorch() {
  if (!riderQrScanner || !riderQrRunning) return;
  try {
    riderTorchOn = !riderTorchOn;
    await riderQrScanner.applyVideoConstraints({ advanced: [{ torch: riderTorchOn }] });
    if ($("rider-torch-btn")) $("rider-torch-btn").textContent = riderTorchOn ? "Flash On" : "Flash Off";
  } catch {
    showToast("Torch not supported on this device.", "info");
  }
}

async function scanRiderQrFromFile(input) {
  const file = input?.files?.[0];
  if (!file || !window.Html5Qrcode) return;
  try {
    const tmp = new window.Html5Qrcode("rider-qr-reader");
    const txt = await tmp.scanFile(file, true);
    await tmp.clear();
    playScanSuccessBeep();
    await submitRiderSelfScan(txt);
  } catch {
    showToast("Could not read Gate QR from image.", "error");
  } finally {
    if (input) input.value = "";
  }
}

async function submitRiderSelfScan(qrCode, override = false) {
  const resBox = $("rider-scan-result");
  const vehNo = $("rider-veh-select")?.value || "";
  const note = $("rider-scan-note")?.value?.trim() || "";
  if (!riderGpsCoords) await refreshRiderGps(false);

  try {
    const res = await apiFetch("/api/rider/self-scan", {
      method: "POST",
      body: JSON.stringify({
        qr_code: qrCode,
        vehicle_no: vehNo,
        action: riderScanAction,
        lat: riderGpsCoords ? riderGpsCoords.lat : null,
        lng: riderGpsCoords ? riderGpsCoords.lng : null,
        accuracy: riderGpsCoords ? riderGpsCoords.acc : null,
        note,
        override
      })
    });
    if (resBox) {
      resBox.className = "pass-pill";
      resBox.style.cssText = "display:block;margin-top:0.75rem;padding:0.75rem 0.9rem;border-color:var(--emerald);color:var(--emerald);";
      resBox.textContent = res.message || `Self ${res.movement_type} recorded!`;
    }
    showToast(res.message || "Gate self-scan recorded!", "success");
    if ($("rider-scan-note")) $("rider-scan-note").value = "";
    await loadRiderSelfDashboard();
  } catch (err) {
    if (err.data?.anti_passback && err.data?.allow_override !== false) {
      const ok = await showInAppConfirm({
        title: "Duplicate Scan Warning",
        message: `${err.message} Do you still want to override and record ${riderScanAction}?`,
        confirmText: `Override ${riderScanAction}`
      });
      if (ok) return submitRiderSelfScan(qrCode, true);
    }
    if (resBox) {
      resBox.className = "alert-error";
      resBox.style.cssText = "display:block;margin-top:0.75rem;";
      resBox.textContent = err.message;
    }
    showToast(err.message, "error");
  }
}


// ==================== GATE EXIT PERMISSION PASSES (FRONTEND) ====================
let exitPassesCache = [];
let exitPassesVehicles = [];
let exitPassesGrantableVehicles = [];
let exitPassesUsers = [];
let exitPassCanGrant = false;
let exitPassFilter = "PENDING";
let exitPassFormMode = "DIRECT";

function populateExitVehicleDropdown() {
  const vSel = $("ep-vehicle-no");
  if (!vSel) return;
  const prevV = vSel.value;
  const list = (exitPassCanGrant && exitPassFormMode === "DIRECT") ? exitPassesGrantableVehicles : exitPassesVehicles;
  vSel.innerHTML = `<option value="">${list.length ? "Select Vehicle" : "No authorized vehicles in your scope"}</option>` + list.map((v) =>
    `<option value="${esc(v.vehicle_no)}">${esc(v.vehicle_no)} (${esc(v.vehicle_type)}) — ${esc(v.owner_name)}</option>`
  ).join("");
  if (prevV && list.some((v) => v.vehicle_no === prevV)) vSel.value = prevV;
  else if (state.user?.vehicles?.length && list.some((v) => v.vehicle_no === state.user.vehicles[0].vehicle_no)) {
    vSel.value = state.user.vehicles[0].vehicle_no;
  }
  syncCustomSelect(vSel);
}

function setExitPassMode(mode) {
  exitPassFormMode = (mode === "REQUEST" || !exitPassCanGrant) ? "REQUEST" : "DIRECT";
  document.querySelectorAll("#ep-mode-bar .cp-tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.epMode === exitPassFormMode);
  });
  const isReq = exitPassFormMode === "REQUEST";
  $("ep-approver-wrap")?.classList.toggle("hidden", !isReq);
  if ($("ep-form-title")) {
    $("ep-form-title").textContent = isReq ? "Request Gate Exit Permission" : "Grant Gate Exit Pass Immediately";
  }
  if ($("ep-remarks-lbl")) {
    $("ep-remarks-lbl").textContent = isReq ? "Reason for Going Out" : "Approver Remarks (Shown to Guard)";
  }
  const submitTxt = $("ep-submit-btn")?.querySelector(".btn-text");
  if (submitTxt) submitTxt.textContent = isReq ? "Send Exit Permission Request" : "Grant Exit Pass Immediately";
  populateExitVehicleDropdown();
}

function openRiderExitRequest() {
  exitPassFormMode = "REQUEST";
  switchDashTab("exit-passes");
}

function setExitPassFilter(status) {
  exitPassFilter = status || "PENDING";
  document.querySelectorAll("#ep-filter-pills .role-pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.ep === exitPassFilter);
  });
  renderExitPassesList();
}

function onExitDriverModeChange() {
  const mode = $("ep-driver-mode")?.value || "SELF";
  $("ep-driver-user-wrap")?.classList.toggle("hidden", mode !== "USER");
  $("ep-driver-custom-wrap")?.classList.toggle("hidden", mode !== "CUSTOM");
  $("ep-driver-mob-wrap")?.classList.toggle("hidden", mode !== "CUSTOM");
}

async function loadExitPasses() {
  try {
    const res = await apiFetch("/api/gate/exit-passes?status=ALL");
    exitPassesCache = res.passes || [];
    exitPassesVehicles = res.vehicles || [];
    exitPassesGrantableVehicles = res.grantable_vehicles || res.vehicles || [];
    exitPassesUsers = res.users || [];
    exitPassCanGrant = !!res.can_grant;

    const pendingCnt = exitPassesCache.filter((p) => p.status === "PENDING").length;
    if ($("sb-exit-passes-pill")) $("sb-exit-passes-pill").textContent = pendingCnt;

    $("ep-mode-bar")?.classList.toggle("hidden", !exitPassCanGrant);
    if (!exitPassCanGrant) exitPassFormMode = "REQUEST";
    setExitPassMode(exitPassFormMode);

    const uSel = $("ep-driver-user");
    if (uSel) {
      uSel.innerHTML = `<option value="">Select Staff / Rider</option>` + exitPassesUsers.map((u) =>
        `<option value="${u.id}">${esc(u.full_name)} (@${esc(u.username)})${u.designation ? ` · ${esc(u.designation)}` : ""}</option>`
      ).join("");
      syncCustomSelect(uSel);
    }

    const apSel = $("ep-target-approver");
    if (apSel) {
      const approvers = exitPassesUsers.filter((u) => u.role === "SUPERVISOR" || u.role === "ADMIN" || /sse|je|incharge|supervisor/i.test(u.designation || ""));
      const list = approvers.length ? approvers : exitPassesUsers;
      apSel.innerHTML = `<option value="">Any Authorized SSE / JE / Admin</option>` + list.map((u) =>
        `<option value="${esc(u.full_name)}">${esc(u.full_name)}${u.designation ? ` (${esc(u.designation)})` : ""}</option>`
      ).join("");
      syncCustomSelect(apSel);
    }

    onExitDriverModeChange();
    renderExitPassesList();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function handleSubmitExitPass(e) {
  e.preventDefault();
  const vehicle_no = $("ep-vehicle-no")?.value || "";
  const driver_mode = $("ep-driver-mode")?.value || "SELF";
  const authorized_rider_id = $("ep-driver-user")?.value || null;
  const driver_name = ($("ep-driver-name")?.value || "").trim();
  const driver_mobile = ($("ep-driver-mobile")?.value || "").trim();
  const textVal = ($("ep-remarks")?.value || "").trim();
  const targetApprover = ($("ep-target-approver")?.value || "").trim();
  const isDirect = exitPassCanGrant && exitPassFormMode === "DIRECT";

  if (!vehicle_no) {
    showToast("Please select a vehicle.", "error");
    return;
  }
  const reqReason = !isDirect && targetApprover
    ? `${textVal ? textVal + " " : ""}(To: ${targetApprover})`.trim()
    : textVal;

  try {
    const res = await apiFetch("/api/gate/exit-passes", {
      method: "POST",
      body: JSON.stringify({
        vehicle_no,
        driver_mode,
        authorized_rider_id,
        driver_name,
        driver_mobile,
        reason: isDirect ? "" : reqReason,
        approver_remarks: isDirect ? textVal : "",
        direct: isDirect
      })
    });
    showToast(res.message || "Exit pass saved!", "success");
    if ($("ep-remarks")) $("ep-remarks").value = "";
    if ($("ep-driver-name")) $("ep-driver-name").value = "";
    if ($("ep-driver-mobile")) $("ep-driver-mobile").value = "";
    if ($("ep-driver-mode")) {
      $("ep-driver-mode").value = "SELF";
      syncCustomSelect($("ep-driver-mode"));
      onExitDriverModeChange();
    }
    if (exitPassCanGrant && exitPassFilter === "PENDING") setExitPassFilter("APPROVED");
    await loadExitPasses();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function reviewExitPass(passId, action) {
  let approver_remarks = "";
  const resDlg = await openInAppDialog({
    title: action === "APPROVE" ? "Approve Exit Pass" : "Reject Exit Pass",
    message: action === "APPROVE" ? "Optional remarks for Guard (e.g. Spare parts / Bank work):" : "Reason for rejection:",
    confirmLabel: action === "APPROVE" ? "Approve Exit Pass" : "Reject",
    danger: action === "REJECT",
    withInput: true,
    placeholder: "Enter remarks..."
  });
  if (resDlg === null) return;
  approver_remarks = resDlg;

  try {
    const res = await apiFetch(`/api/gate/exit-passes/${passId}/review`, {
      method: "POST",
      body: JSON.stringify({ action, approver_remarks })
    });
    showToast(res.message || "Updated!", "success");
    await loadExitPasses();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function cancelExitPass(passId, curStatus) {
  const isPending = curStatus === "PENDING";
  const reason = await openInAppDialog({
    title: isPending ? "Withdraw Exit Request" : "Cancel Approved Exit Pass",
    message: isPending
      ? "Withdraw this pending exit request? (Optional reason):"
      : "Cancel this active approved exit pass? Guard will no longer see it as valid.",
    confirmLabel: isPending ? "Withdraw Request" : "Cancel Exit Pass",
    danger: true,
    withInput: true,
    placeholder: "e.g. Plan cancelled / Duty changed"
  });
  if (reason === null) return;

  try {
    const res = await apiFetch(`/api/gate/exit-passes/${passId}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason })
    });
    showToast(res.message || "Cancelled!", "success");
    await loadExitPasses();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function renderExitPassesList() {
  const host = $("exit-passes-list");
  if (!host) return;
  const counts = {
    PENDING: exitPassesCache.filter((p) => p.status === "PENDING").length,
    APPROVED: exitPassesCache.filter((p) => p.status === "APPROVED").length,
    USED: exitPassesCache.filter((p) => p.status === "USED").length,
    REJECTED: exitPassesCache.filter((p) => p.status === "REJECTED").length,
    CANCELLED: exitPassesCache.filter((p) => p.status === "CANCELLED").length,
    ALL: exitPassesCache.length
  };
  document.querySelectorAll("#ep-filter-pills .role-pill").forEach((btn) => {
    const k = btn.dataset.ep;
    const labels = { PENDING: "Pending", APPROVED: "Approved (Active)", USED: "Used at Gate", REJECTED: "Rejected", CANCELLED: "Cancelled", ALL: "All" };
    if (k && labels[k]) btn.innerHTML = `<span>${labels[k]}</span><span class="pill-cnt">${counts[k] ?? 0}</span>`;
  });

  const filtered = exitPassesCache.filter((p) => exitPassFilter === "ALL" || p.status === exitPassFilter);
  if (!filtered.length) {
    host.className = "";
    host.innerHTML = `<div class="glass-panel muted-sm">No ${exitPassFilter === "ALL" ? "" : exitPassFilter.toLowerCase() + " "}gate exit passes found.</div>`;
    return;
  }

  host.className = "dir-cards-grid";
  const myId = Number(state.user?.id || 0);
  host.innerHTML = filtered.map((p) => {
    const st = (p.status || "PENDING").toUpperCase();
    const cls = st === "APPROVED" || st === "USED" ? "rider" : (st === "REJECTED" || st === "CANCELLED") ? "danger" : "admin";
    const isMyReq = [p.requested_by, p.owner_user_id, p.authorized_rider_id].some((x) => x && Number(x) === myId);
    const canCancelThis = (st === "PENDING" || st === "APPROVED") && (exitPassCanGrant || isMyReq);

    let footerHtml = "";
    if (st === "PENDING" && (exitPassCanGrant || canCancelThis)) {
      footerHtml = `<div class="u-card-footer">
        ${exitPassCanGrant ? `<button type="button" class="u-act-btn perms" onclick="reviewExitPass(${p.id}, 'APPROVE')"><span>Approve</span></button>
        <button type="button" class="u-act-btn danger" onclick="reviewExitPass(${p.id}, 'REJECT')"><span>Reject</span></button>` : ""}
        ${canCancelThis ? `<button type="button" class="u-act-btn danger" onclick="cancelExitPass(${p.id}, 'PENDING')"><span>Withdraw</span></button>` : ""}
      </div>`;
    } else if (st === "APPROVED" && canCancelThis) {
      footerHtml = `<div class="u-card-footer">
        <button type="button" class="u-act-btn danger" onclick="cancelExitPass(${p.id}, 'APPROVED')"><span>Cancel / Revoke Pass</span></button>
      </div>`;
    }

    return `<article class="u-card ${cls}">
      <div class="u-card-body">
        <div class="u-card-head">
          <div class="u-card-identity">
            <div class="u-card-avatar ${cls}">${esc((p.driver_name || p.owner_name || "V").charAt(0).toUpperCase())}</div>
            <div class="u-card-title">
              <h4>${esc(p.vehicle_no)}</h4>
              <div class="ap-sub-badges">
                <span class="ap-req-code mono">${esc(p.pass_code)}</span>
                ${p.is_proxy ? `<span class="gv-proxy-badge">PROXY DRIVER</span>` : ""}
              </div>
            </div>
          </div>
          <span class="ap-status-pill ${cls}"><span>${esc(st)}</span></span>
        </div>
        <div class="u-card-meta">
          <div class="u-meta-tile">
            <div class="u-meta-k">Vehicle Owner</div>
            <div class="u-meta-v"><span>${esc(p.owner_name || "—")}</span></div>
          </div>
          <div class="u-meta-tile">
            <div class="u-meta-k">Taken By (Driver)</div>
            <div class="u-meta-v"><span>${esc(p.driver_name || p.owner_name || "Self")}${p.driver_mobile ? ` (${esc(p.driver_mobile)})` : ""}</span></div>
          </div>
          <div class="u-meta-tile">
            <div class="u-meta-k">Approved By</div>
            <div class="u-meta-v"><span>${esc(p.approver_name || "Awaiting Approval")}</span></div>
          </div>
          <div class="u-meta-tile">
            <div class="u-meta-k">Created</div>
            <div class="u-meta-v"><span class="mono">${esc(formatIST(p.created_at))}</span></div>
          </div>
        </div>
        ${(p.reason || p.approver_remarks) ? `<div class="ap-remarks-box">
          ${p.reason ? `<div><strong>Reason:</strong> ${esc(p.reason)}</div>` : ""}
          ${p.approver_remarks ? `<div><strong>Approver Remark:</strong> ${esc(p.approver_remarks)}</div>` : ""}
        </div>` : ""}
      </div>
      ${footerHtml}
    </article>`;
  }).join("");
}
