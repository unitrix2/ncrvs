// ==================== DASHBOARD CORE ====================
function renderTopbarProfile(user) {
  if (!user) return;
  const name = user.full_name || user.username || "User";
  const initial = name.charAt(0).toUpperCase();
  const roleClass = user.role === "SUPER_ADMIN" || user.role === "ADMIN" || user.role === "SUPERVISOR"
    ? "admin"
    : user.role === "GUARD" ? "guard" : "rider";
  const roleLabel = getFriendlyRoleName(user.role, user.role_name);

  const avatarEl = $("topbar-avatar");
  if (avatarEl) {
    avatarEl.className = `pt-avatar ${roleClass}`;
    avatarEl.innerHTML = user.rider_photo
      ? `<img src="${esc(user.rider_photo)}" alt="${esc(name)}" />`
      : esc(initial);
  }

  const sbAvatar = $("dash-avatar");
  if (sbAvatar) {
    sbAvatar.innerHTML = user.rider_photo
      ? `<img src="${esc(user.rider_photo)}" alt="${esc(name)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;" />`
      : esc(initial);
  }

  const pop = $("profile-popover");
  if (!pop) return;
  const vehicles = Array.isArray(user.vehicles) ? user.vehicles : [];
  const vehHtml = vehicles.length
    ? vehicles.map((v) => `<span class="pp-veh-chip mono"><strong>${esc(v.vehicle_no)}</strong><small>${esc(v.vehicle_type || "2W")}</small></span>`).join("")
    : `<span class="muted-sm">No vehicle linked</span>`;
  const desigDept = [user.designation, user.department].filter(Boolean).join(" · ") || "Coaching Depot Kanpur";

  pop.innerHTML = `
    <div class="pp-header ${roleClass}">
      <div class="pp-avatar-lg ${roleClass}">
        ${user.rider_photo ? `<img src="${esc(user.rider_photo)}" alt="${esc(name)}" />` : esc(initial)}
      </div>
      <div class="pp-identity">
        <h4>${esc(name)}</h4>
        <span class="mono">@${esc(user.username)}</span>
        <div class="pp-badges">
          <span class="u-role-tag ${roleClass}">${esc(roleLabel)}</span>
          ${user.category ? `<span class="pp-cat-tag">${esc(user.category)}</span>` : ""}
        </div>
      </div>
    </div>
    <div class="pp-details">
      <div class="pp-row">
        <span class="pp-k">Designation &amp; Dept</span>
        <span class="pp-v">${esc(desigDept)}</span>
      </div>
      <div class="pp-row">
        <span class="pp-k">Registered Vehicles</span>
        <div class="pp-veh-list">${vehHtml}</div>
      </div>
    </div>
    <div class="pp-footer">
      ${vehicles.length ? `<button type="button" class="pp-btn pass" onclick="closeProfilePopover(); openQrPassModal(${user.id});">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
        <span>My QR Pass</span>
      </button>` : ""}
      <button type="button" class="pp-btn logout" onclick="closeProfilePopover(); handleLogout();">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
        <span>Sign Out</span>
      </button>
    </div>
  `;
}

function toggleProfilePopover(e) {
  if (e) e.stopPropagation();
  const pop = $("profile-popover");
  const btn = $("topbar-profile-btn");
  if (!pop) return;
  const willOpen = pop.classList.contains("hidden");
  pop.classList.toggle("hidden", !willOpen);
  if (btn) btn.setAttribute("aria-expanded", willOpen ? "true" : "false");
}

function closeProfilePopover() {
  const pop = $("profile-popover");
  const btn = $("topbar-profile-btn");
  if (pop) pop.classList.add("hidden");
  if (btn) btn.setAttribute("aria-expanded", "false");
}

document.addEventListener("click", (e) => {
  const wrap = $("profile-menu-wrap");
  if (wrap && !wrap.contains(e.target)) closeProfilePopover();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeProfilePopover();
});

