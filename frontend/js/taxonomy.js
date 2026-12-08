// ==================== UNIFIED MASTER LISTS (SINGLE SOURCE OF TRUTH) ====================
async function loadMasterLists() {
  try {
    const res = await apiFetch("/api/master-lists");
    if (res.master_lists && typeof res.master_lists === "object") {
      state.masterLists = { ...state.masterLists, ...res.master_lists };
    }
    if (res.master_taxonomy && Array.isArray(res.master_taxonomy.nodes)) {
      state.masterTaxonomy = res.master_taxonomy;
    }
    renderMasterListsUI();
    renderCategorySwatches();
    populateSheetInkCategories();
  } catch {}
}

// slugifyFieldKey is provided by store.js

// ==================== CASCADING MASTER TAXONOMY ENGINE (FORMS + BUILDER) ====================
function applyTaxonomyCascade(prefix, grid) {
  if (!grid || !state.masterTaxonomy?.nodes) return;
  const catSel = $(`${prefix}category`);
  const isSelfReg = prefix === "sr_dyn_";
  const isEditModal = prefix === "eu_dyn_";
  const wrapPrefix = isSelfReg ? "sr_wrap_" : isEditModal ? "eu_wrap_" : "field_wrap_";
  const triggerApproverRefresh = () => {
    if (isSelfReg) applySelfRegConditionalRules();
    else if (!isEditModal) applyConditionalRules();
  };

  // If this role's form has no Category selector (e.g. GUARD / SUPERVISOR), use Railway Staff options for dept/desig
  const selectedCatLabel = catSel ? (getFieldValue(catSel) || "").trim() : "";
  const catNode = catSel
    ? ((state.masterTaxonomy.nodes || []).find((n) => n.label.toLowerCase() === selectedCatLabel.toLowerCase()) || null)
    : ((state.masterTaxonomy.nodes || [])[0] || null);

  // Collect active sub-fields recursively based on currently selected values
  const activeSubFields = [];
  const collectSubFields = (subFields) => {
    for (const sf of subFields || []) {
      activeSubFields.push(sf);
      const curEl = $(`${prefix}${sf.key}`);
      const curVal = curEl ? (getFieldValue(curEl) || "").trim() : "";
      if (curVal && Array.isArray(sf.items)) {
        const matchedItem = sf.items.find((it) => it.label.toLowerCase() === curVal.toLowerCase());
        if (matchedItem && Array.isArray(matchedItem.sub_fields) && matchedItem.sub_fields.length) {
          collectSubFields(matchedItem.sub_fields);
        }
      }
    }
  };
  if (catNode) collectSubFields(catNode.sub_fields);

  // Build map of active sub-fields by key
  const activeByKey = {};
  for (const sf of activeSubFields) activeByKey[sf.key] = sf;

  // Sync base taxonomy-controlled fields:
  // If Category isn't selected yet, keep Department & Designation visible with "Select Category first" so nothing looks missing!
  const handledKeys = new Set();
  const taxKeys = getTaxonomyControlledKeys();
  for (const key of taxKeys) {
    const existingWrap = $(`${wrapPrefix}${key}`);
    const existingEl = $(`${prefix}${key}`);
    if (!existingWrap || !existingEl || existingEl.dataset.cascadeField === "1") continue;

    const sf = activeByKey[key];
    if (!sf) {
      if (catSel && !selectedCatLabel && (key === "department" || key === "designation")) {
        existingWrap.classList.remove("hidden");
        const hostEl = existingWrap.querySelector(".dyn-control-host");
        if (hostEl && existingWrap.dataset.taxSig !== "WAIT_CAT") {
          hostEl.innerHTML = `<div class="input-wrap no-icon"><select id="${esc(prefix + key)}" data-field-key="${esc(key)}"><option value="">Select Category first</option></select></div>`;
          enhanceAllSelects(hostEl);
          existingWrap.dataset.taxSig = "WAIT_CAT";
        }
      } else {
        existingWrap.classList.add("hidden");
        existingWrap.dataset.taxSig = "";
        if (existingEl.value) {
          existingEl.value = "";
          if (existingEl.tagName === "SELECT") syncCustomSelect(existingEl);
        }
      }
      continue;
    }

    handledKeys.add(key);
    existingWrap.classList.remove("hidden");
    const lblEl = existingWrap.querySelector("label");
    const isReq = existingEl.hasAttribute("required");
    if (lblEl) lblEl.textContent = sf.label + (isReq ? " *" : "");

    const firms = sf.type === "firm_select" ? getFirmsList().map((fm) => fm.firm_name) : [];
    const opts = sf.type === "firm_select" ? firms : (sf.items || []).map((it) => it.label);
    const sig = `${sf.id}|${sf.type}|${opts.join(",")}`;
    if (existingWrap.dataset.taxSig !== sig) {
      const hostEl = existingWrap.querySelector(".dyn-control-host");
      const prevVal = existingEl.value;
      if (hostEl) {
        if (sf.type === "text") {
          hostEl.innerHTML = `<div class="input-wrap no-icon"><input id="${esc(prefix + key)}" data-field-key="${esc(key)}" type="text" placeholder="Enter ${esc(sf.label)}" ${isReq ? "required" : ""} /></div>`;
        } else {
          hostEl.innerHTML = `<div class="input-wrap no-icon"><select id="${esc(prefix + key)}" data-field-key="${esc(key)}" ${isReq ? "required" : ""}>
            <option value="">Select ${esc(sf.label)}</option>
            ${opts.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}
          </select></div>`;
          enhanceAllSelects(hostEl);
        }
        const newEl = $(`${prefix}${key}`);
        if (newEl) {
          if (prevVal && (sf.type === "text" || opts.includes(prevVal))) {
            newEl.value = prevVal;
            if (newEl.tagName === "SELECT") syncCustomSelect(newEl);
          }
          newEl.addEventListener("change", () => {
            triggerApproverRefresh();
            applyTaxonomyCascade(prefix, grid);
          });
        }
      }
      existingWrap.dataset.taxSig = sig;
    }
  }

  // Render any extra/nested sub-fields not already present in base form_fields
  const extraSfs = activeSubFields.filter((sf) => !handledKeys.has(sf.key));
  let cascadeHost = $(`${prefix}cascade_extra_host`);
  if (!cascadeHost) {
    cascadeHost = document.createElement("div");
    cascadeHost.id = `${prefix}cascade_extra_host`;
    cascadeHost.className = "full-span";
    cascadeHost.dataset.permFull = "1";
    cascadeHost.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0.85rem;";
    const catWrap = $(`${wrapPrefix}category`);
    if (catWrap && catWrap.parentNode === grid) {
      catWrap.insertAdjacentElement("afterend", cascadeHost);
    } else {
      grid.appendChild(cascadeHost);
    }
  }

  if (!extraSfs.length) {
    cascadeHost.innerHTML = "";
    cascadeHost.dataset.taxSig = "";
    cascadeHost.classList.add("hidden");
    triggerApproverRefresh();
    if (typeof balanceGridColumns === "function") balanceGridColumns(grid);
    return;
  }

  const extraSig = extraSfs.map((sf) => {
    const o = sf.type === "firm_select" ? getFirmsList().map((fm) => fm.firm_name) : (sf.items || []).map((it) => it.label);
    return `${sf.id}|${sf.type}|${o.join(",")}`;
  }).join(";;");

  cascadeHost.classList.remove("hidden");
  if (cascadeHost.dataset.taxSig !== extraSig) {
    const prevValues = {};
    cascadeHost.querySelectorAll("[data-cascade-field='1']").forEach((el) => {
      if (el.dataset.fieldKey) prevValues[el.dataset.fieldKey] = el.value;
    });

    cascadeHost.innerHTML = extraSfs.map((sf) => {
      const id = `${prefix}${sf.key}`;
      let ctrl = "";
      if (sf.type === "firm_select") {
        const firms = getFirmsList();
        ctrl = `<div class="input-wrap no-icon"><select id="${esc(id)}" data-field-key="${esc(sf.key)}" data-cascade-field="1">
          <option value="">Select ${esc(sf.label)}</option>
          ${firms.map((fm) => `<option value="${esc(fm.firm_name)}">${esc(fm.firm_name)}</option>`).join("")}
        </select></div>`;
      } else if (sf.type === "text") {
        ctrl = `<div class="input-wrap no-icon"><input id="${esc(id)}" data-field-key="${esc(sf.key)}" data-cascade-field="1" type="text" placeholder="Enter ${esc(sf.label)}" /></div>`;
      } else {
        const opts = (sf.items || []).map((it) => it.label);
        ctrl = `<div class="input-wrap no-icon"><select id="${esc(id)}" data-field-key="${esc(sf.key)}" data-cascade-field="1">
          <option value="">Select ${esc(sf.label)}</option>
          ${opts.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}
        </select></div>`;
      }
      return `<div class="field" style="margin:0;"><label for="${esc(id)}">${esc(sf.label)}</label>${ctrl}</div>`;
    }).join("");

    enhanceAllSelects(cascadeHost);
    Object.entries(prevValues).forEach(([k, v]) => {
      const el = $(`${prefix}${k}`);
      if (el && v) {
        el.value = v;
        if (el.tagName === "SELECT") syncCustomSelect(el);
      }
    });
    cascadeHost.querySelectorAll("select, input").forEach((el) => {
      el.addEventListener("change", () => {
        triggerApproverRefresh();
        applyTaxonomyCascade(prefix, grid);
      });
    });
    cascadeHost.dataset.taxSig = extraSig;
  }
  triggerApproverRefresh();
  if (typeof balanceGridColumns === "function") balanceGridColumns(grid);
}

