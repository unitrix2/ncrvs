// ==================== QR STICKER CUSTOMIZER, TVS LP 46 TRIO, BIG SHEET & GATE POSTERS ====================
let stickerVehiclesCache = [];
let selectedStickerVehNos = new Set();
let activeStickerPane = "thermal";
let activeStyleTarget = "header";
let stickerCatColors = {
  "Railway Staff": { bg: "#eff6ff", ink: "#0369a1" },
  "Contractual Staff": { bg: "#ecfdf5", ink: "#047857" },
  "Visitor": { bg: "#fffbeb", ink: "#b45309" },
  "Default": { bg: "#ffffff", ink: "#0f172a" }
};

function getMasterStickerCategories() {
  const cats = new Set();
  const nodes = state.masterTaxonomy?.nodes;
  if (Array.isArray(nodes) && nodes.length) {
    nodes.forEach((n) => { if (n.label && !/^other$/i.test(n.label)) cats.add(n.label); });
  } else {
    (state.masterLists?.categories || ["Railway Staff", "Contractual Staff", "Visitor"]).forEach((c) => {
      if (c && !/^other$/i.test(c)) cats.add(c);
    });
  }
  return [...cats];
}

const DEFAULT_ELEMENT_STYLES = {
  header: { font: "Arial, Helvetica, sans-serif", size_pt: 7.5, bold: true, italic: false, uppercase: true, border: true, color: "#000000", gap_top_mm: 0.8 },
  bike_id: { font: "'Courier New', Courier, monospace", size_pt: 7, bold: true, italic: false, uppercase: true, border: false, color: "#000000", gap_top_mm: 1.0 },
  vehicle_no: { font: "Arial, Helvetica, sans-serif", size_pt: 11, bold: true, italic: false, uppercase: true, border: true, color: "#000000", gap_top_mm: 1.0, box_w_pct: 100, box_pad_mm: 0.7, border_w: 2.6, border_rx: 7, border_color: "" },
  rider_name: { font: "Arial, Helvetica, sans-serif", size_pt: 8.5, bold: true, italic: false, uppercase: false, border: false, color: "#000000", gap_top_mm: 1.0 },
  details: { font: "Arial, Helvetica, sans-serif", size_pt: 7, bold: false, italic: false, uppercase: false, border: false, color: "#000000", gap_top_mm: 1.2 },
  qr: { size_mm: 26, ec: "L", color: "#000000", gap_top_mm: 1.2 }
};
let stickerElementStyles = JSON.parse(JSON.stringify(DEFAULT_ELEMENT_STYLES));
let stickerPolicyLoaded = false;

function switchStickerStudioMode(pane) {
  activeStickerPane = pane;
  localStorage.setItem("ncrvs_active_stk_tab", pane);
  document.querySelectorAll('.cp-tab[data-stk-pane]').forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.stkPane === pane);
  });
  $("stk-layout-card")?.classList.toggle("hidden", pane === "posters");
  ["thermal", "sheet", "posters"].forEach((p) => {
    $(`stk-pane-${p}`)?.classList.toggle("hidden", p !== pane);
  });
  if (pane === "sheet") {
    populateSheetInkCategories();
    renderBigSheetPreview();
  } else if (pane === "posters") {
    renderGatePosterPreview();
  } else {
    updateStickerPreview();
  }
}

function selectStickerLayoutCard(mode) {
  if ($("stk-cols")) {
    $("stk-cols").value = mode;
    syncCustomSelect($("stk-cols"));
  }
  onSlipModeChange();
}

function updateStickerLayoutSummary() {
  const mode = $("stk-cols")?.value || "PAIR_SIDE";
  document.querySelectorAll(".stk-lcard").forEach((btn) => {
    const m = btn.dataset.layoutMode;
    btn.classList.toggle("active", m === mode || (mode === "PAIR_STACK" && m === "PAIR_SIDE"));
  });
  const w = Math.max(15, Number($("stk-width")?.value || 100));
  const h = Math.max(15, Number($("stk-height")?.value || 75));
  const sumEl = $("stk-layout-summary");
  if (sumEl) {
    if (mode === "SINGLE") sumEl.textContent = `${w} × ${h} mm • Full sticker`;
    else if (mode === "PAIR_STACK") sumEl.textContent = `${w} × ${h} mm • 2 × (${w} × ${(h / 2).toFixed(0)} mm)`;
    else sumEl.textContent = `${w} × ${h} mm • 2 × (${(w / 2).toFixed(0)} × ${h} mm)`;
  }
  const subEl = $("stk-studio-subtitle");
  if (subEl) subEl.textContent = `TVS LP46 Trio • ${w} mm across the roll • ${h} mm per feed`;
  const qrBadge = $("stk-qr-mode-badge");
  if (qrBadge) {
    const qm = $("stk-qr-mode")?.value || "COMPACT_ID";
    qrBadge.textContent = qm === "DIGITAL_URL" ? "Digital Live URL" : qm === "RICH_TEXT" ? "Rich Offline Text" : "Compact ID";
  }
}

function setStickerColorMode(mode) {
  if ($("stk-color-mode")) $("stk-color-mode").value = mode;
  $("btn-stk-mode-color")?.classList.toggle("active", mode === "COLOR");
  $("btn-stk-mode-bw")?.classList.toggle("active", mode === "BW");
  renderCategorySwatches();
  if (activeStickerPane === "sheet") renderBigSheetPreview();
  else updateStickerPreview();
}

function normalizeCatTheme(val) {
  if (!val) return { bg: "#ffffff", ink: "#0f172a" };
  if (typeof val === "string") return { bg: "#ffffff", ink: val };
  return { bg: val.bg || "#ffffff", ink: val.ink || "#0f172a" };
}

function getCategoryTheme(cat, forceColor = false) {
  if (!forceColor && ($("stk-color-mode")?.value || "COLOR") === "BW") {
    return { bg: "#ffffff", ink: "#0f172a" };
  }
  const norm = String(cat || "").trim().toLowerCase();
  const keys = Object.keys(stickerCatColors);
  const exact = keys.find((k) => k.toLowerCase() === norm);
  if (exact) return normalizeCatTheme(stickerCatColors[exact]);
  const partial = keys.find((k) => k !== "Default" && (norm.includes(k.toLowerCase()) || k.toLowerCase().includes(norm)));
  return normalizeCatTheme(partial ? stickerCatColors[partial] : stickerCatColors.Default);
}

function getCategoryColor(cat) {
  return getCategoryTheme(cat).ink;
}

function parseAnyColorInput(raw) {
  const s = String(raw || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  const rgbM = s.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgbM) {
    const hex = [rgbM[1], rgbM[2], rgbM[3]].map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0")).join("");
    return `#${hex}`;
  }
  const cmykM = s.match(/^(?:cmyk\s*\(?\s*)?(\d{1,3}(?:\.\d+)?)\s*%?\s*,\s*(\d{1,3}(?:\.\d+)?)\s*%?\s*,\s*(\d{1,3}(?:\.\d+)?)\s*%?\s*,\s*(\d{1,3}(?:\.\d+)?)\s*%?\s*\)?$/i);
  if (cmykM) {
    const c = Math.max(0, Math.min(100, Number(cmykM[1]))) / 100;
    const m = Math.max(0, Math.min(100, Number(cmykM[2]))) / 100;
    const y = Math.max(0, Math.min(100, Number(cmykM[3]))) / 100;
    const k = Math.max(0, Math.min(100, Number(cmykM[4]))) / 100;
    const r = Math.round(255 * (1 - c) * (1 - k));
    const g = Math.round(255 * (1 - m) * (1 - k));
    const b = Math.round(255 * (1 - y) * (1 - k));
    return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  }
  return null;
}

function hexToCmykString(hex) {
  const m = String(hex || "#000000").match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return "0,0,0,100";
  const r = parseInt(m[1], 16) / 255;
  const g = parseInt(m[2], 16) / 255;
  const b = parseInt(m[3], 16) / 255;
  const k = 1 - Math.max(r, g, b);
  if (k >= 0.999) return "0,0,0,100";
  const c = Math.round(((1 - r - k) / (1 - k)) * 100);
  const mg = Math.round(((1 - g - k) / (1 - k)) * 100);
  const y = Math.round(((1 - b - k) / (1 - k)) * 100);
  return `${c},${mg},${y},${Math.round(k * 100)}`;
}

