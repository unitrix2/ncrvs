// ==================== CUSTOM ANIMATED DROPDOWNS ====================
function enhanceAllSelects(root = document) {
  const selects = root.querySelectorAll("select");
  selects.forEach((sel) => {
    if (sel.dataset.enhanced === "1") {
      syncCustomSelect(sel);
      return;
    }
    sel.dataset.enhanced = "1";
    const wrap = sel.parentElement;
    const hasIcon = wrap && wrap.querySelector(".input-icon") !== null;
    if (wrap && hasIcon) wrap.classList.add("has-icon");

    const box = document.createElement("div");
    box.className = "cselect";

    sel.classList.add("cselect-native");
    sel.parentNode.insertBefore(box, sel);
    box.appendChild(sel);

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "cselect-trigger";
    trigger.innerHTML = `<span class="cselect-val"></span>
      <svg class="cselect-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"/></svg>`;

    const menu = document.createElement("div");
    menu.className = "cselect-menu";

    box.appendChild(trigger);
    box.appendChild(menu);

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const wasOpen = box.classList.contains("open");
      closeAllCustomSelects();
      if (!wasOpen) openCustomSelect(box, trigger, menu);
    });

    if (sel.id) {
      const lbl = root.querySelector(`label[for="${sel.id}"]`) || document.querySelector(`label[for="${sel.id}"]`);
      if (lbl && lbl.dataset.cselectBound !== "1") {
        lbl.dataset.cselectBound = "1";
        lbl.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          trigger.click();
        });
      }
    }

    sel.addEventListener("change", () => syncCustomSelect(sel));
    syncCustomSelect(sel);
  });
}

function syncCustomSelect(sel) {
  const box = sel.closest(".cselect");
  if (!box) return;
  const valSpan = box.querySelector(".cselect-val");
  const menu = box.querySelector(".cselect-menu");
  const selectedOpt = sel.options[sel.selectedIndex];

  if (selectedOpt) {
    valSpan.textContent = selectedOpt.textContent;
    valSpan.classList.toggle("placeholder", selectedOpt.value === "");
  }

  menu.innerHTML = "";
  Array.from(sel.options).forEach((opt, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `cselect-opt${idx === sel.selectedIndex ? " selected" : ""}`;
    btn.innerHTML = `<span>${esc(opt.textContent)}</span>${
      idx === sel.selectedIndex
        ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polyline points="20 6 9 17 4 12"/></svg>`
        : ""
    }`;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      sel.selectedIndex = idx;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      closeAllCustomSelects();
    });
    menu.appendChild(btn);
  });

  // Auto "Other" custom text input box placed cleanly below .input-wrap inside .field
  const fieldContainer = box.closest(".field") || box.parentElement;
  if (fieldContainer) {
    let otherWrap = fieldContainer.querySelector(".cselect-other-wrap");
    const isOther = selectedOpt && /^(other|others)$/i.test(selectedOpt.value.trim() || selectedOpt.textContent.trim());
    if (isOther) {
      if (!otherWrap) {
        otherWrap = document.createElement("div");
        otherWrap.className = "cselect-other-wrap";
        otherWrap.innerHTML = `<input type="text" class="cselect-other-input" placeholder="Please specify other..." />`;
        fieldContainer.appendChild(otherWrap);
      }
      otherWrap.classList.remove("hidden");
    } else if (otherWrap) {
      otherWrap.classList.add("hidden");
    }
  }
}

function openCustomSelect(box, trigger, menu) {
  box._cselectMenu = menu;
  menu._cselectBox = box;
  box.classList.add("open");
  menu.classList.add("cselect-portal");
  menu.classList.toggle("cselect-emerald", !!box.closest(".form-signup"));
  if (menu.parentNode !== document.body) document.body.appendChild(menu);

  const rect = trigger.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom - 10;
  const spaceAbove = rect.top - 10;
  const openUp = spaceBelow < 170 && spaceAbove > spaceBelow;
  const maxH = Math.max(110, Math.min(240, openUp ? spaceAbove : spaceBelow));

  menu.style.minWidth = `${Math.max(rect.width, 170)}px`;
  menu.style.maxHeight = `${maxH}px`;
  if (openUp) {
    menu.style.top = "auto";
    menu.style.bottom = `${window.innerHeight - rect.top + 6}px`;
  } else {
    menu.style.bottom = "auto";
    menu.style.top = `${rect.bottom + 6}px`;
  }
  menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 200) - 10))}px`;
  requestAnimationFrame(() => menu.classList.add("open"));
}

function closeAllCustomSelects() {
  document.querySelectorAll(".cselect.open").forEach((el) => el.classList.remove("open"));
  document.querySelectorAll("body > .cselect-menu.cselect-portal").forEach((m) => {
    m.classList.remove("open", "cselect-portal", "cselect-emerald");
    m.style.cssText = "";
    if (m._cselectBox && m._cselectBox.isConnected) {
      m._cselectBox.appendChild(m);
    }
  });
}

document.addEventListener("click", closeAllCustomSelects);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeAllCustomSelects();
});
window.addEventListener("scroll", (e) => {
  if (e.target && e.target.classList && e.target.classList.contains("cselect-menu")) return;
  if (document.querySelector("body > .cselect-menu.cselect-portal.open")) closeAllCustomSelects();
}, true);
window.addEventListener("resize", closeAllCustomSelects);

