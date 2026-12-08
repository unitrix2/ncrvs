// ==================== CONTRACTOR FIRMS MANAGEMENT ====================
function renderFirmsGrid() {
  const host = $("firms-grid");
  if (!host) return;
  if (!state.firms.length) {
    host.innerHTML = `<div class="muted-sm">No contractor firms added yet. Click "Add Contractor Firm" to create one.</div>`;
    return;
  }
  host.innerHTML = state.firms
    .map((f) => `<div class="cp-role-card">
      <div>
        <div class="cp-role-top">
          <div>
            <strong>${esc(f.firm_name)}</strong>
            <span class="mono">${esc(f.section || "General Section")}</span>
          </div>
          <div class="b-field-actions">
            <button type="button" class="btn-icon" title="Edit Firm" onclick="openFirmModal(${f.id})">&#9998;</button>
            <button type="button" class="btn-icon danger" title="Delete Firm" onclick="deleteFirm(${f.id}, '${esc(f.firm_name)}')">&times;</button>
          </div>
        </div>
        <p class="cp-role-desc" style="margin-top:0.55rem;">Contract: ${esc(f.contract_no || "Not specified")}</p>
      </div>
      <div class="cp-role-foot">
        <span class="muted-sm">${f.user_count || 0} linked user(s)</span>
        <span class="m-badge active">${Number(f.is_active) === 1 ? "Active" : "Inactive"}</span>
      </div>
    </div>`)
    .join("");
}

function openFirmModal(firmId = null) {
  const existing = firmId ? state.firms.find((f) => f.id === firmId) : null;
  $("firm-edit-id").value = existing ? existing.id : "";
  $("firm-modal-title").textContent = existing ? `Edit Firm (${existing.firm_name})` : "Add Contractor Firm";
  $("firm-name-input").value = existing ? existing.firm_name : "";
  $("firm-section-input").value = existing ? existing.section || "" : "";
  $("firm-contract-input").value = existing ? existing.contract_no || "" : "";
  $("firm-modal").classList.remove("hidden");
}

function closeFirmModal() {
  $("firm-modal").classList.add("hidden");
}

async function handleSaveFirm(e) {
  e.preventDefault();
  const editId = $("firm-edit-id").value;
  const body = {
    firm_name: $("firm-name-input").value.trim(),
    section: $("firm-section-input").value.trim(),
    contract_no: $("firm-contract-input").value.trim()
  };
  if (!body.firm_name) return;
  try {
    if (editId) {
      await apiFetch(`/api/admin/firms/${editId}`, { method: "PUT", body: JSON.stringify(body) });
      showToast("Firm updated.", "success");
    } else {
      await apiFetch("/api/admin/firms", { method: "POST", body: JSON.stringify(body) });
      showToast(`Added firm "${body.firm_name}".`, "success");
    }
    closeFirmModal();
    await loadAdminWorkspace();
    await loadSelfRegConfig();
  } catch (err) {
    showToast(err.message, "error");
  }
}

let inAppDialogResolver = null;
function openInAppDialog({ title = "Confirm Action", message = "", confirmLabel = "Confirm", confirmText = "", danger = false, withInput = false, placeholder = "Optional remarks...", defaultValue = "" }) {
  return new Promise((resolve) => {
    inAppDialogResolver = resolve;
    if ($("inapp-dlg-title")) $("inapp-dlg-title").textContent = title;
    if ($("inapp-dlg-msg")) $("inapp-dlg-msg").textContent = message;
    const inpWrap = $("inapp-dlg-input-wrap");
    const inp = $("inapp-dlg-input");
    if (inpWrap) inpWrap.classList.toggle("hidden", !withInput);
    if (inp) {
      inp.value = defaultValue || "";
      inp.placeholder = placeholder;
    }
    const okBtn = $("inapp-dlg-ok-btn");
    if (okBtn) {
      okBtn.textContent = confirmText || confirmLabel;
      okBtn.className = danger ? "btn-secondary rose" : "btn-primary sm-btn";
    }
    $("inapp-dialog-modal")?.classList.remove("hidden");
    if (withInput && inp) setTimeout(() => { inp.focus(); inp.select(); }, 50);
  });
}