function showDashboard(user) {
  state.user = user;
  $("auth-view").classList.add("hidden");
  $("app-view").classList.remove("hidden");

  const name = user.full_name || user.username;
  $("dash-name").textContent = name;
  $("welcome-user").textContent = name;
  if ($("gate-welcome-user")) $("gate-welcome-user").textContent = name;
  if ($("gate-welcome-badge")) $("gate-welcome-badge").textContent = `${getFriendlyRoleName(user.role, user.role_name).toUpperCase()} GATE CONSOLE`;
  $("dash-role").textContent = getFriendlyRoleName(user.role, user.role_name);
  renderTopbarProfile(user);

  const perms = user.permissions || {};
  const isSuper = user.role === "SUPER_ADMIN" || !!perms.all;
  const hasExplicitPerms = Object.entries(perms).some(([k, v]) => k !== "default_tab" && typeof v === "boolean");
  const canOverview = isSuper || !!perms.view_overview;
  const canApprove = isSuper || !!perms.approve_requests || !!perms.approvals || (!hasExplicitPerms && user.role === "SUPERVISOR");
  const canReg = isSuper || !!perms.register_users;
  const canUsers = isSuper || !!perms.users_directory || !!perms.edit_users || !!perms.register_users;
  const canBuilder = isSuper || !!perms.manage_roles_fields || !!perms.manage_permissions;
  const canGateLogs = isSuper || (perms.view_gate_logs !== false && (!!perms.view_gate_logs || !!perms.view_logs_reports || user.role === "GUARD" || (!hasExplicitPerms && user.role === "SUPERVISOR")));
  const canGateControl = isSuper || !!perms.gate_scan || (!hasExplicitPerms && (user.role === "GUARD" || user.role === "SUPERVISOR"));
  const canStickers = isSuper || !!perms.print_stickers;
  const canAuditLogs = isSuper || !!perms.view_audit_logs;
  const canReports = canGateLogs || canAuditLogs;
  const canRiderScan = isSuper || (perms.rider_self_scan !== false);
  const canExitPasses = isSuper || perms.exit_passes !== false;

  const setTabVis = (tab, show) => {
    const btn = document.querySelector(`.sb-item[data-tab="${tab}"]`);
    if (btn) btn.classList.toggle("hidden", !show);
  };
  setTabVis("overview", canOverview);
  setTabVis("registration", canReg);
  setTabVis("approvals", canApprove);
  setTabVis("users", canUsers);
  setTabVis("reports", canReports);
  setTabVis("rider-scan", canRiderScan);
  setTabVis("gate", canGateControl);
  setTabVis("exit-passes", canExitPasses);
  setTabVis("stickers", canStickers);
  setTabVis("builder", canBuilder);
  applySidebarNavOrder(perms.nav_order);

  $("rider-switch-gate-btn")?.classList.toggle("hidden", !canGateControl);
  $("gate-switch-self-btn")?.classList.toggle("hidden", !canRiderScan);

  const auditBtn = document.querySelector('.cp-tab[data-rep="audit"]');
  if (auditBtn) auditBtn.classList.toggle("hidden", !canAuditLogs);
  const gateBtn = document.querySelector('.cp-tab[data-rep="gate"]');
  if (gateBtn) gateBtn.classList.toggle("hidden", !canGateLogs);
  const savedRep = localStorage.getItem("ncrvs_active_rep_tab");
  if (!canGateLogs && canAuditLogs) activeReportTab = "audit";
  else if (savedRep && ["gate", "directory", "individual", "approvals", "audit"].includes(savedRep)) {
    activeReportTab = (savedRep === "audit" && !canAuditLogs) ? "gate" : savedRep;
  } else {
    activeReportTab = "gate";
  }

  const savedCp = localStorage.getItem("ncrvs_active_cp_tab");
  if (savedCp && ["roles", "fields", "permissions", "selfreg", "firms", "masterlists", "export", "gatepolicy"].includes(savedCp)) {
    switchControlPanelTab(savedCp);
  }
  const savedStk = localStorage.getItem("ncrvs_active_stk_tab");
  if (savedStk && ["thermal", "sheet", "posters"].includes(savedStk)) {
    switchStickerStudioMode(savedStk);
  }

  const savedTab = localStorage.getItem("ncrvs_active_tab");
  const savedBtn = savedTab ? document.querySelector(`.sb-item[data-tab="${savedTab}"]`) : null;
  const savedScrollY = Number(sessionStorage.getItem("ncrvs_scroll_y") || 0);

  const bootJobs = [loadMasterLists()];
  if (isSuper) bootJobs.push(loadAdminWorkspace());
  if (canApprove) bootJobs.push(loadApprovals());
  if (canReports) bootJobs.push(loadReportExportSettings());
  if (canGateControl) bootJobs.push(loadGateDashboard());

  const defaultTab = perms.default_tab || (user.role === "GUARD" ? "gate" : "rider-scan");
  if (savedTab && savedBtn && !savedBtn.classList.contains("hidden")) {
    switchDashTab(savedTab);
  } else if (defaultTab) {
    const defBtn = document.querySelector(`.sb-item[data-tab="${defaultTab}"]`);
    if (defBtn && !defBtn.classList.contains("hidden")) switchDashTab(defaultTab);
    else {
      const firstVis = document.querySelector(".sb-item[data-tab]:not(.hidden)");
      if (firstVis?.dataset?.tab) switchDashTab(firstVis.dataset.tab);
    }
  } else {
    const firstVis = document.querySelector(".sb-item[data-tab]:not(.hidden)");
    if (firstVis?.dataset?.tab) switchDashTab(firstVis.dataset.tab);
  }

  if (savedScrollY > 0) {
    Promise.allSettled(bootJobs).then(() => {
      setTimeout(() => window.scrollTo({ top: savedScrollY, behavior: "instant" }), 120);
    });
  }

  if (user.must_change_password) {
    $("fp-new-pass").value = "";
    $("fp-confirm-pass").value = "";
    $("fp-error").classList.add("hidden");
    $("force-pass-modal").classList.remove("hidden");
  }
}