// ==================== PHOTO CAPTURE (CAMERA + FLASH + BROWSE) ====================
const camState = {
  targetInputId: null,
  stream: null,
  facingMode: "environment",
  flashOn: false
};

function getPhotoPlaceholderSvg(fieldKey = "", label = "") {
  const hint = `${fieldKey} ${label}`;
  if (/rider|user|staff|person/i.test(hint)) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="12" cy="10" r="3.2"/><path d="M6.8 19a5.4 5.4 0 0 1 10.4 0"/></svg>`;
  }
  if (/vehicle|bike|car/i.test(hint)) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="16.5" r="2.8"/><circle cx="18" cy="16.5" r="2.8"/><path d="M8.8 16.5h4.7l2.5-6h2.2"/><path d="M13 7h3l2 3.5"/><path d="M5.5 11.5h5.5l1.5 5"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-4.5-4.5a2 2 0 0 0-2.8 0L5 19"/></svg>`;
}

function buildPhotoControlHtml(id, f, reqAttr = "") {
  const placeholderSvg = getPhotoPlaceholderSvg(f.field_key, f.label);
  const safeId = esc(id);
  const safeLabel = esc(f.label);
  const safeHint = esc(`${f.field_key || ""} ${f.label || ""}`);
  const isVeh = /vehicle|bike|car/i.test(safeHint);
  return `<div class="photo-field-card" id="${safeId}_card">
    <input id="${safeId}" data-field-key="${esc(f.field_key)}" type="hidden" ${reqAttr} />
    <input id="${safeId}_file" type="file" accept="image/*" class="hidden" onchange="handlePhotoFileSelect(this, '${safeId}')" />
    <div class="photo-thumb-wrap">
      <div class="photo-thumb ${isVeh ? "veh-thumb" : "rider-thumb"}" id="${safeId}_thumb" data-hint="${safeHint}" title="Click to preview">${placeholderSvg}</div>
      <button type="button" class="photo-thumb-clear hidden" id="${safeId}_clear" onclick="clearPhotoField('${safeId}')" title="Remove photo" aria-label="Remove photo">&times;</button>
    </div>
    <div class="photo-actions">
      <button type="button" class="btn-photo cam" onclick="openCameraModal('${safeId}', '${safeLabel}')" title="Take live photo">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3.5l1.8-2.5h7.4L17.5 6H21a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="3.8"/></svg>
        <span>Live</span>
      </button>
      <button type="button" class="btn-photo browse" onclick="document.getElementById('${safeId}_file').click()" title="Browse from device">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16v2a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-2"/><polyline points="8 10 12 6 16 10"/><line x1="12" y1="6" x2="12" y2="16"/></svg>
        <span>Browse</span>
      </button>
    </div>
  </div>`;
}

let photoLightboxZoom = 1;
let photoLightboxSrc = "";
let photoLightboxTitle = "Photo Preview";

const userPhotoCache = {};
async function openUserPhotoLightbox(userId, kind = "rider", title = "Photo Preview") {
  try {
    let cached = userPhotoCache[userId];
    if (!cached) {
      showToast("Loading photo...", "info");
      cached = await apiFetch(`/api/users/${userId}/photos`);
      userPhotoCache[userId] = cached;
    }
    const src = kind === "vehicle" ? cached.vehicle_photo : cached.rider_photo;
    if (!src) {
      showToast(`No ${kind} photo attached.`, "info");
      return;
    }
    openPhotoLightbox(src, title);
  } catch (err) {
    showToast(err.message || "Failed to load photo", "error");
  }
}

