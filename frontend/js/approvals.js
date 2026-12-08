// ==================== APPROVALS QUEUE ====================
let approvalsFilter = "PENDING";
let approvalsCache = [];

function setApprovalsFilter(status) {
  approvalsFilter = status;
  document.querySelectorAll("#approvals-filter-pills .role-pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.ap === status);
  });
  renderApprovalsList();
}

async function loadApprovals() {
  try {
    const res = await apiFetch("/api/approvals?status=ALL");
    approvalsCache = res.requests || [];
    const pendingCount = approvalsCache.filter((r) => r.status === "PENDING").length;
    if ($("sb-approvals-pill")) $("sb-approvals-pill").textContent = pendingCount;
    renderApprovalsList();
  } catch (err) {
    // User might not have approval rights
  }
}

function renderApprovalsList() {
  const host = $("approvals-list");
  if (!host) return;
  const filtered = approvalsCache.filter((r) => approvalsFilter === "ALL" || r.status === approvalsFilter);
  if (!filtered.length) {
    host.className = "";
    host.innerHTML = `<div class="glass-panel muted-sm">No ${approvalsFilter === "ALL" ? "" : approvalsFilter.toLowerCase() + " "}registration requests found.</div>`;
    return;
  }

  host.className = "dir-cards-grid";
  host.innerHTML = filtered
    .map((r) => {
      let extra = {};
      try { extra = JSON.parse(r.extra_data_json || "{}"); } catch { extra = {}; }
      const statusCls = r.status === "APPROVED" ? "rider" : r.status === "REJECTED" ? "admin" : "";
      const forwardLabel = r.approver_name
        ? `${r.approver_name}${r.approver_designation ? ` (${r.approver_designation})` : ""}`
        : "Depot Command (Super Admin)";

      const avatarHtml = extra.rider_photo
        ? `<img src="${esc(extra.rider_photo)}" alt="${esc(r.full_name)}" class="u-avatar-img" onclick="openPhotoLightbox('${esc(extra.rider_photo)}', '${esc(r.full_name)} - Rider Photo')" />`
        : esc(r.full_name.charAt(0).toUpperCase());

      const photoStrip = (extra.rider_photo || extra.vehicle_photo)
        ? `<div class="ap-photo-strip">
            ${extra.rider_photo ? `<button type="button" class="ap-photo-chip" onclick="openPhotoLightbox('${esc(extra.rider_photo)}', '${esc(r.full_name)} - Rider Photo')">
              <img src="${esc(extra.rider_photo)}" alt="Rider" /><span>Rider Photo</span>
            </button>` : ""}
            ${extra.vehicle_photo ? `<button type="button" class="ap-photo-chip" onclick="openPhotoLightbox('${esc(extra.vehicle_photo)}', '${esc(r.vehicle_no)} - Vehicle Photo')">
              <img src="${esc(extra.vehicle_photo)}" alt="Vehicle" /><span>Vehicle Photo</span>
            </button>` : ""}
          </div>`
        : "";

      return `<article class="u-card">
        <div>
          <div class="u-card-head">
            <div class="u-card-identity">
              <div class="u-card-avatar">${avatarHtml}</div>
              <div class="u-card-title">
                <h4>${esc(r.full_name)}</h4>
                <span class="mono">${esc(r.request_code)} &bull; ${esc(r.vehicle_no)}</span>
              </div>
            </div>
            <span class="u-role-tag ${statusCls}">${esc(r.status)}</span>
          </div>

          <div class="u-card-meta">
            <div class="u-meta-item" title="Category &amp; Designation">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>
              <span>${esc(extra.category || "Staff")}${r.designation ? ` &bull; ${esc(r.designation)}` : ""}</span>
            </div>
            <div class="u-meta-item" title="Mobile">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
              <span class="mono">${esc(r.mobile || "—")}</span>
            </div>
            <div class="u-meta-item" title="Department / Firm">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/></svg>
              <span>${esc(r.linked_firm_name || r.department || "—")}</span>
            </div>
            <div class="u-meta-item" title="Forwarded To">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              <span>To: ${esc(forwardLabel)}</span>
            </div>
          </div>
          ${photoStrip}
          ${r.remarks ? `<div class="muted-sm" style="padding:0 1.2rem 0.75rem;">Remarks: ${esc(r.remarks)}</div>` : ""}
        </div>

        ${r.status === "PENDING" ? `<div class="u-card-footer" style="grid-template-columns:1fr 1fr;">
          <button type="button" class="u-act-btn perms" onclick="reviewApproval(${r.id}, 'APPROVE')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"/></svg>
            Approve
          </button>
          <button type="button" class="u-act-btn danger" onclick="reviewApproval(${r.id}, 'REJECT')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            Reject
          </button>
        </div>` : ""}
      </article>`;
    })
    .join("");
}

async function reviewApproval(reqId, action) {
  let remarks = "";
  if (action === "REJECT") {
    const res = await openInAppDialog({
      title: "Reject Registration Request",
      message: "Enter an optional reason for rejection:",
      confirmLabel: "Reject Request",
      danger: true,
      withInput: true,
      placeholder: "e.g. Unclear vehicle photo or invalid details"
    });
    if (res === null) return;
    remarks = res;
  }
  try {
    await apiFetch(`/api/approvals/${reqId}/review`, {
      method: "POST",
      body: JSON.stringify({ action, remarks })
    });
    showToast(action === "APPROVE" ? "Request approved & user activated!" : "Request rejected.", "success");
    await loadApprovals();
    if (state.user?.role === "SUPER_ADMIN") await loadAdminWorkspace();
  } catch (err) {
    showToast(err.message, "error");
  }
}