let masterTreePath = []; // array of { type: 'node'|'item', id, label }

function getMasterNodeAtPath() {
  const tax = state.masterTaxonomy || DEFAULT_MASTER_TAXONOMY_CLIENT;
  if (!masterTreePath.length) return { isRoot: true, node: null, crumbs: [] };
  let curNode = (tax.nodes || []).find((n) => n.id === masterTreePath[0]);
  const crumbs = [];
  if (!curNode) {
    masterTreePath = [];
    return { isRoot: true, node: null, crumbs: [] };
  }
  crumbs.push({ path: [curNode.id], label: curNode.label });
  for (let i = 1; i < masterTreePath.length; i += 2) {
    const sfId = masterTreePath[i];
    const itemId = masterTreePath[i + 1];
    const sf = (curNode.sub_fields || []).find((s) => s.id === sfId);
    const item = sf ? (sf.items || []).find((it) => it.id === itemId) : null;
    if (!sf || !item) break;
    crumbs.push({ path: masterTreePath.slice(0, i + 2), label: `${sf.label}: ${item.label}` });
    curNode = item;
  }
  return { isRoot: false, node: curNode, crumbs };
}

function drillMasterNode(newPath) {
  masterTreePath = newPath;
  renderMasterListsUI();
}

function renderMasterListsUI() {
  const host = $("master-lists-host");
  if (!host) return;
  const tax = state.masterTaxonomy || DEFAULT_MASTER_TAXONOMY_CLIENT;
  const { isRoot, node, crumbs } = getMasterNodeAtPath();

  const breadcrumbHtml = `<div style="display:flex;align-items:center;flex-wrap:wrap;gap:0.4rem;margin-bottom:1rem;padding:0.6rem 0.85rem;border-radius:10px;background:var(--bg-input);border:1px solid var(--border);">
    <button type="button" class="btn-ghost-sm ${isRoot ? "active-fx" : ""}" onclick="drillMasterNode([])">Categories (Root)</button>
    ${crumbs.map((c, idx) => `
      <span class="muted-sm">&rsaquo;</span>
      <button type="button" class="btn-ghost-sm ${idx === crumbs.length - 1 ? "active-fx" : ""}" onclick='drillMasterNode(${JSON.stringify(c.path)})'>${esc(c.label)}</button>
    `).join("")}
  </div>`;

  let treeBodyHtml = "";
  if (isRoot) {
    const nodes = tax.nodes || [];
    treeBodyHtml = `
      <div class="cp-role-card" style="padding:1rem;margin-bottom:1rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.75rem;">
          <div>
            <h4 style="margin:0 0 0.15rem;">Level 1: Categories (${nodes.length})</h4>
            <p class="muted-sm" style="margin:0;">Create top-level categories (e.g. Railway Staff, Contractual Staff, Visitor), then click <strong>Sub-fields &rarr;</strong> to build nested fields inside each.</p>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.9rem;">
          <input id="mt-new-cat-name" type="text" placeholder="New Category Name (e.g. Railway Staff)..." style="flex:1;min-width:200px;padding:0.45rem 0.7rem;border-radius:9px;border:1px solid var(--border-strong);background:var(--bg-input);color:var(--text);font-size:0.84rem;" />
          <select id="mt-new-cat-beh" style="padding:0.45rem 0.7rem;border-radius:9px;border:1px solid var(--border-strong);background:var(--bg-input);color:var(--text);font-size:0.84rem;">
            <option value="railway">Behavior: Railway Staff</option>
            <option value="contractor">Behavior: Contractor / Firm</option>
            <option value="visitor">Behavior: Visitor / Temporary</option>
          </select>
          <button type="button" class="btn-secondary emerald" onclick="addMasterCategory()">+ Add Category</button>
        </div>
        <div class="grid-3" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:0.75rem;">
          ${nodes.map((n, idx) => `<div class="cp-role-card" style="padding:0.85rem;background:var(--bg-input);">
            <div class="flex-between" style="margin-bottom:0.45rem;">
              <strong style="font-size:0.95rem;">${esc(n.label)}</strong>
              <span class="pass-pill" style="font-size:0.65rem;">${esc(n.behavior || "railway")}</span>
            </div>
            <div class="muted-sm" style="margin-bottom:0.65rem;">${(n.sub_fields || []).length} Sub-field(s): ${(n.sub_fields || []).map((s) => esc(s.label)).join(", ") || "None"}</div>
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
              <button type="button" class="btn-secondary emerald" style="flex:1;justify-content:center;" onclick='drillMasterNode(${JSON.stringify([n.id])})'>Sub-fields &rarr;</button>
              <button type="button" class="btn-ghost-sm" title="Rename & Sync" onclick="renameMasterCategory(${idx})">&#9998;</button>
              <button type="button" class="btn-ghost-sm" style="color:#f87171;" title="Remove" onclick="removeMasterCategory(${idx})">&times;</button>
            </div>
          </div>`).join("")}
        </div>
      </div>`;
  } else {
    const subFields = node.sub_fields || [];
    treeBodyHtml = `
      <div class="cp-role-card" style="padding:1rem;margin-bottom:1rem;">
        <div class="flex-between" style="flex-wrap:wrap;gap:0.5rem;margin-bottom:0.75rem;">
          <div>
            <h4 style="margin:0 0 0.15rem;">Sub-fields inside "${esc(node.label)}"</h4>
            <p class="muted-sm" style="margin:0;">Add sub-fields (e.g. Department, Designation, Contractor Firm) and items inside them. Click <strong>Sub-fields &rarr;</strong> on any item to nest deeper!</p>
          </div>
          <button type="button" class="btn-ghost-sm" onclick='drillMasterNode(${JSON.stringify(masterTreePath.length > 1 ? masterTreePath.slice(0, -2) : [])})'>&larr; Back</button>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.9rem;padding-bottom:0.75rem;border-bottom:1px dashed var(--border);">
          <input id="mt-new-sf-label" type="text" placeholder="Sub-field Name (e.g. Designation, Department, Trade)..." style="flex:1;min-width:200px;padding:0.45rem 0.7rem;border-radius:9px;border:1px solid var(--border-strong);background:var(--bg-input);color:var(--text);font-size:0.84rem;" />
          <select id="mt-new-sf-type" style="padding:0.45rem 0.7rem;border-radius:9px;border:1px solid var(--border-strong);background:var(--bg-input);color:var(--text);font-size:0.84rem;">
            <option value="select">Dropdown (Custom Items)</option>
            <option value="firm_select">Contractor Firms (Auto-Linked)</option>
            <option value="text">Text Input</option>
          </select>
          <button type="button" class="btn-secondary amber" onclick="addMasterSubField()">+ Add Sub-field</button>
        </div>

        <div class="grid-2" style="gap:0.85rem;">
          ${subFields.length ? subFields.map((sf, sfIdx) => `<div class="cp-role-card" style="padding:0.85rem;background:var(--bg-input);">
            <div class="flex-between" style="margin-bottom:0.5rem;">
              <div>
                <strong>${esc(sf.label)}</strong>
                <span class="muted-sm mono" style="margin-left:0.35rem;font-size:0.68rem;">[${esc(sf.key)} • ${esc(sf.type)}]</span>
              </div>
              <button type="button" class="btn-ghost-sm" style="color:#f87171;" onclick="removeMasterSubField(${sfIdx})">Delete Field</button>
            </div>
            ${sf.type === "firm_select"
              ? `<div>
                  <div class="flex-between" style="margin-bottom:0.5rem;gap:0.5rem;flex-wrap:wrap;">
                    <span class="muted-sm">Synced live from <strong>Firms &amp; Contractors</strong> (${getFirmsList().length} active):</span>
                    <button type="button" class="btn-ghost-sm" onclick="switchControlPanelTab('firms')">Manage Firms &rarr;</button>
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
                    ${getFirmsList().length ? getFirmsList().map((fm) => `<span class="pass-pill">${esc(fm.firm_name)}</span>`).join("") : `<span class="muted-sm">No firms added yet. Click Manage Firms to add.</span>`}
                  </div>
                </div>`
              : sf.type === "text"
                ? `<div class="muted-sm">Free text input field shown when "${esc(node.label)}" is selected.</div>`
                : `
                <div style="display:flex;gap:0.4rem;margin-bottom:0.65rem;">
                  <input id="mt-add-item-${sfIdx}" type="text" placeholder="Add item to ${esc(sf.label)}..." style="flex:1;padding:0.38rem 0.6rem;border-radius:8px;border:1px solid var(--border-strong);background:var(--bg-card);color:var(--text);font-size:0.8rem;" onkeydown="if(event.key==='Enter'){event.preventDefault();addMasterSubItem(${sfIdx});}" />
                  <button type="button" class="btn-secondary emerald" onclick="addMasterSubItem(${sfIdx})">+ Add</button>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
                  ${(sf.items || []).map((it, itIdx) => `<span class="pass-pill" style="display:inline-flex;align-items:center;gap:0.35rem;padding:0.25rem 0.55rem;">
                    <span>${esc(it.label)}</span>
                    <button type="button" title="Nested Sub-fields (${(it.sub_fields || []).length})" style="background:none;border:none;color:var(--emerald);cursor:pointer;font-size:0.72rem;font-weight:700;padding:0 2px;" onclick='drillMasterNode(${JSON.stringify([...masterTreePath, sf.id, it.id])})'>${(it.sub_fields || []).length ? `+${it.sub_fields.length}` : "&rarr;"}</button>
                    <button type="button" title="Rename & Sync" style="background:none;border:none;color:var(--amber);cursor:pointer;font-size:0.74rem;padding:0 2px;" onclick="renameMasterSubItem(${sfIdx}, ${itIdx})">&#9998;</button>
                    <button type="button" title="Remove" style="background:none;border:none;color:#f87171;cursor:pointer;font-size:0.85rem;padding:0 2px;" onclick="removeMasterSubItem(${sfIdx}, ${itIdx})">&times;</button>
                  </span>`).join("") || `<span class="muted-sm">No items yet</span>`}
                </div>`}
          </div>`).join("") : `<div class="muted-sm full-span">No sub-fields inside "${esc(node.label)}" yet. Add one above!</div>`}
        </div>
      </div>`;
  }

  const vTypes = tax.vehicle_types || [];
  const vehicleCardHtml = `<div class="cp-role-card" style="padding:1rem;">
    <div style="margin-bottom:0.65rem;">
      <h4 style="margin:0 0 0.15rem;">Vehicle Types (Strict Global List)</h4>
      <p class="muted-sm" style="margin:0;">Strictly synced with Registration, Self-Registration &amp; Sticker Print Studio (zero extra stale options).</p>
    </div>
    <div style="display:flex;gap:0.45rem;margin-bottom:0.7rem;max-width:420px;">
      <input id="mt-add-vehtype" type="text" placeholder="Add Vehicle Type (e.g. 2W, 4W, EV)..." style="flex:1;padding:0.42rem 0.65rem;border-radius:9px;border:1px solid var(--border-strong);background:var(--bg-input);color:var(--text);font-size:0.82rem;" onkeydown="if(event.key==='Enter'){event.preventDefault();addGlobalVehicleType();}" />
      <button type="button" class="btn-secondary emerald" onclick="addGlobalVehicleType()">+ Add</button>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
      ${vTypes.map((vt, idx) => `<span class="pass-pill" style="display:inline-flex;align-items:center;gap:0.35rem;padding:0.25rem 0.55rem;">
        <span>${esc(vt)}</span>
        <button type="button" title="Rename & Sync" style="background:none;border:none;color:var(--amber);cursor:pointer;font-size:0.75rem;padding:0 2px;" onclick="renameGlobalVehicleType(${idx})">&#9998;</button>
        <button type="button" title="Remove" style="background:none;border:none;color:#f87171;cursor:pointer;font-size:0.85rem;padding:0 2px;" onclick="removeGlobalVehicleType(${idx})">&times;</button>
      </span>`).join("")}
    </div>
  </div>`;

  host.innerHTML = breadcrumbHtml + treeBodyHtml + vehicleCardHtml;
}

