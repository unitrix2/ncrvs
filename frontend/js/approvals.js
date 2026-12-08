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

function updateApprovalsFilterCounts() {
  const counts = {
    PENDING: approvalsCache.filter((r) => r.status === "PENDING").length,
    APPROVED: approvalsCache.filter((r) => r.status === "APPROVED").length,
    REJECTED: approvalsCache.filter((r) => r.status === "REJECTED").length,
    ALL: approvalsCache.length
  };
  document.querySelectorAll("#approvals-filter-pills .role-pill").forEach((btn) => {
    const key = btn.dataset.ap;
    const labelMap = { PENDING: "Pending", APPROVED: "Approved", REJECTED: "Rejected", ALL: "All Requests" };
    if (key && labelMap[key]) {
      btn.innerHTML = `<span>${labelMap[key]}</span><span class="pill-cnt">${counts[key] ?? 0}</span>`;
    }
  });
}

function renderApprovalsList() {
  updateApprovalsFilterCounts();
  const host = $("approvals-list");
  if (!host) return;
  const filtered = approvalsCache.filter((r) => approvalsFilter === "ALL" || r.status === approvalsFilter);
  if (!filtered.length) {
    host.className = "";
    host.innerHTML = `<div class="glass-panel ap-empty-state">
      <div class="ap-empty-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 12l2 2 4-4"/><path d="M21 12c0 4.97-4.03 9-9 9s-9-4.03-9-9 4.03-9 9-9 9 4.03 9 9z"/></svg>
      </div>
      <h4>No ${approvalsFilter === "ALL" ? "" : approvalsFilter.toLowerCase() + " "}requests</h4>
      <p class="muted-sm">Incoming vehicle pass &amp; self-registration requests will appear here.</p>
    </div>`;
    return;
  }

  host.className = "dir-cards-grid";
  host.innerHTML = filtered
    .map((r) => {
      let extra = {};
      try { extra = JSON.parse(r.extra_data_json || "{}"); } catch { extra = {}; }
      const statusKey = (r.status || "PENDING").toUpperCase();
      const statusCls = statusKey === "APPROVED" ? "rider" : statusKey === "REJECTED" ? "danger" : "admin";
      const statusIcon = statusKey === "APPROVED"
        ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`
        : statusKey === "REJECTED"
          ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`
          : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>`;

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

      return `<article class="u-card ap-card ${statusCls}">
        <div class="u-card-body">
          <div class="u-card-head">
            <div class="u-card-identity">
              <div class="u-card-avatar ${statusCls}">${avatarHtml}</div>
              <div class="u-card-title">
                <h4>${esc(r.full_name)}</h4>
                <div class="ap-sub-badges">
                  <span class="ap-req-code mono">${esc(r.request_code)}</span>
                  ${r.vehicle_no ? `<span class="ap-veh-badge mono">${esc(r.vehicle_no)}</span>` : ""}
                </div>
              </div>
            </div>
            <span class="ap-status-pill ${statusCls}">${statusIcon}<span>${esc(statusKey)}</span></span>
          </div>

          <div class="u-card-meta">
            <div class="u-meta-tile" title="Category &amp; Designation">
              <div class="u-meta-k">Category / Role</div>
              <div class="u-meta-v">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>
                <span>${esc(extra.category || (r.linked_firm_name ? "Contractual Staff" : "Railway Staff"))}${r.designation ? ` &bull; ${esc(r.designation)}` : ""}</span>
              </div>
            </div>
            <div class="u-meta-tile" title="Mobile Number">
              <div class="u-meta-k">Mobile</div>
              <div class="u-meta-v">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                <span class="mono">${esc(r.mobile || "—")}</span>
              </div>
            </div>
            <div class="u-meta-tile" title="Department / Contractor Firm">
              <div class="u-meta-k">Dept / Firm</div>
              <div class="u-meta-v">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/></svg>
                <span>${esc(r.linked_firm_name || r.department || "—")}</span>
              </div>
            </div>
            <div class="u-meta-tile" title="Forwarded To">
              <div class="u-meta-k">Approver</div>
              <div class="u-meta-v">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                <span>${esc(forwardLabel)}</span>
              </div>
            </div>
          </div>

          ${photoStrip}
          ${r.remarks ? `<div class="ap-remarks-box"><strong>Remarks:</strong> ${esc(r.remarks)}</div>` : ""}
        </div>

        ${statusKey === "PENDING" ? `<div class="u-card-footer">
          <button type="button" class="u-act-btn perms" onclick="reviewApproval(${r.id}, 'APPROVE')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"/></svg>
            <span>Approve &amp; Activate</span>
          </button>
          <button type="button" class="u-act-btn danger" onclick="reviewApproval(${r.id}, 'REJECT')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            <span>Reject</span>
          </button>
        </div>` : `<div class="ap-card-outcome ${statusCls}">
          ${statusIcon}
          <span>${statusKey === "APPROVED" ? "Approved &amp; active in Directory" : "Request rejected"}</span>
        </div>`}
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