async function handleForceChangePassword(e) {
  e.preventDefault();
  const errEl = $("fp-error");
  errEl.classList.add("hidden");
  const p1 = $("fp-new-pass").value.trim();
  const p2 = $("fp-confirm-pass").value.trim();
  if (p1.length < 4) {
    errEl.textContent = "Password must be at least 4 characters.";
    errEl.classList.remove("hidden");
    return;
  }
  if (p1 !== p2) {
    errEl.textContent = "Passwords do not match.";
    errEl.classList.remove("hidden");
    return;
  }
  try {
    await apiFetch("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ new_password: p1 })
    });
    state.user.must_change_password = false;
    $("force-pass-modal").classList.add("hidden");
    showToast("Password updated! Welcome to NCRVS.", "success");
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  }
}

function showAuth() {
  state.user = null;
  $("app-view").classList.add("hidden");
  $("auth-view").classList.remove("hidden");
}

function toggleSidebar() {
  const layout = $("app-layout");
  if (!layout) return;
  const collapsed = layout.classList.toggle("collapsed");
  localStorage.setItem("ncrvs_sidebar_collapsed", collapsed ? "1" : "0");
}

function toggleMobileSidebar(open) {
  const sb = $("sidebar");
  const bd = $("sidebar-backdrop");
  if (!sb || !bd) return;
  sb.classList.toggle("mobile-open", open);
  bd.classList.toggle("hidden", !open);
}

function switchDashTab(tabName) {
  localStorage.setItem("ncrvs_active_tab", tabName);
  document.querySelectorAll(".sb-item[data-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  const titles = {
    overview: "Overview",
    registration: "User Registration",
    approvals: "Self-Registration Approvals",
    users: "Users & Directory",
    reports: "Reports & Logs",
    "rider-scan": "My Pass & Gate Self-Scan",
    gate: "Gate Control & QR Scanner",
    "exit-passes": "Gate Exit Permissions",
    stickers: "QR Sticker Print Studio",
    builder: "Control Panel"
  };
  if ($("page-title")) $("page-title").textContent = titles[tabName] || "NCRVS";
  toggleMobileSidebar(false);

  ["overview", "registration", "approvals", "users", "reports", "rider-scan", "gate", "exit-passes", "stickers", "builder"].forEach((t) => {
    const el = $(`tab-${t}`);
    if (el) el.classList.toggle("hidden", t !== tabName);
  });
  if (tabName !== "gate") stopGateQrScanner();
  if (tabName !== "rider-scan") stopRiderQrScanner();
  if (tabName === "registration") {
    renderRolePills();
    renderDynamicRegForm();
  } else if (tabName === "approvals") {
    loadApprovals();
  } else if (tabName === "users") {
    renderUsersRoleFilterPills();
    renderUsersList();
  } else if (tabName === "reports") {
    switchReportTab(activeReportTab);
    loadCurrentReport();
  } else if (tabName === "rider-scan") {
    loadRiderSelfDashboard();
  } else if (tabName === "gate") {
    loadGateDashboard();
  } else if (tabName === "exit-passes") {
    loadExitPasses();
  } else if (tabName === "stickers") {
    loadStickersStudio();
  } else if (tabName === "builder") {
    renderBuilderRolesGrid();
    renderBuilderRoles();
    renderBuilderFields();
    renderPermRoles();
    renderRolePermsGrid();
    renderFirmsGrid();
  }
}

function switchControlPanelTab(cpTab) {
  localStorage.setItem("ncrvs_active_cp_tab", cpTab);
  document.querySelectorAll(".cp-tab[data-cp]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.cp === cpTab);
  });
  ["roles", "fields", "permissions", "selfreg", "firms", "masterlists", "export", "gatepolicy"].forEach((t) => {
    const el = $(`cp-pane-${t}`);
    if (el) el.classList.toggle("hidden", t !== cpTab);
  });
  if (cpTab === "permissions") {
    renderPermRoles();
    renderRolePermsGrid();
  } else if (cpTab === "selfreg") {
    loadSelfRegAdminSettings();
  } else if (cpTab === "firms") {
    renderFirmsGrid();
  } else if (cpTab === "masterlists") {
    renderMasterListsUI();
  } else if (cpTab === "export") {
    loadExportAdminSettings();
  } else if (cpTab === "gatepolicy") {
    loadGatePolicyAdminSettings();
  }
}