function addMasterCategory() {
  const name = ($("mt-new-cat-name")?.value || "").trim();
  const beh = $("mt-new-cat-beh")?.value || "railway";
  if (!name) return;
  const tax = state.masterTaxonomy || DEFAULT_MASTER_TAXONOMY_CLIENT;
  if ((tax.nodes || []).some((n) => n.label.toLowerCase() === name.toLowerCase())) {
    showToast(`Category '${name}' already exists.`, "info");
    return;
  }
  const id = `cat_${slugifyFieldKey(name)}_${Date.now().toString().slice(-4)}`;
  tax.nodes.push({ id, label: name, behavior: beh, sub_fields: [] });
  state.masterTaxonomy = tax;
  if ($("mt-new-cat-name")) $("mt-new-cat-name").value = "";
  renderMasterListsUI();
  saveMasterTaxonomy();
}

async function renameMasterCategory(idx) {
  const n = state.masterTaxonomy?.nodes?.[idx];
  if (!n) return;
  const newVal = await showInAppPrompt({
    title: "Rename Category & Sync Everywhere",
    message: `Rename '${n.label}' across forms, stickers & existing records:`,
    defaultValue: n.label,
    confirmText: "Rename & Sync"
  });
  if (!newVal || !newVal.trim() || newVal.trim() === n.label) return;
  const oldVal = n.label;
  n.label = newVal.trim();
  if (stickerCatColors[oldVal]) {
    stickerCatColors[n.label] = stickerCatColors[oldVal];
    delete stickerCatColors[oldVal];
  }
  renderMasterListsUI();
  await saveMasterTaxonomy({ list_type: "categories", from: oldVal, to: n.label });
}