function showInAppConfirm({ title = "Confirm", message = "", confirmText = "Confirm", danger = false }) {
  return openInAppDialog({ title, message, confirmLabel: confirmText, danger, withInput: false });
}

function showInAppPrompt({ title = "Enter Value", message = "", defaultValue = "", confirmText = "Save", placeholder = "Enter value..." }) {
  return openInAppDialog({ title, message, confirmLabel: confirmText, withInput: true, defaultValue, placeholder });
}

function submitInAppDialog() {
  const withInput = !$("inapp-dlg-input-wrap")?.classList.contains("hidden");
  const val = withInput ? ($("inapp-dlg-input")?.value || "") : true;
  resolveInAppDialog(val);
}

function resolveInAppDialog(val) {
  $("inapp-dialog-modal")?.classList.add("hidden");
  if (inAppDialogResolver) {
    const fn = inAppDialogResolver;
    inAppDialogResolver = null;
    fn(val);
  }
}

async function deleteFirm(firmId, firmName) {
  const ok = await openInAppDialog({
    title: "Delete Contractor Firm",
    message: `Delete firm "${firmName}"?`,
    confirmLabel: "Delete Firm",
    danger: true
  });
  if (!ok) return;
  try {
    await apiFetch(`/api/admin/firms/${firmId}`, { method: "DELETE" });
    showToast(`Deleted "${firmName}".`, "success");
    await loadAdminWorkspace();
    await loadSelfRegConfig();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function openVehicleModal(userId, fullName) {
  $("veh-modal-user-id").value = userId;
  $("veh-modal-user-lbl").textContent = `Attach additional vehicle to ${fullName}`;
  $("extra-veh-no").value = "";
  $("extra-veh-model").value = "";
  $("extra-veh-dl").value = "";
  clearPhotoField("extra-veh-photo");
  const vtSel = $("extra-veh-type");
  if (vtSel) {
    const vTypes = state.masterTaxonomy?.vehicle_types || state.masterLists?.vehicle_types || ["2W", "4W", "EV", "Commercial"];
    vtSel.innerHTML = vTypes.map((vt) => `<option value="${esc(vt)}">${esc(vt)}</option>`).join("");
    syncCustomSelect(vtSel);
  }
  $("vehicle-modal").classList.remove("hidden");
}

function closeVehicleModal() {
  $("vehicle-modal").classList.add("hidden");
}

async function handleAddExtraVehicle(e) {
  e.preventDefault();
  const userId = $("veh-modal-user-id").value;
  const payload = {
    vehicle_no: $("extra-veh-no").value.trim(),
    vehicle_type: $("extra-veh-type").value,
    vehicle_model: $("extra-veh-model").value.trim(),
    dl_no: $("extra-veh-dl").value.trim(),
    vehicle_photo: $("extra-veh-photo")?.value || ""
  };
  try {
    await apiFetch(`/api/admin/users/${userId}/vehicles`, {
      method: "POST",
      body: JSON.stringify(payload)
    });
    closeVehicleModal();
    showToast(`Added vehicle ${payload.vehicle_no}!`, "success");
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function deleteExtraVehicle(vehId, vehNo) {
  const ok = await openInAppDialog({
    title: "Remove Vehicle",
    message: `Remove vehicle "${vehNo}"?`,
    confirmLabel: "Remove",
    danger: true
  });
  if (!ok) return;
  try {
    await apiFetch(`/api/admin/vehicles/${vehId}`, { method: "DELETE" });
    showToast(`Removed vehicle ${vehNo}.`, "success");
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function toggleUserActive(id, nextState) {
  try {
    await apiFetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: nextState })
    });
    showToast("User status updated.", "success");
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function deleteUser(id, name) {
  const ok = await openInAppDialog({
    title: "Delete User",
    message: `Delete user "${name}" and all associated records?`,
    confirmLabel: "Delete User",
    danger: true
  });
  if (!ok) return;
  try {
    await apiFetch(`/api/admin/users/${id}`, { method: "DELETE" });
    showToast("User deleted.", "success");
    await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}