function openPhotoLightbox(src, title = "Photo Preview") {
  if (!src) return;
  photoLightboxSrc = src;
  photoLightboxTitle = title || "Photo Preview";
  photoLightboxZoom = 1;
  const img = $("photo-lightbox-img");
  const ttl = $("photo-lightbox-title");
  if (img) {
    img.src = src;
    img.style.transform = "scale(1)";
    img.style.cursor = "zoom-in";
  }
  if (ttl) ttl.textContent = photoLightboxTitle;
  if ($("photo-lightbox-zoom-lbl")) $("photo-lightbox-zoom-lbl").textContent = "100%";
  $("photo-lightbox-modal")?.classList.remove("hidden");
}

function zoomPhotoLightbox(delta) {
  photoLightboxZoom = Math.max(0.5, Math.min(3.5, Math.round((photoLightboxZoom + delta) * 100) / 100));
  const img = $("photo-lightbox-img");
  if (img) {
    img.style.transform = `scale(${photoLightboxZoom})`;
    img.style.cursor = photoLightboxZoom > 1 ? "zoom-out" : "zoom-in";
  }
  if ($("photo-lightbox-zoom-lbl")) $("photo-lightbox-zoom-lbl").textContent = `${Math.round(photoLightboxZoom * 100)}%`;
}

function resetPhotoLightboxZoom() {
  photoLightboxZoom = 1;
  zoomPhotoLightbox(0);
}

function togglePhotoLightboxZoom() {
  if (photoLightboxZoom > 1.1) resetPhotoLightboxZoom();
  else zoomPhotoLightbox(1.0);
}