function removeMasterCategory(idx) {
  state.masterTaxonomy?.nodes?.splice(idx, 1);
  renderMasterListsUI();
  saveMasterTaxonomy();
}

function addMasterSubField() {
  const { isRoot, node } = getMasterNodeAtPath();
  if (isRoot || !node) return;
  const label = ($("mt-new-sf-label")?.value || "").trim();
  const type = $("mt-new-sf-type")?.value || "select";
  if (!label) return;
  let key = slugifyFieldKey(label);
  if (/department|section/i.test(label)) key = "department";
  else if (/designation|post/i.test(label)) key = "designation";
  else if (/firm|contractor/i.test(label) && type === "firm_select") key = "firm_id";
  if (!Array.isArray(node.sub_fields)) node.sub_fields = [];
  node.sub_fields.push({ id: `sf_${key}_${Date.now().toString().slice(-4)}`, key, label, type, items: [] });
  if ($("mt-new-sf-label")) $("mt-new-sf-label").value = "";
  renderMasterListsUI();
  saveMasterTaxonomy();
}

function removeMasterSubField(sfIdx) {
  const { node } = getMasterNodeAtPath();
  if (!node?.sub_fields) return;
  node.sub_fields.splice(sfIdx, 1);
  renderMasterListsUI();
  saveMasterTaxonomy();
}