function openSelfRegFieldBuilder() {
  state.activeBuilderRole = "SELF_REG";
  switchControlPanelTab("fields");
  renderBuilderRoles();
  loadFieldsForRole("SELF_REG");
}

async function loadSelfRegAdminSettings() {
  try {
    const res = await apiFetch("/api/admin/settings");
    const s = res.settings || {};
    if ($("cp-sr-enabled")) $("cp-sr-enabled").checked = s.self_reg_enabled !== "0";
    if ($("cp-sr-supervisor")) $("cp-sr-supervisor").checked = s.self_reg_show_supervisor !== "0";
    if ($("cp-sr-title")) $("cp-sr-title").value = s.self_reg_title || "Register Vehicle";
    if ($("cp-sr-subtitle")) $("cp-sr-subtitle").value = s.self_reg_subtitle || "";
    if ($("cp-sr-admin-mode")) {
      $("cp-sr-admin-mode").value = s.self_reg_approver_admin_mode || "none";
      syncCustomSelect($("cp-sr-admin-mode"));
    }
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function handleSaveSelfRegSettings(e) {
  e.preventDefault();
  const payload = {
    self_reg_enabled: $("cp-sr-enabled").checked ? "1" : "0",
    self_reg_show_supervisor: $("cp-sr-supervisor").checked ? "1" : "0",
    self_reg_title: $("cp-sr-title").value.trim() || "Register Vehicle",
    self_reg_subtitle: $("cp-sr-subtitle").value.trim(),
    self_reg_approver_admin_mode: $("cp-sr-admin-mode")?.value || "none"
  };
  try {
    await apiFetch("/api/admin/settings", {
      method: "PUT",
      body: JSON.stringify(payload)
    });
    showToast("Self-Registration settings saved!", "success");
    await loadSelfRegConfig();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function openBuilderForCurrentRole() {
  state.activeBuilderRole = state.roles.some((r) => r.role_key === "RIDER") ? "RIDER" : state.activeRegRole;
  switchDashTab("builder");
  switchControlPanelTab("fields");
  loadFieldsForRole(state.activeBuilderRole);
}

async function loadAdminWorkspace() {
  if (state.user?.role !== "SUPER_ADMIN") return;
  try {
    const [rolesRes, usersRes, firmsRes] = await Promise.all([
      apiFetch("/api/admin/roles"),
      apiFetch("/api/admin/users"),
      apiFetch("/api/admin/firms")
    ]);
    state.roles = rolesRes.roles || [];
    state.users = usersRes.users || [];
    state.firms = firmsRes.firms || [];
    renderTopbarProfile(state.user);

    const nonAdminRoles = state.roles.filter((r) => r.role_key !== "SUPER_ADMIN");
    const defaultRoleKey = nonAdminRoles.some((r) => r.role_key === "RIDER") ? "RIDER" : (nonAdminRoles[0]?.role_key || "RIDER");
    if (nonAdminRoles.length && !nonAdminRoles.some((r) => r.role_key === state.activeRegRole)) {
      state.activeRegRole = defaultRoleKey;
    }
    if (nonAdminRoles.length && !nonAdminRoles.some((r) => r.role_key === state.activeBuilderRole)) {
      state.activeBuilderRole = defaultRoleKey;
    }

    $("stat-roles-count").textContent = nonAdminRoles.length;
    $("stat-users-count").textContent = state.users.length;
    if ($("sb-roles-pill")) $("sb-roles-pill").textContent = nonAdminRoles.length;
    if ($("sb-users-pill")) $("sb-users-pill").textContent = state.users.length;

    await Promise.all([
      loadFieldsForRole("RIDER"),
      state.activeRegRole !== "RIDER" ? loadFieldsForRole(state.activeRegRole) : Promise.resolve(),
      loadFieldsForRole("SELF_REG"),
      state.activeBuilderRole !== "RIDER" && state.activeBuilderRole !== state.activeRegRole && state.activeBuilderRole !== "SELF_REG"
        ? loadFieldsForRole(state.activeBuilderRole)
        : Promise.resolve()
    ]);

    renderRolePills();
    renderDynamicRegForm();
    renderUsersRoleFilterPills();
    renderUsersList();
    renderBuilderRolesGrid();
    renderBuilderRoles();
    renderBuilderFields();
    renderPermRoles();
    renderRolePermsGrid();
    renderFirmsGrid();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function loadFieldsForRole(roleKey) {
  if (!roleKey) return;
  const res = await apiFetch(`/api/admin/roles/${encodeURIComponent(roleKey)}/fields`);
  state.fieldsByRole[roleKey] = res.fields || [];
  if (roleKey === "RIDER" || roleKey === state.activeRegRole) renderDynamicRegForm();
  if (roleKey === state.activeBuilderRole) renderBuilderFields();
}