function downloadLightboxPhoto() {
  if (!photoLightboxSrc) return;
  const extMatch = photoLightboxSrc.match(/^data:image\/([a-zA-Z0-9+]+);/);
  const ext = extMatch ? (extMatch[1] === "jpeg" ? "jpg" : extMatch[1]) : "jpg";
  const safeName = photoLightboxTitle.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "NCRVS_Photo";
  const a = document.createElement("a");
  a.href = photoLightboxSrc;
  a.download = `${safeName}.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function closePhotoLightbox() {
  $("photo-lightbox-modal")?.classList.add("hidden");
  if ($("photo-lightbox-img")) $("photo-lightbox-img").src = "";
  photoLightboxSrc = "";
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("photo-lightbox-modal")?.classList.contains("hidden")) {
    closePhotoLightbox();
  }
});

function setPhotoFieldValue(inputId, dataUrl) {
  const input = $(inputId);
  const thumb = $(`${inputId}_thumb`);
  const card = $(`${inputId}_card`);
  const clearBtn = $(`${inputId}_clear`);
  if (!input || !thumb || !card) return;

  input.value = dataUrl || "";
  if (dataUrl) {
    thumb.innerHTML = `<img src="${dataUrl}" alt="Photo preview" />`;
    thumb.onclick = () => openPhotoLightbox(dataUrl, thumb.dataset.hint || "Photo Preview");
    card.classList.add("has-photo");
    if (clearBtn) clearBtn.classList.remove("hidden");
  } else {
    thumb.innerHTML = getPhotoPlaceholderSvg(thumb.dataset.hint || "", "");
    thumb.onclick = null;
    card.classList.remove("has-photo");
    if (clearBtn) clearBtn.classList.add("hidden");
  }
}

function clearPhotoField(inputId) {
  setPhotoFieldValue(inputId, "");
  const fileEl = $(`${inputId}_file`);
  if (fileEl) fileEl.value = "";
}

function compressImageSource(imgEl, maxDim = 520, quality = 0.76) {
  const canvas = document.createElement("canvas");
  let w = imgEl.videoWidth || imgEl.naturalWidth || imgEl.width;
  let h = imgEl.videoHeight || imgEl.naturalHeight || imgEl.height;
  if (w > maxDim || h > maxDim) {
    if (w > h) {
      h = Math.round((h * maxDim) / w);
      w = maxDim;
    } else {
      w = Math.round((w * maxDim) / h);
      h = maxDim;
    }
  }
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(imgEl, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", quality);
}

function handlePhotoFileSelect(fileInput, targetInputId) {
  const file = fileInput.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const compressed = compressImageSource(img);
      setPhotoFieldValue(targetInputId, compressed);
      showToast("Photo attached.", "success");
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

async function openCameraModal(targetInputId, label = "Capture Photo") {
  camState.targetInputId = targetInputId;
  camState.flashOn = false;
  camState.torchSupported = false;
  camState.facingMode = /rider|user|staff|person/i.test(`${targetInputId} ${label}`) ? "user" : "environment";
  $("cam-modal-title").textContent = label;
  updateFlashUI(false);
  $("camera-modal").classList.remove("hidden");
  await startCameraStream();
}

async function startCameraStream() {
  stopCameraStream();
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast("Camera API is not available in this browser.", "error");
    return;
  }
  try {
    camState.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: camState.facingMode }, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false
    });
    const video = $("cam-video");
    video.srcObject = camState.stream;
    await video.play();
    const track = camState.stream.getVideoTracks()?.[0];
    const caps = track?.getCapabilities ? track.getCapabilities() : {};
    camState.torchSupported = !!caps.torch;
  } catch (err) {
    showToast("Could not access camera: " + err.message, "error");
  }
}

function stopCameraStream() {
  if (camState.stream) {
    camState.stream.getTracks().forEach((t) => t.stop());
    camState.stream = null;
  }
  camState.torchSupported = false;
  $("cam-screen-light")?.classList.add("hidden");
}

function closeCameraModal() {
  stopCameraStream();
  updateFlashUI(false);
  $("camera-modal").classList.add("hidden");
}

function updateFlashUI(on, pillText = "FLASH ON") {
  camState.flashOn = on;
  const btn = $("cam-flash-btn");
  const lbl = $("cam-flash-lbl");
  const pill = $("cam-flash-pill");
  const screenLight = $("cam-screen-light");
  if (btn) btn.classList.toggle("flash-on", on);
  if (lbl) lbl.textContent = on ? (pillText === "SCREEN LIGHT" ? "Light On" : "Flash On") : "Flash Off";
  if (pill) {
    pill.textContent = pillText;
    pill.classList.toggle("hidden", !on);
  }
  if (screenLight && !on) screenLight.classList.add("hidden");
}

async function toggleCameraFlash() {
  const track = camState.stream?.getVideoTracks()?.[0];
  if (!track) return;
  const next = !camState.flashOn;
  if (camState.torchSupported) {
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] });
      updateFlashUI(next, "FLASH ON");
      return;
    } catch {
      // Fall through to screen fill-light fallback if device rejects torch constraint
    }
  }
  const screenLight = $("cam-screen-light");
  if (screenLight) screenLight.classList.toggle("hidden", !next);
  updateFlashUI(next, "SCREEN LIGHT");
  if (next) showToast("Device LED flash unavailable — Screen Fill-Light ON", "success");
}

async function switchCameraFacing() {
  camState.facingMode = camState.facingMode === "environment" ? "user" : "environment";
  updateFlashUI(false);
  await startCameraStream();
}

function captureCameraPhoto() {
  const video = $("cam-video");
  if (!video || !video.videoWidth) {
    showToast("Camera feed not ready yet.", "error");
    return;
  }
  const dataUrl = compressImageSource(video);
  setPhotoFieldValue(camState.targetInputId, dataUrl);
  closeCameraModal();
  showToast("Photo captured!", "success");
}

async function loadPublicDigitalPass(vehNo) {
  $("auth-view")?.classList.add("hidden");
  $("app-view")?.classList.add("hidden");
  $("public-pass-view")?.classList.remove("hidden");
  const host = $("public-pass-card-host");
  if (!host) return;
  host.innerHTML = `<div class="glass-panel" style="padding:2rem;text-align:center;">Loading Digital Pass...</div>`;

  try {
    const res = await apiFetch(`/api/public/pass?v=${encodeURIComponent(vehNo)}`);
    const p = res.pass || {};
    const statusCls = p.pass_status === "ACTIVE" ? "rider" : "admin";
    const insideCls = p.inside_status === "INSIDE DEPOT" ? "rider" : "";

    const iconMap = {
      "Type / Model": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5.5" cy="17.5" r="2.5"/><circle cx="18.5" cy="17.5" r="2.5"/><path d="M15 6h-4l-2 5H4.5"/><path d="M8 17.5h7l2.5-6.5H13l-1.5-5"/></svg>`,
      "Category": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`,
      "Dept / Firm": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/></svg>`,
      "Designation": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>`,
      "Mobile": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`,
      "DL No": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="7" y1="9" x2="17" y2="9"/><line x1="7" y1="13" x2="13" y2="13"/></svg>`,
      "Aadhaar": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
      "Last Entry (IST)": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`
    };
    const defaultRowIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`;

    const rows = [];
    if (p.vehicle_type) rows.push(["Type / Model", `${p.vehicle_type}${p.vehicle_model ? ` • ${p.vehicle_model}` : ""}`]);
    if (p.category) rows.push(["Category", p.category]);
    if (p.dept) rows.push(["Dept / Firm", p.dept]);
    if (p.designation) rows.push(["Designation", p.designation]);
    if (p.mobile) rows.push(["Mobile", p.mobile]);
    if (p.dl_no) rows.push(["DL No", p.dl_no]);
    if (p.aadhaar_no) rows.push(["Aadhaar", p.aadhaar_no]);
    if (Array.isArray(p.extra_fields)) {
      for (const ef of p.extra_fields) {
        if (ef?.label && ef?.value) rows.push([ef.label, ef.value]);
      }
    }
    if (p.entry_time) rows.push(["Last Entry (IST)", formatIST(p.entry_time)]);

    const extraPhotosHtml = Array.isArray(p.extra_photos)
      ? p.extra_photos.map((ep) => `<div class="pub-photo-box" onclick="openPhotoLightbox('${esc(ep.value)}', '${esc(ep.label)}')">
            <img src="${esc(ep.value)}" alt="${esc(ep.label)}" /><span>${esc(ep.label)}</span>
          </div>`).join("")
      : "";

    const isPassActive = (p.pass_status || "ACTIVE") === "ACTIVE";
    host.innerHTML = `
      <div class="glass-panel pub-pass-card pub-pass-reveal ${isPassActive ? "is-verified" : "is-revoked"}">
        <div class="pub-pass-accent"></div>
        <div class="pub-pass-head">
          <div class="pub-pass-brand">
            <span class="pub-shield-ico ${isPassActive ? "ok" : "warn"}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
            </span>
            <div>
              <div class="pub-pass-org">NCRVS &bull; KANPUR DEPOT</div>
              <div class="muted-sm">VERIFIED DIGITAL VEHICLE GATE PASS</div>
            </div>
          </div>
          ${p.pass_status ? `<span class="u-role-tag ${statusCls}">${esc(p.pass_status)}</span>` : ""}
        </div>

        <div class="pub-pass-media">
          ${p.rider_photo ? `<div class="pub-photo-box" onclick="openPhotoLightbox('${esc(p.rider_photo)}', '${esc(p.full_name || "Rider")} - Rider Photo')">
            <img src="${esc(p.rider_photo)}" alt="Rider" /><span>Rider Photo</span>
          </div>` : ""}
          ${p.vehicle_photo ? `<div class="pub-photo-box" onclick="openPhotoLightbox('${esc(p.vehicle_photo)}', '${esc(p.vehicle_no)} - Vehicle Photo')">
            <img src="${esc(p.vehicle_photo)}" alt="Vehicle" /><span>Vehicle Photo</span>
          </div>` : ""}
          ${extraPhotosHtml}
        </div>

        <div class="pub-pass-hero">
          ${p.vehicle_no ? `<div class="pub-veh-pill mono">${esc(p.vehicle_no)}</div>` : ""}
          ${p.full_name ? `<h3>${esc(p.full_name)}</h3>` : ""}
          ${p.inside_status ? `<span class="u-role-tag ${insideCls}">${esc(p.inside_status)}</span>` : ""}
        </div>

        ${rows.length ? `<div class="pub-pass-grid">${rows.map(([k, v], idx) => `
          <div class="pub-pass-row" style="animation-delay:${Math.min(idx * 35, 280)}ms">
            <span class="pub-row-lbl">${iconMap[k] || defaultRowIcon}<span>${esc(k)}</span></span>
            <strong>${esc(v)}</strong>
          </div>
        `).join("")}</div>` : ""}

        <div style="margin-top:1.15rem;text-align:center;">
          <button type="button" class="btn-ghost-sm" onclick="closePublicPassView()">Open NCRVS Portal</button>
        </div>
      </div>
    `;
  } catch (err) {
    host.innerHTML = `<div class="glass-panel pub-pass-card" style="text-align:center;">
      <div class="alert-error" style="margin-bottom:1rem;">${esc(err.message)}</div>
      <button type="button" class="btn-ghost-sm" onclick="closePublicPassView()">Open NCRVS Portal</button>
    </div>`;
  }
}

function closePublicPassView() {
  $("public-pass-view")?.classList.add("hidden");
  const u = new URL(window.location.href);
  u.searchParams.delete("pass");
  window.history.replaceState({}, "", u.toString());
  init();
}