function addMasterSubItem(sfIdx) {
  const { node } = getMasterNodeAtPath();
  const sf = node?.sub_fields?.[sfIdx];
  const inp = $(`mt-add-item-${sfIdx}`);
  const val = (inp?.value || "").trim();
  if (!sf || !val) return;
  if (!Array.isArray(sf.items)) sf.items = [];
  if (sf.items.some((x) => x.label.toLowerCase() === val.toLowerCase())) {
    showToast(`'${val}' already exists.`, "info");
    return;
  }
  sf.items.push({ id: `it_${slugifyFieldKey(val)}_${Date.now().toString().slice(-4)}`, label: val, sub_fields: [] });
  if (inp) inp.value = "";
  renderMasterListsUI();
  saveMasterTaxonomy();
}

async function renameMasterSubItem(sfIdx, itIdx) {
  const { node } = getMasterNodeAtPath();
  const sf = node?.sub_fields?.[sfIdx];
  const it = sf?.items?.[itIdx];
  if (!it) return;
  const newVal = await showInAppPrompt({
    title: "Rename Item & Sync",
    message: `Rename '${it.label}' in ${sf.label}:`,
    defaultValue: it.label,
    confirmText: "Rename & Sync"
  });
  if (!newVal || !newVal.trim() || newVal.trim() === it.label) return;
  const oldVal = it.label;
  it.label = newVal.trim();
  const listType = getMasterListKeyForField(sf.key);
  renderMasterListsUI();
  await saveMasterTaxonomy(listType ? { list_type: listType, from: oldVal, to: it.label } : null);
}