function getColorLuminance(hex) {
  const m = String(hex || "#ffffff").match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return 1;
  const [r, g, b] = [1, 2, 3].map((i) => {
    const v = parseInt(m[i], 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getContrastRatio(hex1, hex2) {
  const l1 = getColorLuminance(hex1);
  const l2 = getColorLuminance(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function renderCategorySwatches() {
  const host = $("stk-cat-swatches");
  const editor = $("stk-cat-editor");
  const list = getMasterStickerCategories();
  const isBW = ($("stk-color-mode")?.value || "COLOR") === "BW";

  if (host) {
    host.innerHTML = list.map((c) => {
      const th = isBW ? { bg: "#ffffff", ink: "#0f172a" } : normalizeCatTheme(stickerCatColors[c] || stickerCatColors.Default);
      return `<span class="stk-cat-pill" style="border-color:${esc(th.ink)};"><i style="background:${esc(th.ink)};box-shadow:inset 0 0 0 2px ${esc(th.bg)};"></i>${esc(c)}</span>`;
    }).join("");
  }
  if (editor) {
    editor.innerHTML = `<div class="stk-cat-editor-grid">${list.map((c) => {
      const th = normalizeCatTheme(stickerCatColors[c] || stickerCatColors.Default);
      return `<div class="stk-cat-edit-row">
        <strong style="font-size:0.78rem;">${esc(c)}</strong>
        <div class="stk-cat-edit-cols">
          <label class="stk-col-inp">
            <span>BG</span>
            <input type="color" value="${esc(th.bg)}" onchange="updateCatColor('${esc(c)}', 'bg', this.value)" />
            <input type="text" value="${esc(th.bg)}" placeholder="#HEX / CMYK" title="Enter #HEX, rgb(r,g,b) or cmyk(c,m,y,k)" onchange="updateCatColorText('${esc(c)}', 'bg', this)" />
          </label>
          <label class="stk-col-inp">
            <span>Text/QR</span>
            <input type="color" value="${esc(th.ink)}" onchange="updateCatColor('${esc(c)}', 'ink', this.value)" />
            <input type="text" value="${esc(th.ink)}" placeholder="#HEX / CMYK" title="Enter #HEX, rgb(r,g,b) or cmyk(c,m,y,k)" onchange="updateCatColorText('${esc(c)}', 'ink', this)" />
          </label>
          <span class="muted-sm mono" style="font-size:0.65rem;">CMYK: ${esc(hexToCmykString(th.ink))}</span>
        </div>
      </div>`;
    }).join("")}</div>
    <div style="margin-top:0.65rem;display:flex;justify-content:flex-end;">
      <button type="button" class="btn-secondary emerald" onclick="saveStickerPolicy()">Save Colors &amp; Settings</button>
    </div>`;
  }
}

function toggleCatColorEditor() {
  $("stk-cat-editor")?.classList.toggle("hidden");
}

function populateSheetInkCategories() {
  const sel = $("sh-ink-cat");
  if (!sel) return;
  const prev = sel.value;
  const list = getMasterStickerCategories();
  sel.innerHTML = list.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  if (prev && list.includes(prev)) sel.value = prev;
  syncCustomSelect(sel);
  syncSheetInkEditor();
}

function syncSheetInkEditor() {
  const cat = $("sh-ink-cat")?.value || "Railway Staff";
  const th = normalizeCatTheme(stickerCatColors[cat] || stickerCatColors.Default);
  if ($("sh-ink-bg-pick")) $("sh-ink-bg-pick").value = th.bg;
  if ($("sh-ink-bg-text")) $("sh-ink-bg-text").value = th.bg;
  if ($("sh-ink-fg-pick")) $("sh-ink-fg-pick").value = th.ink;
  if ($("sh-ink-fg-text")) $("sh-ink-fg-text").value = th.ink;
  if ($("sh-ink-cmyk")) $("sh-ink-cmyk").textContent = `CMYK: ${hexToCmykString(th.ink)}`;
}

function applySheetInkChange(part, hex) {
  const cat = $("sh-ink-cat")?.value || "Railway Staff";
  updateCatColor(cat, part, hex);
  syncSheetInkEditor();
}

function applySheetInkText(part, inputEl) {
  const parsed = parseAnyColorInput(inputEl.value);
  if (!parsed) {
    showToast("Invalid color! Use #HEX, rgb(r,g,b), or cmyk(c,m,y,k).", "error");
    return;
  }
  applySheetInkChange(part, parsed);
}

function updateCatColor(cat, part, hex) {
  const cur = normalizeCatTheme(stickerCatColors[cat] || stickerCatColors.Default);
  stickerCatColors[cat] = { ...cur, [part]: hex };
  renderCategorySwatches();
  if (activeStickerPane === "sheet") renderBigSheetPreview();
  else updateStickerPreview();
}

function updateCatColorText(cat, part, inputEl) {
  const parsed = parseAnyColorInput(inputEl.value);
  if (!parsed) {
    showToast("Invalid color! Use #HEX, rgb(r,g,b), or cmyk(c,m,y,k).", "error");
    return;
  }
  updateCatColor(cat, part, parsed);
}

const DIGITAL_PASS_BASE_CATALOG = [
  { key: "rider_photo", label: "Rider Photo" },
  { key: "vehicle_photo", label: "Vehicle Photo" },
  { key: "full_name", label: "Rider Name" },
  { key: "vehicle_no", label: "Vehicle No" },
  { key: "vehicle_type", label: "Type & Model" },
  { key: "category", label: "Category" },
  { key: "dept", label: "Dept / Firm" },
  { key: "designation", label: "Designation" },
  { key: "mobile", label: "Mobile No" },
  { key: "dl_no", label: "DL No" },
  { key: "pass_status", label: "Pass Status" },
  { key: "inside_status", label: "Inside / Outside" },
  { key: "username", label: "Login Username" }
];
const DIGITAL_PASS_DEFAULT_SET = new Set([
  "rider_photo", "vehicle_photo", "full_name", "vehicle_no", "vehicle_type",
  "category", "dept", "pass_status", "inside_status"
]);
let savedDigitalPassFields = null;
let savedPrintedExtraFields = [];
let savedQrExtraFields = [];

function getDigitalPassFieldChoices() {
  const seen = new Set(DIGITAL_PASS_BASE_CATALOG.map((f) => f.key));
  const list = [...DIGITAL_PASS_BASE_CATALOG];
  const skipKeys = new Set(["department", "firm_id", "password", "approver_id", "aadhaar_no"]);
  const labelMap = getDynamicFieldLabelMap();
  for (const [k, lbl] of Object.entries(labelMap)) {
    if (!seen.has(k) && !skipKeys.has(k)) {
      seen.add(k);
      list.push({ key: k, label: lbl });
    }
  }
  return list;
}

function renderDigitalPassFieldsSelector(selectedArr = savedDigitalPassFields) {
  const grid = $("dp-fields-grid");
  if (!grid) return;
  const choices = getDigitalPassFieldChoices();
  const selectedSet = Array.isArray(selectedArr) ? new Set(selectedArr) : DIGITAL_PASS_DEFAULT_SET;
  grid.innerHTML = choices.map((c) => `
    <label class="exp-field-chk">
      <input type="checkbox" class="dp-field-cb" value="${esc(c.key)}" ${selectedSet.has(c.key) ? "checked" : ""} onchange="updateDigitalPassCountBadge()" />
      <span>${esc(c.label)}</span>
    </label>
  `).join("");
  updateDigitalPassCountBadge();
}

function toggleAllDigitalPassFields(checked) {
  document.querySelectorAll(".dp-field-cb").forEach((cb) => { cb.checked = checked; });
  updateDigitalPassCountBadge();
}

function getStickerExtraFieldChoices() {
  const covered = new Set([
    "full_name", "vehicle_no", "vehicle_type", "category", "dept", "department",
    "firm_id", "mobile", "aadhaar_no", "rider_photo", "vehicle_photo", "password", "approver_id"
  ]);
  const photoKeys = new Set();
  for (const list of Object.values(state.fieldsByRole || {})) {
    for (const f of list || []) {
      if (f.field_type === "photo" && f.field_key) photoKeys.add(f.field_key);
    }
  }
  const list = [];
  const labelMap = getDynamicFieldLabelMap();
  for (const [k, lbl] of Object.entries(labelMap)) {
    if (!covered.has(k) && !photoKeys.has(k)) {
      list.push({ key: k, label: lbl });
    }
  }
  return list;
}

function renderStickerExtraFieldSelectors(pfSelected = savedPrintedExtraFields, qfSelected = savedQrExtraFields) {
  const choices = getStickerExtraFieldChoices();
  const pfSet = new Set(Array.isArray(pfSelected) ? pfSelected : []);
  const qfSet = new Set(Array.isArray(qfSelected) ? qfSelected : []);
  const pfGrid = $("pf-dyn-fields-grid");
  if (pfGrid) {
    if (choices.length) {
      pfGrid.classList.remove("hidden");
      pfGrid.innerHTML = choices.map((c) => `
        <label class="exp-field-chk">
          <input type="checkbox" class="pf-extra-cb" value="${esc(c.key)}" data-label="${esc(c.label)}" ${pfSet.has(c.key) ? "checked" : ""} onchange="updateStickerPreview()" />
          <span>${esc(c.label)}</span>
        </label>
      `).join("");
    } else {
      pfGrid.classList.add("hidden");
      pfGrid.innerHTML = "";
    }
  }
  const qfGrid = $("qf-dyn-fields-grid");
  if (qfGrid) {
    if (choices.length) {
      qfGrid.classList.remove("hidden");
      qfGrid.innerHTML = choices.map((c) => `
        <label class="exp-field-chk">
          <input type="checkbox" class="qf-extra-cb" value="${esc(c.key)}" data-label="${esc(c.label)}" ${qfSet.has(c.key) ? "checked" : ""} onchange="updateStickerPreview()" />
          <span>${esc(c.label)}</span>
        </label>
      `).join("");
    } else {
      qfGrid.classList.add("hidden");
      qfGrid.innerHTML = "";
    }
  }
  updateStickerFieldCountBadges();
}

function updateDigitalPassCountBadge() {
  const cnt = document.querySelectorAll(".dp-field-cb:checked").length + (($("dp-aadhaar")?.value || "HIDDEN") !== "HIDDEN" ? 1 : 0);
  if ($("dp-count-badge")) $("dp-count-badge").textContent = `${cnt} active`;
}

async function loadStickerPolicyOnce() {
  if (stickerPolicyLoaded) return;
  stickerPolicyLoaded = true;
  renderDigitalPassFieldsSelector(savedDigitalPassFields);
  renderStickerExtraFieldSelectors(savedPrintedExtraFields, savedQrExtraFields);
  try {
    const res = await apiFetch("/api/stickers/policy");
    if (res.category_colors && typeof res.category_colors === "object") {
      stickerCatColors = { ...stickerCatColors, ...res.category_colors };
      renderCategorySwatches();
      populateSheetInkCategories();
    }
    if (Array.isArray(res.digital_pass_fields)) {
      savedDigitalPassFields = res.digital_pass_fields;
      renderDigitalPassFieldsSelector(savedDigitalPassFields);
    }
    if (res.digital_pass_aadhaar && $("dp-aadhaar")) {
      $("dp-aadhaar").value = res.digital_pass_aadhaar;
    }
    if (res.digital_pass_url_mode && $("dp-url-mode")) {
      $("dp-url-mode").value = res.digital_pass_url_mode;
    }
    updateDigitalPassCountBadge();
    const p = res.policy;
    if (p && typeof p === "object") {
      if (p.colorMode) setStickerColorMode(p.colorMode);
      if (p.preset && $("stk-size-preset")) $("stk-size-preset").value = p.preset;
      if (p.width && $("stk-width")) $("stk-width").value = p.width;
      if (p.height && $("stk-height")) $("stk-height").value = p.height;
      if (p.marginUniform != null && $("stk-margin-uniform")) {
        $("stk-margin-uniform").checked = !!p.marginUniform;
        toggleMarginMode();
      }
      if (p.margin != null && $("stk-margin")) $("stk-margin").value = p.margin;
      if (p.mt != null && $("stk-mt")) $("stk-mt").value = p.mt;
      if (p.mr != null && $("stk-mr")) $("stk-mr").value = p.mr;
      if (p.mb != null && $("stk-mb")) $("stk-mb").value = p.mb;
      if (p.ml != null && $("stk-ml")) $("stk-ml").value = p.ml;
      if (p.cols && $("stk-cols")) $("stk-cols").value = p.cols;
      if (p.riderCopyMode && $("stk-rider-copy-mode")) $("stk-rider-copy-mode").value = p.riderCopyMode;
      if (p.tearLine != null && $("stk-tear-line")) $("stk-tear-line").checked = !!p.tearLine;
      if (p.qrMode && $("stk-qr-mode")) $("stk-qr-mode").value = p.qrMode;
      if (p.vehFmt && $("stk-veh-fmt")) $("stk-veh-fmt").value = p.vehFmt;
      if (p.headerText && $("stk-header-text")) $("stk-header-text").value = p.headerText;
      if (p.printedFields && typeof p.printedFields === "object") {
        Object.entries(p.printedFields).forEach(([k, v]) => { if ($(k)) $(k).checked = !!v; });
      }
      if (p.pfAadhaar && $("pf-aadhaar")) $("pf-aadhaar").value = p.pfAadhaar;
      if (p.qrFields && typeof p.qrFields === "object") {
        Object.entries(p.qrFields).forEach(([k, v]) => { if ($(k)) $(k).checked = !!v; });
      }
      if (Array.isArray(p.printedExtraFields)) savedPrintedExtraFields = p.printedExtraFields;
      if (Array.isArray(p.qrExtraFields)) savedQrExtraFields = p.qrExtraFields;
      renderStickerExtraFieldSelectors(savedPrintedExtraFields, savedQrExtraFields);
      if (p.qfAadhaar && $("qf-aadhaar")) $("qf-aadhaar").value = p.qfAadhaar;
      if (p.shPageSize && $("sh-page-size")) $("sh-page-size").value = p.shPageSize;
      if (p.shOrient && $("sh-orient")) $("sh-orient").value = p.shOrient;
      if (p.shMargin != null && $("sh-margin")) $("sh-margin").value = p.shMargin;
      if (p.shGap != null && $("sh-gap")) $("sh-gap").value = p.shGap;
      if (p.shDpi && $("sh-dpi")) $("sh-dpi").value = p.shDpi;
      if (p.shCustomW && $("sh-custom-w")) $("sh-custom-w").value = p.shCustomW;
      if (p.shCustomH && $("sh-custom-h")) $("sh-custom-h").value = p.shCustomH;
      if (p.shCutBorder != null && $("sh-cut-border")) $("sh-cut-border").checked = !!p.shCutBorder;
      if (p.shRepeatOne != null && $("sh-repeat-one")) $("sh-repeat-one").checked = !!p.shRepeatOne;
      if (p.shGroupCat != null && $("sh-group-cat")) $("sh-group-cat").checked = !!p.shGroupCat;
      if (p.shCatRowBreak != null && $("sh-cat-row-break")) $("sh-cat-row-break").checked = !!p.shCatRowBreak;
      if (p.posTitle && $("pos-title")) $("pos-title").value = p.posTitle;
      if (p.posSub && $("pos-sub")) $("pos-sub").value = p.posSub;
      if (p.posGate && $("pos-gate")) $("pos-gate").value = p.posGate;
      if (p.posRules && $("pos-rules")) $("pos-rules").value = p.posRules;
      if (p.elementStyles) stickerElementStyles = { ...stickerElementStyles, ...p.elementStyles };
      onSlipModeChange(true);
      onSheetSizeChange();
      populateSheetInkCategories();
      enhanceAllSelects($("tab-stickers") || document);
    }
  } catch {}
}

async function saveStickerPolicy() {
  const pfIds = ["pf-header", "pf-bike-id", "pf-veh", "pf-rider", "pf-dept", "pf-cat", "pf-mobile", "pf-photo"];
  const qfIds = ["qf-veh", "qf-rider", "qf-cat", "qf-dept", "qf-mobile"];
  const printedFields = {};
  pfIds.forEach((id) => { if ($(id)) printedFields[id] = !!$(id).checked; });
  const qrFields = {};
  qfIds.forEach((id) => { if ($(id)) qrFields[id] = !!$(id).checked; });
  const printedExtraFields = Array.from(document.querySelectorAll(".pf-extra-cb:checked")).map((cb) => cb.value);
  const qrExtraFields = Array.from(document.querySelectorAll(".qf-extra-cb:checked")).map((cb) => cb.value);
  savedPrintedExtraFields = printedExtraFields;
  savedQrExtraFields = qrExtraFields;

  const payloadPolicy = {
    colorMode: $("stk-color-mode")?.value || "COLOR",
    preset: $("stk-size-preset")?.value || "100x75",
    width: Number($("stk-width")?.value || 100),
    height: Number($("stk-height")?.value || 75),
    marginUniform: !!$("stk-margin-uniform")?.checked,
    margin: Number($("stk-margin")?.value ?? 3),
    mt: Number($("stk-mt")?.value ?? 3),
    mr: Number($("stk-mr")?.value ?? 3),
    mb: Number($("stk-mb")?.value ?? 3),
    ml: Number($("stk-ml")?.value ?? 3),
    cols: $("stk-cols")?.value || "PAIR_SIDE",
    riderCopyMode: $("stk-rider-copy-mode")?.value || "SAME",
    tearLine: !!$("stk-tear-line")?.checked,
    qrMode: $("stk-qr-mode")?.value || "COMPACT_ID",
    vehFmt: $("stk-veh-fmt")?.value || "COMPACT",
    headerText: $("stk-header-text")?.value || "NCRVS • KANPUR DEPOT",
    printedFields,
    printedExtraFields,
    pfAadhaar: $("pf-aadhaar")?.value || "MASKED",
    qrFields,
    qrExtraFields,
    qfAadhaar: $("qf-aadhaar")?.value || "HIDDEN",
    shPageSize: $("sh-page-size")?.value || "A4",
    shOrient: $("sh-orient")?.value || "P",
    shMargin: Number($("sh-margin")?.value ?? 6),
    shGap: Number($("sh-gap")?.value ?? 3),
    shDpi: $("sh-dpi")?.value || "300",
    shCustomW: Number($("sh-custom-w")?.value || 305),
    shCustomH: Number($("sh-custom-h")?.value || 457),
    shCutBorder: !!$("sh-cut-border")?.checked,
    shRepeatOne: !!$("sh-repeat-one")?.checked,
    shGroupCat: !!$("sh-group-cat")?.checked,
    shCatRowBreak: !!$("sh-cat-row-break")?.checked,
    posTitle: $("pos-title")?.value || "",
    posSub: $("pos-sub")?.value || "",
    posGate: $("pos-gate")?.value || "",
    posRules: $("pos-rules")?.value || "",
    elementStyles: stickerElementStyles
  };
  const dpFields = Array.from(document.querySelectorAll(".dp-field-cb:checked")).map((cb) => cb.value);
  savedDigitalPassFields = dpFields;
  const dpAadhaar = $("dp-aadhaar")?.value || "HIDDEN";
  const dpUrlMode = $("dp-url-mode")?.value || "encrypted";
  try {
    await apiFetch("/api/admin/settings", {
      method: "PUT",
      body: JSON.stringify({
        sticker_policy_json: JSON.stringify(payloadPolicy),
        sticker_category_colors_json: JSON.stringify(stickerCatColors),
        digital_pass_fields_json: JSON.stringify(dpFields),
        digital_pass_aadhaar: dpAadhaar,
        digital_pass_url_mode: dpUrlMode
      })
    });
    showToast("Sticker & Digital Pass settings saved!", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function loadStickersStudio() {
  try {
    await loadStickerPolicyOnce();
    renderDigitalPassFieldsSelector(savedDigitalPassFields);
    renderStickerExtraFieldSelectors(savedPrintedExtraFields, savedQrExtraFields);
    const res = await apiFetch("/api/reports/directory");
    const users = res.users || [];
    const list = [];
    for (const u of users) {
      let extra = {};
      try { extra = JSON.parse(u.extra_data_json || "{}"); } catch { extra = {}; }
      for (const v of u.vehicles || []) {
        let rawCat = v.category || extra.category || (u.firm_id || u.firm_name ? "Contractual Staff" : "Railway Staff");
        if (/^contractor$/i.test(rawCat)) rawCat = "Contractual Staff";
        else if (/^staff$/i.test(rawCat)) rawCat = "Railway Staff";
        const resolvedCat = rawCat;
        list.push({
          vehicle_id: v.id,
          vehicle_no: v.vehicle_no,
          vehicle_type: v.vehicle_type || "2W",
          vehicle_model: v.vehicle_model || "",
          category: resolvedCat,
          pass_status: v.pass_status || "ACTIVE",
          user_id: u.id,
          username: u.username || "",
          full_name: u.full_name || "Rider",
          role: u.role || "RIDER",
          role_name: getFriendlyRoleName(u.role),
          designation: u.designation || "",
          department: u.department || "",
          firm_name: u.firm_name || "",
          dl_no: v.dl_no || extra.dl_no || "",
          mobile: u.mobile || "",
          aadhaar_no: extra.aadhaar_no || "",
          dept: u.firm_name || u.department || u.designation || "Kanpur Depot",
          rider_photo: extra.rider_photo || "",
          extra,
          digital_token: v.digital_token || "",
          qr_payload: `NCRVS:VEH:${v.vehicle_no}:U${u.id}`
        });
      }
    }
    stickerVehiclesCache = list;
    if (!selectedStickerVehNos.size && list.length) {
      list.slice(0, 4).forEach((item) => selectedStickerVehNos.add(item.vehicle_no));
    }
    if ($("sb-stickers-pill")) $("sb-stickers-pill").textContent = list.length;

    const catSel = $("stk-cat-filter");
    if (catSel) {
      const cats = getMasterStickerCategories();
      catSel.innerHTML = `<option value="">All Categories</option>` + cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
      syncCustomSelect(catSel);
    }
    const deptSel = $("stk-dept-filter");
    if (deptSel) {
      const depts = Array.from(new Set(list.map((i) => i.firm_name || i.department).filter(Boolean))).sort();
      deptSel.innerHTML = `<option value="">All Firms / Depts</option>` + depts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join("");
      syncCustomSelect(deptSel);
    }
    const desigSel = $("stk-desig-filter");
    if (desigSel) {
      const desigs = Array.from(new Set(list.map((i) => i.designation).filter(Boolean))).sort();
      desigSel.innerHTML = `<option value="">All Designations</option>` + desigs.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join("");
      syncCustomSelect(desigSel);
    }
    const roleSel = $("stk-role-filter");
    if (roleSel) {
      const roles = Array.from(new Set(list.map((i) => i.role_name).filter(Boolean))).sort();
      roleSel.innerHTML = `<option value="">All Roles</option>` + roles.map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join("");
      syncCustomSelect(roleSel);
    }
    renderCategorySwatches();
    renderStickerVehiclePicker();
    updateStickerPreview();
    if (activeStickerPane === "posters") renderGatePosterPreview();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function applyStickerSizePreset(val) {
  const map = {
    "100x75": [100, 75],
    "50x75": [50, 75],
    "50x50": [50, 50],
    "50x25": [50, 25],
    "100x50": [100, 50],
    "86x54": [86, 54],
    "75x100": [75, 100]
  };
  if (map[val]) {
    if ($("stk-width")) $("stk-width").value = map[val][0];
    if ($("stk-height")) $("stk-height").value = map[val][1];
    onSlipModeChange();
  }
}

function toggleMarginMode() {
  const uniform = !!$("stk-margin-uniform")?.checked;
  $("stk-margin-uni-wrap")?.classList.toggle("hidden", !uniform);
  $("stk-margin-4-wrap")?.classList.toggle("hidden", uniform);
  updateStickerPreview();
}

function getSafeMarginsVb(W, H) {
  const uniform = $("stk-margin-uniform") ? !!$("stk-margin-uniform").checked : true;
  const maxX = W * 0.35;
  const maxY = H * 0.35;
  if (uniform) {
    const m = Math.max(0, Math.min(25, Number($("stk-margin")?.value ?? 3))) * 10;
    return { t: Math.min(m, maxY), r: Math.min(m, maxX), b: Math.min(m, maxY), l: Math.min(m, maxX) };
  }
  return {
    t: Math.min(Math.max(0, Number($("stk-mt")?.value ?? 3)) * 10, maxY),
    r: Math.min(Math.max(0, Number($("stk-mr")?.value ?? 3)) * 10, maxX),
    b: Math.min(Math.max(0, Number($("stk-mb")?.value ?? 3)) * 10, maxY),
    l: Math.min(Math.max(0, Number($("stk-ml")?.value ?? 3)) * 10, maxX)
  };
}

function onStickerDimInput() {
  if ($("stk-size-preset")) {
    $("stk-size-preset").value = "CUSTOM";
    syncCustomSelect($("stk-size-preset"));
  }
  updateStickerLayoutSummary();
  updateStickerPreview();
}

function onSlipModeChange(skipPreview = false) {
  const mode = $("stk-cols")?.value || "PAIR_SIDE";
  $("stk-pair-opts")?.classList.toggle("hidden", mode === "SINGLE");
  $("stk-rider-copy-wrap")?.classList.toggle("hidden", mode === "CLUB_2UP");
  updateStickerLayoutSummary();
  if (!skipPreview) updateStickerPreview();
}

function toggleStyleCustomizer() {
  const body = $("style-customizer-body");
  const arrow = $("style-cust-arrow");
  if (!body) return;
  const hidden = body.classList.toggle("hidden");
  if (arrow) arrow.innerHTML = hidden ? "&#9654;" : "&#9660;";
}

function applyStickerStylePreset(preset) {
  if (preset === "sharp") {
    stickerElementStyles = JSON.parse(JSON.stringify(DEFAULT_ELEMENT_STYLES));
  } else if (preset === "bold") {
    stickerElementStyles.header = { ...stickerElementStyles.header, size_pt: 8.5, bold: true };
    stickerElementStyles.vehicle_no = { ...stickerElementStyles.vehicle_no, font: "Impact, 'Arial Black', sans-serif", size_pt: 13, bold: true };
    stickerElementStyles.rider_name = { ...stickerElementStyles.rider_name, size_pt: 9.5, bold: true };
  } else if (preset === "serif") {
    ["header", "vehicle_no", "rider_name", "details"].forEach((k) => {
      stickerElementStyles[k] = { ...stickerElementStyles[k], font: "Georgia, serif" };
    });
  } else if (preset === "mono") {
    ["header", "bike_id", "vehicle_no", "rider_name", "details"].forEach((k) => {
      stickerElementStyles[k] = { ...stickerElementStyles[k], font: "'Courier New', Courier, monospace" };
    });
  }
  selectStyleTarget(activeStyleTarget);
  updateStickerPreview();
}

function selectStyleTarget(target) {
  activeStyleTarget = target;
  document.querySelectorAll("#style-target-pills .role-pill").forEach((b) => {
    b.classList.toggle("active", b.dataset.stTarget === target);
  });
  const isQr = target === "qr";
  $("st-text-controls")?.classList.toggle("hidden", isQr);
  $("st-qr-controls")?.classList.toggle("hidden", !isQr);
  if (isQr) {
    const q = stickerElementStyles.qr;
    if ($("st-qr-size")) $("st-qr-size").value = q.size_mm;
    if ($("st-qr-gap")) $("st-qr-gap").value = q.gap_top_mm ?? 1.2;
    if ($("st-qr-ec")) $("st-qr-ec").value = q.ec;
    if ($("st-qr-color")) $("st-qr-color").value = q.color;
    const bgMode = q.bg_mode || "MATCH";
    if ($("st-qr-bg-mode")) $("st-qr-bg-mode").value = bgMode;
    if ($("st-qr-bg-color")) {
      $("st-qr-bg-color").value = q.bg_color || "#ffffff";
      $("st-qr-bg-color").classList.toggle("hidden", bgMode !== "CUSTOM");
    }
  } else {
    const s = stickerElementStyles[target] || DEFAULT_ELEMENT_STYLES.header;
    if ($("st-el-font")) $("st-el-font").value = s.font;
    if ($("st-el-size")) $("st-el-size").value = s.size_pt;
    if ($("st-el-gap")) $("st-el-gap").value = s.gap_top_mm ?? 1.0;
    if ($("st-el-wpct")) $("st-el-wpct").value = s.box_w_pct ?? 100;
    if ($("st-el-color")) $("st-el-color").value = s.color;
    $("st-btn-bold")?.classList.toggle("active-fx", !!s.bold);
    $("st-btn-italic")?.classList.toggle("active-fx", !!s.italic);
    $("st-btn-upper")?.classList.toggle("active-fx", !!s.uppercase);
    $("st-btn-border")?.classList.toggle("active-fx", !!s.border);
    const showBorderCtrl = (target === "vehicle_no" || target === "bike_id" || target === "rider_name") && !!s.border;
    const bcEl = $("st-border-controls");
    if (bcEl) {
      bcEl.classList.toggle("hidden", !showBorderCtrl);
      bcEl.style.display = showBorderCtrl ? "flex" : "none";
    }
    if (showBorderCtrl) {
      if ($("st-border-wpct")) $("st-border-wpct").value = s.box_w_pct ?? 100;
      if ($("st-border-pad")) $("st-border-pad").value = s.box_pad_mm ?? 0.7;
      if ($("st-border-thick")) $("st-border-thick").value = s.border_w ?? 2.6;
      if ($("st-border-rx")) $("st-border-rx").value = s.border_rx ?? 7;
      if ($("st-border-color")) $("st-border-color").value = s.border_color || "#000000";
    }
  }
}

function patchActiveStyle(patch) {
  if (activeStyleTarget === "qr") return;
  stickerElementStyles[activeStyleTarget] = { ...stickerElementStyles[activeStyleTarget], ...patch };
  updateStickerPreview();
}

function stepActiveFontSize(delta) {
  const cur = Number(stickerElementStyles[activeStyleTarget]?.size_pt || 8);
  const next = Math.round(Math.max(1, cur + delta) * 10) / 10;
  if ($("st-el-size")) $("st-el-size").value = next;
  patchActiveStyle({ size_pt: next });
}

function stepActiveGap(delta) {
  const cur = Number(stickerElementStyles[activeStyleTarget]?.gap_top_mm ?? 1.0);
  const next = Math.round((cur + delta) * 10) / 10;
  if ($("st-el-gap")) $("st-el-gap").value = next;
  patchActiveStyle({ gap_top_mm: next });
}

function stepQrGap(delta) {
  const cur = Number(stickerElementStyles.qr?.gap_top_mm ?? 1.2);
  const next = Math.round((cur + delta) * 10) / 10;
  if ($("st-qr-gap")) $("st-qr-gap").value = next;
  patchQrStyle({ gap_top_mm: next });
}

function stepBorderProp(prop, delta, minV = 0, maxV = Infinity) {
  const defaults = { box_w_pct: 100, box_pad_mm: 0.7, border_w: 2.6, border_rx: 7 };
  const cur = Number(stickerElementStyles[activeStyleTarget]?.[prop] ?? defaults[prop] ?? 1);
  const next = Math.round(Math.max(minV, Math.min(maxV, cur + delta)) * 10) / 10;
  const inputMap = {
    box_w_pct: "st-border-wpct",
    box_pad_mm: "st-border-pad",
    border_w: "st-border-thick",
    border_rx: "st-border-rx"
  };
  if ($(inputMap[prop])) $(inputMap[prop]).value = next;
  if (prop === "box_w_pct" && $("st-el-wpct")) $("st-el-wpct").value = next;
  patchActiveStyle({ [prop]: next });
}

function toggleActiveStyleBool(prop) {
  const cur = !!stickerElementStyles[activeStyleTarget]?.[prop];
  patchActiveStyle({ [prop]: !cur });
  selectStyleTarget(activeStyleTarget);
}

function resetActiveStyleElement() {
  stickerElementStyles[activeStyleTarget] = { ...DEFAULT_ELEMENT_STYLES[activeStyleTarget] };
  selectStyleTarget(activeStyleTarget);
  updateStickerPreview();
}

function patchQrStyle(patch) {
  stickerElementStyles.qr = { ...stickerElementStyles.qr, ...patch };
  if ($("st-qr-bg-color")) {
    const m = stickerElementStyles.qr.bg_mode || "MATCH";
    $("st-qr-bg-color").classList.toggle("hidden", m !== "CUSTOM");
  }
  updateStickerPreview();
}

function stepQrSize(delta) {
  const cur = Number(stickerElementStyles.qr?.size_mm || 26);
  const next = Math.round(Math.max(2, cur + delta) * 10) / 10;
  if ($("st-qr-size")) $("st-qr-size").value = next;
  patchQrStyle({ size_mm: next });
}

function formatStickerVehNo(vehNo, fmt) {
  const clean = String(vehNo || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
  if (fmt === "COMPACT") return clean;
  const m = clean.match(/^([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{1,4})$/);
  if (!m) return clean;
  if (fmt === "RTO_3") return `${m[1]}${m[2]} ${m[3]} ${m[4]}`;
  if (fmt === "RTO_4") return `${m[1]} ${m[2]} ${m[3]} ${m[4]}`;
  if (fmt === "DASH") return `${m[1]}${m[2]}-${m[3]}-${m[4]}`;
  return clean;
}

function formatStickerAadhaar(raw, mode) {
  const d = String(raw || "").replace(/\D/g, "");
  if (!d || mode === "HIDDEN") return "";
  if (mode === "FULL") return d;
  return d.length >= 4 ? `XXXX-XXXX-${d.slice(-4)}` : "XXXX-XXXX";
}

function buildStickerQrPayload(item) {
  const qrMode = $("stk-qr-mode")?.value || "RICH_TEXT";
  if (qrMode === "COMPACT_ID") return item.qr_payload;
  if (qrMode === "DIGITAL_URL") {
    const urlMode = $("dp-url-mode")?.value || "encrypted";
    const passVal = (urlMode === "encrypted" && item.digital_token) ? item.digital_token : item.vehicle_no;
    return `${window.location.origin}/?pass=${encodeURIComponent(passVal)}`;
  }
  const lines = [`NCRVS:${item.vehicle_no}`];
  if ($("qf-veh")?.checked) lines.push(`VEH: ${item.vehicle_no} (${item.vehicle_type})`);
  if ($("qf-rider")?.checked) lines.push(`NAME: ${item.full_name}`);
  if ($("qf-cat")?.checked) lines.push(`CAT: ${item.category}`);
  if ($("qf-dept")?.checked) lines.push(`DEPT: ${item.dept}`);
  if ($("qf-mobile")?.checked && item.mobile) lines.push(`MOB: ${item.mobile}`);
  const aad = formatStickerAadhaar(item.aadhaar_no, $("qf-aadhaar")?.value || "HIDDEN");
  if (aad) lines.push(`AADHAAR: ${aad}`);
  document.querySelectorAll(".qf-extra-cb:checked").forEach((cb) => {
    const k = cb.value;
    const lbl = (cb.dataset.label || k).toUpperCase();
    const val = item.extra?.[k] ?? item[k];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      lines.push(`${lbl}: ${String(val).trim()}`);
    }
  });
  return lines.join("\n");
}

function buildQrSvgPath(text, ecLevel, x, y, size, color = "#000000", bgColor = "") {
  if (!window.qrcode) {
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" fill="none" stroke="${esc(color)}" stroke-width="2"/>`;
  }
  const tryOrder = [ecLevel || "M", "M", "L"];
  let qr = null;
  for (const lv of tryOrder) {
    try {
      const q = window.qrcode(0, lv);
      q.addData(String(text || "NCRVS"));
      q.make();
      qr = q;
      break;
    } catch {}
  }
  if (!qr) return "";
  const count = qr.getModuleCount();
  const pad = bgColor ? size * 0.045 : 0;
  const innerSize = size - pad * 2;
  const cell = innerSize / count;
  const parts = [];
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        const px = (x + pad + c * cell).toFixed(2);
        const py = (y + pad + r * cell).toFixed(2);
        const cw = (cell + 0.06).toFixed(2);
        parts.push(`M${px},${py}h${cw}v${cw}h-${cw}z`);
      }
    }
  }
  const qBg = bgColor
    ? `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" rx="6" fill="${esc(bgColor)}"/>`
    : "";
  return `${qBg}<path d="${parts.join("")}" fill="${esc(color)}"/>`;
}

function getSelectedStickerItems() {
  return stickerVehiclesCache.filter((i) => selectedStickerVehNos.has(i.vehicle_no));
}

function getFilteredStickerItems() {
  const cat = ($("stk-cat-filter")?.value || "").trim().toLowerCase();
  const dept = ($("stk-dept-filter")?.value || "").trim().toLowerCase();
  const desig = ($("stk-desig-filter")?.value || "").trim().toLowerCase();
  const role = ($("stk-role-filter")?.value || "").trim().toLowerCase();
  const q = ($("stk-search")?.value || "").trim().toLowerCase();

  return stickerVehiclesCache.filter((item) => {
    if (cat && (item.category || "").toLowerCase() !== cat) return false;
    if (dept && ((item.firm_name || item.department || "").toLowerCase() !== dept)) return false;
    if (desig && (item.designation || "").toLowerCase() !== desig) return false;
    if (role && (item.role_name || "").toLowerCase() !== role) return false;
    if (q) {
      const hit = item.vehicle_no.toLowerCase().includes(q) ||
        item.full_name.toLowerCase().includes(q) ||
        item.dept.toLowerCase().includes(q) ||
        item.designation.toLowerCase().includes(q) ||
        (item.mobile || "").includes(q) ||
        item.category.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });
}

function renderStickerVehiclePicker() {
  const host = $("stk-vehicle-list");
  if (!host) return;
  const filtered = getFilteredStickerItems();
  if ($("stk-filtered-count")) $("stk-filtered-count").textContent = filtered.length;
  if ($("stk-sel-count")) $("stk-sel-count").textContent = selectedStickerVehNos.size;
  if ($("dl-zip-count")) $("dl-zip-count").textContent = selectedStickerVehNos.size;
  if (!filtered.length) {
    host.innerHTML = `<div class="muted-sm">No vehicles match current filters.</div>`;
    return;
  }
  host.innerHTML = filtered.map((item) => {
    const chk = selectedStickerVehNos.has(item.vehicle_no) ? "checked" : "";
    const col = getCategoryColor(item.category);
    return `<label class="stk-veh-item">
      <input type="checkbox" ${chk} onchange="toggleStickerVehicle('${esc(item.vehicle_no)}', this.checked)" />
      <span class="stk-cat-dot" style="background:${esc(col)};"></span>
      <div class="stk-veh-meta">
        <strong class="mono">${esc(item.vehicle_no)}</strong> <span>(${esc(item.vehicle_type)} &bull; ${esc(item.category)})</span>
        <div class="muted-sm">${esc(item.full_name)}${item.designation ? ` (${esc(item.designation)})` : ""} &bull; ${esc(item.dept)}</div>
      </div>
    </label>`;
  }).join("");
}

function selectFilteredStickers(select = true) {
  const filtered = getFilteredStickerItems();
  if (select) {
    selectedStickerVehNos.clear();
    filtered.forEach((i) => selectedStickerVehNos.add(i.vehicle_no));
  } else {
    filtered.forEach((i) => selectedStickerVehNos.delete(i.vehicle_no));
  }
  renderStickerVehiclePicker();
  if (activeStickerPane === "sheet") renderBigSheetPreview();
  else updateStickerPreview();
}

function resetStickerFilters() {
  ["stk-cat-filter", "stk-dept-filter", "stk-desig-filter", "stk-role-filter"].forEach((id) => {
    const el = $(id);
    if (el) { el.value = ""; syncCustomSelect(el); }
  });
  if ($("stk-search")) $("stk-search").value = "";
  renderStickerVehiclePicker();
}

function toggleStickerVehicle(vehNo, checked) {
  if (checked) selectedStickerVehNos.add(vehNo);
  else selectedStickerVehNos.delete(vehNo);
  if ($("stk-sel-count")) $("stk-sel-count").textContent = selectedStickerVehNos.size;
  if ($("dl-zip-count")) $("dl-zip-count").textContent = selectedStickerVehNos.size;
  if (activeStickerPane === "sheet") renderBigSheetPreview();
  else updateStickerPreview();
}

function selectAllStickers(selectAll) {
  selectedStickerVehNos.clear();
  if (selectAll) stickerVehiclesCache.forEach((i) => selectedStickerVehNos.add(i.vehicle_no));
  renderStickerVehiclePicker();
  if (activeStickerPane === "sheet") renderBigSheetPreview();
  else updateStickerPreview();
}

function selectStickersByCategory(cat) {
  if (!cat) return;
  selectedStickerVehNos.clear();
  stickerVehiclesCache.filter((i) => i.category === cat).forEach((i) => selectedStickerVehNos.add(i.vehicle_no));
  renderStickerVehiclePicker();
  if (activeStickerPane === "sheet") renderBigSheetPreview();
  else updateStickerPreview();
}

function getStickerUnitDimsMm() {
  const rawW = Math.max(5, Number($("stk-width")?.value || 100));
  const rawH = Math.max(5, Number($("stk-height")?.value || 75));
  const mode = $("stk-cols")?.value || "PAIR_SIDE";
  if (mode === "PAIR_SIDE" || mode === "CLUB_2UP") {
    return { w: rawW, h: rawH, halfW: rawW / 2, halfH: rawH, isSplit: true, splitDir: "SIDE", mode };
  }
  if (mode === "PAIR_STACK") {
    return { w: rawW, h: rawH, halfW: rawW, halfH: rawH / 2, isSplit: true, splitDir: "STACK", mode };
  }
  return { w: rawW, h: rawH, halfW: rawW, halfH: rawH, isSplit: false, splitDir: "NONE", mode };
}

function toggleStkAccordion(bodyId, triggerBtn) {
  const body = $(bodyId);
  if (!body) return;
  const isHidden = body.classList.toggle("hidden");
  triggerBtn?.classList.toggle("open", !isHidden);
}

function updateStickerFieldCountBadges() {
  const pfIds = ["pf-header", "pf-bike-id", "pf-veh", "pf-rider", "pf-dept", "pf-cat", "pf-mobile", "pf-photo"];
  const qfIds = ["qf-veh", "qf-rider", "qf-cat", "qf-dept", "qf-mobile"];
  const pfCnt = pfIds.filter((id) => $(id)?.checked).length
    + document.querySelectorAll(".pf-extra-cb:checked").length
    + (($("pf-aadhaar")?.value || "HIDDEN") !== "HIDDEN" ? 1 : 0);
  const qfCnt = qfIds.filter((id) => $(id)?.checked).length
    + document.querySelectorAll(".qf-extra-cb:checked").length
    + (($("qf-aadhaar")?.value || "HIDDEN") !== "HIDDEN" ? 1 : 0);
  if ($("pf-count-badge")) $("pf-count-badge").textContent = `${pfCnt} active`;
  if ($("qf-count-badge")) $("qf-count-badge").textContent = `${qfCnt} active`;
}

function renderStickerHalfSvg(item, W, H, halfRole = "", forceColor = false) {
  const m = getSafeMarginsVb(W, H);
  const innerW = Math.max(60, W - m.l - m.r);
  const cx = m.l + innerW / 2;
  const st = stickerElementStyles;
  const isColor = forceColor || (($("stk-color-mode")?.value || "COLOR") !== "BW");
  const catTheme = getCategoryTheme(item.category, forceColor);
  const catColor = catTheme.ink;
  const slipBg = isColor ? catTheme.bg : "#ffffff";
  const headerText = $("stk-header-text")?.value.trim() || "NCRVS • KANPUR DEPOT";
  const riderCopyMode = $("stk-rider-copy-mode")?.value || "SAME";
  const isRiderHalf = halfRole === "RIDER";
  const compactRider = isRiderHalf && riderCopyMode === "COMPACT_ICARD";
  const fmtVeh = formatStickerVehNo(item.vehicle_no, $("stk-veh-fmt")?.value || "COMPACT");
  const aadPrint = formatStickerAadhaar(item.aadhaar_no, $("pf-aadhaar")?.value || "HIDDEN");

  const copyLabel = halfRole === "VEHICLE" ? "VEHICLE STICKER" : (halfRole === "RIDER" ? "RIDER / I-CARD COPY" : "");
  const tagSpace = copyLabel ? 26 : 0;

  const fitTextSize = (lines, desiredPt, isBold, isUpper, padPx = 14, areaW = innerW) => {
    let f = Math.max(4, desiredPt * 3.4);
    const maxChars = Math.max(...lines.map((l) => String(l || "").length), 1);
    const factor = (isBold ? 0.58 : 0.49) * (isUpper ? 1.04 : 1.0);
    const maxByWidth = Math.max(4, (areaW - padPx) / (maxChars * factor));
    return Math.min(f, maxByWidth);
  };

  const wrapLinesToFit = (rawLines, desiredPt, isBold, isUpper, padPx = 10, areaW = innerW) => {
    const factor = (isBold ? 0.56 : 0.47) * (isUpper ? 1.04 : 1.0);
    const targetF = Math.max(4, desiredPt * 3.4);
    const maxCharsPerLine = Math.max(8, Math.floor((areaW - padPx) / (targetF * factor)));
    const outLines = [];
    for (const ln of rawLines) {
      const str = String(ln || "").trim();
      if (!str) continue;
      if (str.length <= maxCharsPerLine) {
        outLines.push(str);
      } else {
        const words = str.split(/\s+/);
        let cur = "";
        for (const w of words) {
          if ((cur + " " + w).trim().length <= maxCharsPerLine) {
            cur = (cur + " " + w).trim();
          } else {
            if (cur) outLines.push(cur);
            cur = w;
          }
        }
        if (cur) outLines.push(cur);
      }
    }
    return outLines.length ? outLines : rawLines;
  };

  const getAreaW = (s) => innerW * (Math.max(10, Number(s?.box_w_pct ?? 100)) / 100);
  const blocks = [];

  if ($("pf-header")?.checked) {
    const s = st.header;
    const hW = getAreaW(s);
    const hLines = headerText.includes("•") && W <= 550 ? headerText.split("•").map((x) => x.trim()).filter(Boolean) : [headerText];
    const finalHLines = hLines.map((l) => (s.uppercase ? l.toUpperCase() : l));
    const fSize = fitTextSize(finalHLines, s.size_pt || 7.5, s.bold, s.uppercase, 10, hW);
    blocks.push({ id: "header", cfg: s, fSize, lineH: fSize * 1.24, lines: finalHLines, gapTop: Number(s.gap_top_mm ?? 0.8) * 10 });
  }

  const qrPrefVb = Math.max(20, Number(st.qr?.size_mm || 26) * 10);
  blocks.push({ id: "qr", qrSize: qrPrefVb, gapTop: Number(st.qr?.gap_top_mm ?? 1.2) * 10 });

  if ($("pf-bike-id")?.checked) {
    const s = st.bike_id;
    const idLines = [`NCR-${item.vehicle_type}-${String(item.vehicle_id || item.user_id).padStart(3, "0")}`];
    const fSize = fitTextSize(idLines, s.size_pt || 7, s.bold, s.uppercase, 12, getAreaW(s));
    blocks.push({ id: "bike_id", cfg: s, fSize, lineH: fSize * 1.2, lines: idLines, gapTop: Number(s.gap_top_mm ?? 1.0) * 10 });
  }

  if ($("pf-veh")?.checked) {
    const s = st.vehicle_no;
    const vLines = [s.uppercase ? fmtVeh.toUpperCase() : fmtVeh];
    const fSize = fitTextSize(vLines, s.size_pt || 11, s.bold, s.uppercase, 22, getAreaW(s));
    blocks.push({ id: "vehicle_no", cfg: s, fSize, lineH: fSize * 1.25, lines: vLines, gapTop: Number(s.gap_top_mm ?? 1.0) * 10 });
  }

  if ($("pf-rider")?.checked) {
    const s = st.rider_name;
    const rW = getAreaW(s);
    const nm = s.uppercase ? (item.full_name || "").toUpperCase() : (item.full_name || "");
    const rLines = wrapLinesToFit([nm], s.size_pt || 8.5, s.bold, s.uppercase, 12, rW);
    const fSize = fitTextSize(rLines, s.size_pt || 8.5, s.bold, s.uppercase, 12, rW);
    blocks.push({ id: "rider_name", cfg: s, fSize, lineH: fSize * 1.22, lines: rLines, gapTop: Number(s.gap_top_mm ?? 1.0) * 10 });
  }

  const rawDetLines = [];
  if ($("pf-dept")?.checked && !compactRider && item.dept) rawDetLines.push(`Dept: ${item.dept}`);
  if ($("pf-cat")?.checked && item.category) rawDetLines.push(item.category);
  if ($("pf-mobile")?.checked && !compactRider && item.mobile) rawDetLines.push(`Mob: ${item.mobile}`);
  if (aadPrint && !compactRider) rawDetLines.push(`UID: ${aadPrint}`);
  if (!compactRider) {
    document.querySelectorAll(".pf-extra-cb:checked").forEach((cb) => {
      const k = cb.value;
      const lbl = cb.dataset.label || k;
      const val = item.extra?.[k] ?? item[k];
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        rawDetLines.push(`${lbl}: ${String(val).trim()}`);
      }
    });
  }
  if (rawDetLines.length) {
    const s = { ...st.details, border: true };
    const dW = getAreaW(s);
    const detLines = wrapLinesToFit(rawDetLines, s.size_pt || 7, s.bold, s.uppercase, 8, dW);
    const fSize = fitTextSize(detLines, s.size_pt || 7, s.bold, s.uppercase, 8, dW);
    blocks.push({ id: "details", cfg: s, fSize, lineH: fSize * 1.25, lines: detLines, gapTop: Number(s.gap_top_mm ?? 1.2) * 10 });
  }

  const calcBlockH = (b, sc) => {
    if (b.id === "qr") return b.qrSize * sc;
    let h = b.lines.length * b.lineH * sc;
    if (b.cfg?.border) {
      if (b.id === "header") h += 8 * sc;
      else if (b.id === "details") h += 10 * sc;
      else h += (Number(b.cfg.box_pad_mm ?? 0.7) * 10 * 2) * sc;
    }
    return h;
  };

  const availH = Math.max(80, H - m.t - m.b - tagSpace);
  const totalGapsRaw = blocks.reduce((acc, b) => acc + (b.gapTop ?? 10), 0);
  const qrBlockH = blocks.filter((b) => b.id === "qr").reduce((acc, b) => acc + calcBlockH(b, 1), 0);
  const textContentH = blocks.filter((b) => b.id !== "qr").reduce((acc, b) => acc + calcBlockH(b, 1), 0);
  const availTextH = Math.max(40, availH - qrBlockH - totalGapsRaw);
  const textScale = textContentH > availTextH ? Math.max(0.55, availTextH / Math.max(textContentH, 1)) : 1.0;

  let y = m.t + tagSpace;
  const out = [`<rect x="0" y="0" width="${W}" height="${H}" fill="${esc(slipBg)}"/>`];
  const frameStroke = isColor ? catColor : "#0f172a";
  out.push(`<rect x="2.5" y="2.5" width="${W - 5}" height="${H - 5}" rx="8" fill="none" stroke="${esc(frameStroke)}" stroke-width="${isColor ? "3.5" : "2.5"}"/>`);

  if (copyLabel) {
    const tagY = Math.max(8, m.t * 0.45);
    const lblSize = Math.min(11, (innerW - 14) / (copyLabel.length * 0.62));
    out.push(`<rect x="${m.l}" y="${tagY.toFixed(1)}" width="${innerW.toFixed(1)}" height="18" rx="4" fill="${esc(frameStroke)}"/>`);
    out.push(`<text x="${cx}" y="${(tagY + 12.8).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${lblSize.toFixed(1)}" font-weight="bold" fill="#ffffff">${esc(copyLabel)}</text>`);
  }

  const payload = buildStickerQrPayload(item);
  const ec = st.qr?.ec && st.qr.ec !== "AUTO" ? st.qr.ec : "L";
  const qrInk = isColor ? (st.qr?.color && st.qr.color !== "#000000" ? st.qr.color : catColor) : "#000000";

  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    const scale = b.id === "qr" ? 1.0 : textScale;
    y += (b.gapTop ?? 10);
    const bh = calcBlockH(b, scale);
    if (b.id === "qr") {
      const qSz = b.qrSize;
      const qx = m.l + (innerW - qSz) / 2;
      const qrBgMode = st.qr?.bg_mode || "MATCH";
      let resolvedQrBg = "";
      if (qrBgMode === "WHITE") resolvedQrBg = "#ffffff";
      else if (qrBgMode === "CUSTOM") resolvedQrBg = st.qr?.bg_color || "#ffffff";
      else if (isColor && getContrastRatio(qrInk, slipBg) < 3.5) resolvedQrBg = "#ffffff";
      out.push(buildQrSvgPath(payload, ec, qx, y, qSz, qrInk, resolvedQrBg));
    } else {
      const fSz = b.fSize * scale;
      const lh = b.lineH * scale;
      const rawClr = isColor ? (b.cfg.color && b.cfg.color !== "#000000" ? b.cfg.color : catColor) : "#000000";
      const clr = (isColor && getContrastRatio(rawClr, slipBg) < 3.0) ? "#000000" : rawClr;
      const strokeClr = isColor ? catColor : "#000000";
      const fw = b.cfg.bold ? "bold" : "normal";
      const fs = b.cfg.italic ? "italic" : "normal";
      const ff = esc(b.cfg.font || "Arial, sans-serif");

      let textY = y;
      if ((b.id === "vehicle_no" || b.id === "bike_id" || b.id === "rider_name") && b.cfg.border) {
        const wPct = Math.max(35, Math.min(100, Number(b.cfg.box_w_pct ?? 100))) / 100;
        const boxW = innerW * wPct;
        const boxX = m.l + (innerW - boxW) / 2;
        const padPx = Number(b.cfg.box_pad_mm ?? 0.7) * 10 * scale;
        const sw = Math.max(0.4, Number(b.cfg.border_w ?? 2.6)) * scale;
        const rx = Math.max(0, Number(b.cfg.border_rx ?? 7)) * scale;
        const bStroke = isColor ? (b.cfg.border_color || strokeClr) : "#000000";
        out.push(`<rect x="${boxX.toFixed(1)}" y="${y.toFixed(1)}" width="${boxW.toFixed(1)}" height="${bh.toFixed(1)}" rx="${rx.toFixed(1)}" fill="none" stroke="${esc(bStroke)}" stroke-width="${sw.toFixed(2)}"/>`);
        textY += padPx;
      } else if (b.id === "details" && b.cfg.border) {
        out.push(`<line x1="${m.l}" y1="${y.toFixed(1)}" x2="${W - m.r}" y2="${y.toFixed(1)}" stroke="${esc(strokeClr)}" stroke-width="1.8"/>`);
        textY += 7 * scale;
      }

      for (let li = 0; li < b.lines.length; li++) {
        const baseY = textY + li * lh + fSz * 0.86;
        out.push(`<text x="${cx}" y="${baseY.toFixed(1)}" text-anchor="middle" font-family="${ff}" font-size="${fSz.toFixed(1)}" font-weight="${fw}" font-style="${fs}" fill="${esc(clr)}">${esc(b.lines[li])}</text>`);
      }

      if (b.id === "header" && b.cfg.border) {
        const lineY = y + bh - 2;
        out.push(`<line x1="${m.l}" y1="${lineY.toFixed(1)}" x2="${W - m.r}" y2="${lineY.toFixed(1)}" stroke="${esc(strokeClr)}" stroke-width="2.2"/>`);
      }
    }
    y += bh;
  }

  return out.join("");
}

function buildStickerInnerSvg(item, qrOnly = false, secondItem = null, forceColor = false) {
  if (qrOnly) {
    const isColor = forceColor || (($("stk-color-mode")?.value || "COLOR") !== "BW");
    const th = getCategoryTheme(item.category, forceColor);
    const qrInk = isColor ? (stickerElementStyles.qr?.color && stickerElementStyles.qr.color !== "#000000" ? stickerElementStyles.qr.color : th.ink) : "#000000";
    const ec = stickerElementStyles.qr?.ec || "L";
    const qrBgMode = stickerElementStyles.qr?.bg_mode || "MATCH";
    let qrBg = "";
    if (qrBgMode === "WHITE") qrBg = "#ffffff";
    else if (qrBgMode === "CUSTOM") qrBg = stickerElementStyles.qr?.bg_color || "#ffffff";
    return {
      wMm: 50, hMm: 50, vbW: 500, vbH: 500,
      inner: `<rect x="0" y="0" width="500" height="500" fill="${esc(th.bg)}"/>` + buildQrSvgPath(buildStickerQrPayload(item), ec, 35, 35, 430, qrInk, qrBg)
    };
  }

  const dims = getStickerUnitDimsMm();
  const fullW = Math.round(dims.w * 10);
  const fullH = Math.round(dims.h * 10);
  const halfW = Math.round(dims.halfW * 10);
  const halfH = Math.round(dims.halfH * 10);

  if (!dims.isSplit) {
    return { wMm: dims.w, hMm: dims.h, vbW: fullW, vbH: fullH, inner: renderStickerHalfSvg(item, fullW, fullH, "", forceColor) };
  }

  const isClub = dims.mode === "CLUB_2UP";
  const leftRole = isClub ? "" : "VEHICLE";
  const rightRole = isClub ? "" : "RIDER";
  const leftHalf = renderStickerHalfSvg(item, halfW, halfH, leftRole, forceColor);
  const rightTarget = (isClub && secondItem) ? secondItem : (isClub ? null : item);
  const rightHalf = rightTarget
    ? renderStickerHalfSvg(rightTarget, halfW, halfH, rightRole, forceColor)
    : `<rect x="0" y="0" width="${halfW}" height="${halfH}" fill="#f8fafc"/><text x="${halfW / 2}" y="${halfH / 2}" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" fill="#94a3b8">Empty Slot</text>`;
  const showTear = !!$("stk-tear-line")?.checked;
  const parts = [leftHalf];

  if (dims.splitDir === "SIDE") {
    parts.push(`<g transform="translate(${halfW},0)">${rightHalf}</g>`);
    if (showTear) {
      parts.push(`<line x1="${halfW}" y1="12" x2="${halfW}" y2="${halfH - 12}" stroke="#475569" stroke-width="2.4" stroke-dasharray="10,8"/>`);
      parts.push(`<rect x="${halfW - 18}" y="${halfH / 2 - 11}" width="36" height="22" rx="5" fill="#ffffff" stroke="#94a3b8" stroke-width="1.5"/>`);
      parts.push(`<text x="${halfW}" y="${halfH / 2 + 4}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#334155">CUT</text>`);
    }
    return { wMm: dims.w, hMm: dims.h, vbW: fullW, vbH: fullH, inner: parts.join("") };
  } else {
    parts.push(`<g transform="translate(0,${halfH})">${rightHalf}</g>`);
    if (showTear) {
      parts.push(`<line x1="12" y1="${halfH}" x2="${halfW - 12}" y2="${halfH}" stroke="#475569" stroke-width="2.4" stroke-dasharray="10,8"/>`);
      parts.push(`<rect x="${halfW / 2 - 22}" y="${halfH - 11}" width="44" height="22" rx="5" fill="#ffffff" stroke="#94a3b8" stroke-width="1.5"/>`);
      parts.push(`<text x="${halfW / 2}" y="${halfH + 4}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#334155">CUT</text>`);
    }
    return { wMm: dims.w, hMm: dims.h, vbW: fullW, vbH: fullH, inner: parts.join("") };
  }
}

function buildStickerUnitsList(items) {
  const mode = $("stk-cols")?.value || "PAIR_SIDE";
  if (mode === "CLUB_2UP") {
    const units = [];
    for (let i = 0; i < items.length; i += 2) {
      units.push({ primary: items[i], secondary: items[i + 1] || null, label: items[i + 1] ? `${items[i].vehicle_no} + ${items[i + 1].vehicle_no}` : items[i].vehicle_no });
    }
    return units;
  }
  return items.map((it) => ({ primary: it, secondary: null, label: it.vehicle_no }));
}

function buildStickerStandaloneSvg(item, qrOnly = false, secondItem = null) {
  const u = buildStickerInnerSvg(item, qrOnly, secondItem);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${u.wMm}mm" height="${u.hMm}mm" viewBox="0 0 ${u.vbW} ${u.vbH}">${u.inner}</svg>`;
}

let stickerPreviewTimer = null;
function updateStickerPreview() {
  updateStickerFieldCountBadges();
  clearTimeout(stickerPreviewTimer);
  stickerPreviewTimer = setTimeout(renderStickerPreviewImmediate, 35);
}

let stkPreviewIdx = 0;
function stepStickerPreview(delta) {
  stkPreviewIdx += delta;
  renderStickerPreviewImmediate();
}

function renderStickerPreviewImmediate() {
  updateStickerLayoutSummary();
  const host = $("sticker-preview-host");
  const meta = $("stk-preview-meta");
  const pageLbl = $("stk-page-label");
  const prevBtn = $("stk-prev-btn");
  const nextBtn = $("stk-next-btn");
  if (!host) return;
  const items = getSelectedStickerItems();
  const dims = getStickerUnitDimsMm();
  const qrOnly = ($("dl-scope")?.value || "SLIP") === "QR_ONLY";
  const units = qrOnly ? items.map((it) => ({ primary: it, secondary: null, label: it.vehicle_no })) : buildStickerUnitsList(items);

  if (meta) meta.textContent = `${items.length} vehicle(s) selected • ${units.length} physical label(s)`;
  if ($("dl-zip-count")) $("dl-zip-count").textContent = units.length;
  if (!units.length) {
    stkPreviewIdx = 0;
    if (pageLbl) pageLbl.textContent = "Label 0 of 0";
    if (prevBtn) prevBtn.disabled = true;
    if (nextBtn) nextBtn.disabled = true;
    host.innerHTML = `<div class="muted-sm" style="padding:2rem;text-align:center;">Select one or more vehicles on the left to preview printable QR stickers.</div>`;
    return;
  }

  stkPreviewIdx = Math.max(0, Math.min(units.length - 1, stkPreviewIdx));
  if (pageLbl) pageLbl.textContent = `Label ${stkPreviewIdx + 1} of ${units.length}`;
  if (prevBtn) prevBtn.disabled = stkPreviewIdx <= 0;
  if (nextBtn) nextBtn.disabled = stkPreviewIdx >= units.length - 1;

  const u = units[stkPreviewIdx];
  const svg = buildStickerStandaloneSvg(u.primary, qrOnly, u.secondary);
  host.innerHTML = `<div class="sticker-card-wrap">
    <div class="sticker-label" style="width:${qrOnly ? 50 : dims.w}mm;height:${qrOnly ? 50 : dims.h}mm;">${svg}</div>
    <div class="sticker-dl-bar">
      <button type="button" class="btn-ghost-sm" onclick="downloadSingleSticker('${esc(u.primary.vehicle_no)}','png')">PNG</button>
      <button type="button" class="btn-ghost-sm" onclick="downloadSingleSticker('${esc(u.primary.vehicle_no)}','jpg')">JPG</button>
      <button type="button" class="btn-ghost-sm" onclick="downloadSingleSticker('${esc(u.primary.vehicle_no)}','svg')">SVG</button>
    </div>
  </div>`;
  if (activeStickerPane === "sheet") renderBigSheetPreview();
}

function svgToRasterDataUrl(svgString, wPx, hPx, fmt = "png") {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = wPx;
      canvas.height = hPx;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, wPx, hPx);
      ctx.drawImage(img, 0, 0, wPx, hPx);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL(fmt === "jpg" ? "image/jpeg" : "image/png", 0.96));
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

async function downloadSingleSticker(vehNo, fmt = "png") {
  const item = stickerVehiclesCache.find((i) => i.vehicle_no === vehNo);
  if (!item) return;
  const qrOnly = ($("dl-scope")?.value || "SLIP") === "QR_ONLY";
  const svg = buildStickerStandaloneSvg(item, qrOnly);
  if (fmt === "svg") {
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${vehNo}_QR.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return;
  }
  const dims = getStickerUnitDimsMm();
  const dpiScale = 11.811; // 300 DPI
  const wPx = Math.round((qrOnly ? 50 : dims.w) * dpiScale);
  const hPx = Math.round((qrOnly ? 50 : dims.h) * dpiScale);
  const dataUrl = await svgToRasterDataUrl(svg, wPx, hPx, fmt);
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `${vehNo}_QR.${fmt}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function printStickers() {
  const items = getSelectedStickerItems();
  if (!items.length) { showToast("Select at least one vehicle.", "error"); return; }
  const dims = getStickerUnitDimsMm();
  const units = buildStickerUnitsList(items);

  const printArea = $("print-area");
  printArea.className = "";
  printArea.innerHTML = units.map((u) => {
    return `<div class="print-label page-break-single" style="width:${dims.w}mm;height:${dims.h}mm;">${buildStickerStandaloneSvg(u.primary, false, u.secondary)}</div>`;
  }).join("");

  let styleEl = $("stk-dynamic-page-style");
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "stk-dynamic-page-style";
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@page { size: ${dims.w}mm ${dims.h}mm; margin: 0; }`;
  setTimeout(() => window.print(), 100);
}

async function downloadBulkZip() {
  const items = getSelectedStickerItems();
  if (!items.length) { showToast("Select at least one vehicle.", "error"); return; }
  const fmt = $("dl-zip-fmt")?.value || "png";
  const qrOnly = ($("dl-scope")?.value || "SLIP") === "QR_ONLY";
  const dims = getStickerUnitDimsMm();
  const wMm = qrOnly ? 50 : dims.w;
  const hMm = qrOnly ? 50 : dims.h;
  const dpi = Number($("sh-dpi")?.value || 300);
  const dpiScale = dpi / 25.4;
  const wPx = Math.round(wMm * dpiScale);
  const hPx = Math.round(hMm * dpiScale);
  const units = qrOnly ? items.map((it) => ({ primary: it, secondary: null, label: it.vehicle_no })) : buildStickerUnitsList(items);

  if (fmt === "pdf-single") {
    if (!window.jspdf?.jsPDF) { showToast("PDF library loading.", "error"); return; }
    const orient = wMm > hMm ? "l" : "p";
    const doc = new window.jspdf.jsPDF({ orientation: orient, unit: "mm", format: [wMm, hMm] });
    for (let idx = 0; idx < units.length; idx++) {
      if (idx > 0) doc.addPage([wMm, hMm], orient);
      const dataUrl = await svgToRasterDataUrl(buildStickerStandaloneSvg(units[idx].primary, qrOnly, units[idx].secondary), wPx, hPx, "png");
      doc.addImage(dataUrl, "PNG", 0, 0, wMm, hMm);
    }
    doc.save(`NCRVS_Thermal_Stickers_${getISTParts(new Date()).date}.pdf`);
    showToast("Thermal 1/page PDF downloaded!", "success");
    return;
  }

  if (!window.JSZip) { showToast("ZIP library loading.", "error"); return; }
  const zip = new window.JSZip();
  for (let idx = 0; idx < units.length; idx++) {
    const u = units[idx];
    const svg = buildStickerStandaloneSvg(u.primary, qrOnly, u.secondary);
    const dataUrl = await svgToRasterDataUrl(svg, wPx, hPx, fmt);
    zip.file(`${String(idx + 1).padStart(2, "0")}_${u.label.replace(/[^a-zA-Z0-9_-]/g, "_")}.${fmt}`, dataUrl.split(",")[1], { base64: true });
  }
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `NCRVS_Stickers_${fmt.toUpperCase()}_${getISTParts(new Date()).date}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`Bulk ${fmt.toUpperCase()} ZIP downloaded!`, "success");
}

// ==================== BIG SHEET (A4 / A3 / 12x18 / CUSTOM UHD VINYL PRESS) ====================
function onSheetSizeChange() {
  const size = $("sh-page-size")?.value || "A4";
  $("sh-custom-dims")?.classList.toggle("hidden", size !== "CUSTOM");
  renderBigSheetPreview();
}

function getBigSheetDims() {
  const size = $("sh-page-size")?.value || "A4";
  const orient = $("sh-orient")?.value || "P";
  const map = { A4: [210, 297], A3: [297, 420], "12x18": [305, 457], "13x19": [330, 483], LETTER: [216, 279] };
  let [pw, ph] = size === "CUSTOM"
    ? [Math.max(50, Number($("sh-custom-w")?.value || 305)), Math.max(50, Number($("sh-custom-h")?.value || 457))]
    : (map[size] || [210, 297]);
  if (orient === "L") [pw, ph] = [ph, pw];
  return { pw, ph, size, orient };
}

let activeBigSheetSvg = "";
let shPreviewIdx = 0;
function stepSheetPreview(delta) {
  shPreviewIdx += delta;
  renderBigSheetPreview();
}

function renderBigSheetPreview() {
  const host = $("sh-preview-host");
  const info = $("sh-fit-info");
  const pageLbl = $("sh-page-label");
  const prevBtn = $("sh-prev-btn");
  const nextBtn = $("sh-next-btn");
  if (!host) return;
  const { pw, ph } = getBigSheetDims();
  const margin = Math.max(0, Number($("sh-margin")?.value ?? 6));
  const gap = Math.max(0, Number($("sh-gap")?.value ?? 3));
  const dims = getStickerUnitDimsMm();
  const wMm = dims.w;
  const hMm = dims.h;
  const autoCols = Math.max(1, Math.floor((pw - margin * 2 + gap) / (wMm + gap)));
  const autoRows = Math.max(1, Math.floor((ph - margin * 2 + gap) / (hMm + gap)));
  const cols = Number($("sh-cols-ovr")?.value || 0) || autoCols;
  const rows = Number($("sh-rows-ovr")?.value || 0) || autoRows;
  const perPage = cols * rows;

  let items = getSelectedStickerItems();
  if ($("sh-group-cat")?.checked) {
    items = [...items].sort((a, b) => a.category.localeCompare(b.category));
  }
  let units = buildStickerUnitsList(items);
  if ($("sh-repeat-one")?.checked && units.length) {
    const first = units[0];
    units = Array.from({ length: perPage }, () => first);
  }

  const totalPages = Math.max(1, Math.ceil(units.length / perPage));
  shPreviewIdx = Math.max(0, Math.min(totalPages - 1, shPreviewIdx));
  if (pageLbl) pageLbl.textContent = `Sheet ${units.length ? shPreviewIdx + 1 : 0} of ${units.length ? totalPages : 0}`;
  if (prevBtn) prevBtn.disabled = shPreviewIdx <= 0;
  if (nextBtn) nextBtn.disabled = shPreviewIdx >= totalPages - 1;

  if (info) info.textContent = `Sheet: ${pw}×${ph} mm | Sticker: ${wMm}×${hMm} mm | Grid: ${cols} Cols × ${rows} Rows (${perPage}/page) | Rendering: ${units.length} unit(s)`;
  if (!units.length) {
    activeBigSheetSvg = "";
    host.innerHTML = `<div class="muted-sm" style="padding:2rem;">Select vehicles in Thermal roll (or enable Fill 1st Vehicle) to build Big Sheet.</div>`;
    return;
  }

  const vbW = pw * 10;
  const vbH = ph * 10;
  const showCut = !!$("sh-cut-border")?.checked;
  const newRowPerCat = !!$("sh-cat-row-break")?.checked;
  const pageUnits = units.slice(shPreviewIdx * perPage, (shPreviewIdx + 1) * perPage);
  const parts = [`<rect x="0" y="0" width="${vbW}" height="${vbH}" fill="#ffffff"/>`];

  let colIdx = 0;
  let rowIdx = 0;
  let lastCat = null;

  for (const u of pageUnits) {
    const curCat = u.primary.category;
    if (newRowPerCat && lastCat !== null && curCat !== lastCat && colIdx > 0) {
      colIdx = 0;
      rowIdx++;
    }
    if (rowIdx >= rows) break;
    const x = (margin + colIdx * (wMm + gap)) * 10;
    const y = (margin + rowIdx * (hMm + gap)) * 10;
    const unitSvg = buildStickerInnerSvg(u.primary, false, u.secondary, true);
    parts.push(`<g transform="translate(${x},${y})">${unitSvg.inner}</g>`);
    if (showCut) {
      parts.push(`<rect x="${x}" y="${y}" width="${wMm * 10}" height="${hMm * 10}" fill="none" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="10,8"/>`);
    }
    lastCat = curCat;
    colIdx++;
    if (colIdx >= cols) {
      colIdx = 0;
      rowIdx++;
    }
  }

  activeBigSheetSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pw}mm" height="${ph}mm" viewBox="0 0 ${vbW} ${vbH}">${parts.join("")}</svg>`;
  host.innerHTML = `<div class="sh-svg-preview">${activeBigSheetSvg}</div>`;
}

async function downloadSheetExport(fmt) {
  if (!activeBigSheetSvg) { showToast("Sheet not ready.", "error"); return; }
  if (fmt === "svg") {
    const blob = new Blob([activeBigSheetSvg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `NCRVS_Sheet_Vector_${getISTParts(new Date()).date}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Vector SVG Sheet downloaded!", "success");
    return;
  }

  const { pw, ph, orient } = getBigSheetDims();
  const dpi = Number($("sh-dpi")?.value || 300);
  const dpiScale = Math.min(dpi / 25.4, 24);
  const wPx = Math.min(8192, Math.round(pw * dpiScale));
  const hPx = Math.min(8192, Math.round(ph * dpiScale));
  showToast(`Rendering ${dpi} DPI ${fmt.toUpperCase()}...`, "success");
  const dataUrl = await svgToRasterDataUrl(activeBigSheetSvg, wPx, hPx, fmt === "jpg" ? "jpg" : "png");

  if (fmt === "pdf") {
    if (!window.jspdf?.jsPDF) { showToast("PDF library loading.", "error"); return; }
    const doc = new window.jspdf.jsPDF({ orientation: orient === "L" ? "l" : "p", unit: "mm", format: [pw, ph] });
    doc.addImage(dataUrl, "PNG", 0, 0, pw, ph);
    doc.save(`NCRVS_Sheet_${dpi}DPI_${getISTParts(new Date()).date}.pdf`);
    showToast("Big Sheet PDF downloaded!", "success");
    return;
  }

  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `NCRVS_Sheet_${dpi}DPI_${getISTParts(new Date()).date}.${fmt}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast(`Big Sheet ${dpi} DPI ${fmt.toUpperCase()} downloaded!`, "success");
}

function printBigSheet() {
  if (!activeBigSheetSvg) return;
  const { pw, ph } = getBigSheetDims();
  const printArea = $("print-area");
  printArea.className = "";
  printArea.innerHTML = `<div class="print-label" style="width:${pw}mm;height:${ph}mm;">${activeBigSheetSvg}</div>`;
  let styleEl = $("stk-dynamic-page-style");
  if (!styleEl) { styleEl = document.createElement("style"); styleEl.id = "stk-dynamic-page-style"; document.head.appendChild(styleEl); }
  styleEl.textContent = `@page { size: ${pw}mm ${ph}mm; margin: 0; }`;
  setTimeout(() => window.print(), 100);
}

// ==================== DEPOT GATE POSTERS ====================
function renderGatePosterPreview() {
  const host = $("poster-preview-host");
  if (!host) return;
  const title = $("pos-title")?.value || "NORTH CENTRAL RAILWAY • COACHING DEPOT KANPUR";
  const sub = $("pos-sub")?.value || "MANDATORY VEHICLE QR PASS & SAFETY CHECKPOINT";
  const gate = $("pos-gate")?.value || "MAIN ENTRY GATE";
  const rules = ($("pos-rules")?.value || "").split("\n").filter((l) => l.trim());
  const qrType = $("pos-qr-type")?.value || "SIGNUP";
  let qrPayload = `${window.location.origin}/?mode=signup`;
  let qrSubLabel = qrPayload;
  if (qrType === "STATIC_GATE") {
    qrPayload = "NCRVS-GATE-STATIC";
    qrSubLabel = "GATE CHECK-IN / CHECK-OUT QR (SCAN FROM MY PASS)";
  } else if (qrType === "STATIC_IN") {
    qrPayload = "NCRVS-GATE-STATIC-IN";
    qrSubLabel = "GATE ENTRY ONLY QR (SCAN FROM MY PASS)";
  } else if (qrType === "STATIC_OUT") {
    qrPayload = "NCRVS-GATE-STATIC-OUT";
    qrSubLabel = "GATE EXIT ONLY QR (SCAN FROM MY PASS)";
  }

  host.innerHTML = `<div id="gate-poster-card" class="gate-poster-card">
    <div class="gp-top">${esc(title)}</div>
    <div class="gp-banner">${esc(sub)}</div>
    <div class="gp-gate">${esc(gate)}</div>
    <div class="gp-qr-box"><div id="gp-qr-slot"></div><span class="mono">${esc(qrSubLabel)}</span></div>
    <div class="gp-rules">${rules.map((r) => `<div>${esc(r)}</div>`).join("")}</div>
    <div class="gp-foot">NCRVS SMART GATE CONTROL &bull; COACHING DEPOT KANPUR</div>
  </div>`;

  if (window.QRCode && $("gp-qr-slot")) {
    new window.QRCode($("gp-qr-slot"), {
      text: qrPayload,
      width: 170,
      height: 170,
      colorDark: "#0f172a",
      colorLight: "#ffffff",
      correctLevel: window.QRCode.CorrectLevel.H
    });
  }
}

async function downloadGatePosterPng() {
  const el = $("gate-poster-card");
  if (!el || !window.html2canvas) return;
  const canvas = await window.html2canvas(el, { scale: 2.5, backgroundColor: "#ffffff", useCORS: true });
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `NCRVS_Gate_Poster_${getISTParts(new Date()).date}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast("Gate Poster PNG downloaded!", "success");
}

async function printGatePoster() {
  const el = $("gate-poster-card");
  if (!el || !window.html2canvas) return;
  const canvas = await window.html2canvas(el, { scale: 2.5, backgroundColor: "#ffffff", useCORS: true });
  const printArea = $("print-area");
  printArea.className = "";
  printArea.innerHTML = `<div class="print-label" style="width:210mm;height:297mm;"><img src="${canvas.toDataURL("image/png")}" style="width:210mm;height:297mm;object-fit:contain;" /></div>`;
  let styleEl = $("stk-dynamic-page-style");
  if (!styleEl) { styleEl = document.createElement("style"); styleEl.id = "stk-dynamic-page-style"; document.head.appendChild(styleEl); }
  styleEl.textContent = `@page { size: A4 portrait; margin: 0; }`;
  setTimeout(() => window.print(), 180);
}

let activePermRole = "SUPERVISOR";

if (typeof ncrvsStore !== "undefined") {
  ncrvsStore.subscribe("masterTaxonomy", () => {
    renderCategorySwatches();
    populateSheetInkCategories();
  });
}