function removeMasterSubItem(sfIdx, itIdx) {
  const { node } = getMasterNodeAtPath();
  const sf = node?.sub_fields?.[sfIdx];
  if (!sf?.items) return;
  sf.items.splice(itIdx, 1);
  renderMasterListsUI();
  saveMasterTaxonomy();
}

function addGlobalVehicleType() {
  const inp = $("mt-add-vehtype");
  const val = (inp?.value || "").trim();
  if (!val) return;
  const tax = state.masterTaxonomy || DEFAULT_MASTER_TAXONOMY_CLIENT;
  if (!Array.isArray(tax.vehicle_types)) tax.vehicle_types = [];
  if (tax.vehicle_types.some((x) => x.toLowerCase() === val.toLowerCase())) {
    showToast(`'${val}' already exists.`, "info");
    return;
  }
  tax.vehicle_types.push(val);
  if (inp) inp.value = "";
  renderMasterListsUI();
  saveMasterTaxonomy();
}

async function renameGlobalVehicleType(idx) {
  const vt = state.masterTaxonomy?.vehicle_types?.[idx];
  if (!vt) return;
  const newVal = await showInAppPrompt({
    title: "Rename Vehicle Type & Sync",
    message: `Rename '${vt}' across all forms and vehicles:`,
    defaultValue: vt,
    confirmText: "Rename & Sync"
  });
  if (!newVal || !newVal.trim() || newVal.trim() === vt) return;
  const oldVal = vt;
  state.masterTaxonomy.vehicle_types[idx] = newVal.trim();
  renderMasterListsUI();
  await saveMasterTaxonomy({ list_type: "vehicle_types", from: oldVal, to: newVal.trim() });
}

function removeGlobalVehicleType(idx) {
  state.masterTaxonomy?.vehicle_types?.splice(idx, 1);
  renderMasterListsUI();
  saveMasterTaxonomy();
}

async function saveMasterTaxonomy(renameObj = null) {
  try {
    const body = { master_taxonomy: state.masterTaxonomy };
    if (renameObj) body.rename = renameObj;
    const res = await apiFetch("/api/admin/master-lists", {
      method: "PUT",
      body: JSON.stringify(body)
    });
    if (res.master_lists) state.masterLists = res.master_lists;
    if (res.master_taxonomy) state.masterTaxonomy = res.master_taxonomy;
    renderMasterListsUI();
    renderCategorySwatches();
    populateSheetInkCategories();
    renderDynamicRegForm();
    loadSelfRegConfig();
    ncrvsStore.emit("masterTaxonomy", state.masterTaxonomy);
    showToast(renameObj ? "Renamed & synced across entire app!" : "Cascading Master Tree saved & synced everywhere!", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function resetMasterTaxonomyDefaults() {
  const ok = await showInAppConfirm({
    title: "Load Railway Depot Defaults?",
    message: "This will reset Categories, Departments, Designations & Vehicle Types to the full Coaching Depot Railway / Contractual / Visitor preset.",
    confirmText: "Load & Save Defaults"
  });
  if (!ok) return;
  state.masterTaxonomy = JSON.parse(JSON.stringify(DEFAULT_MASTER_TAXONOMY_CLIENT));
  masterTreePath = [];
  renderMasterListsUI();
  await saveMasterTaxonomy();
}

function saveMasterLists(renameObj = null) {
  return saveMasterTaxonomy(renameObj);
}
