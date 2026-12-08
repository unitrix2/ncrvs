// NCRVS Application Bootstrapper & Global Window Exports
async function init() {
  if (localStorage.getItem("ncrvs_sidebar_collapsed") === "1" && $("app-layout")) {
    $("app-layout").classList.add("collapsed");
  }
  enhanceAllSelects(document);
  checkApiHealth();

  const passParam = new URLSearchParams(window.location.search).get("pass");
  if (passParam) {
    await loadPublicDigitalPass(passParam);
    return;
  }

  loadSelfRegConfig();

  const token = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
  if (token) {
    try {
      const data = await apiFetch("/api/auth/me");
      showDashboard(data.user);
      return;
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
    }
  }
  showAuth();
}


  Object.assign(window, {
  setAuthMode,
  togglePassword,
  toggleStatusDrawer,
  handleSignIn,
  handleSignUp,
  handleCheckStatus,
  handleLogout,
  switchDashTab,
  switchControlPanelTab,
  toggleSidebar,
  toggleMobileSidebar,
  openBuilderForCurrentRole,
  openRoleFieldsFromGrid,
  selectRegRole,
  renderDynamicRegForm,
  handleAadhaarLive,
  handleCreateUser,
  renderUsersList,
  toggleUserActive,
  deleteUser,
  selectBuilderRole,
  setBuilderMatrixFilter,
  toggleMatrixFieldForm,
  moveField,
  quickToggleField,
  deleteField,
  openRoleModal,
  closeRoleModal,
  handleSaveRole,
  deleteRole,
  toggleOptionsInput,
  openFieldModal,
  closeFieldModal,
  handleSaveField,
  openCameraModal,
  openPhotoLightbox,
  openUserPhotoLightbox,
  closePhotoLightbox,
  closeCameraModal,
  toggleCameraFlash,
  switchCameraFacing,
  captureCameraPhoto,
  handlePhotoFileSelect,
  clearPhotoField,
  openPromoteModal,
  closePromoteModal,
  handlePromoteUser,
  onModalCategoryChange,
  openVehicleModal,
  closeVehicleModal,
  handleAddExtraVehicle,
  deleteExtraVehicle,
  toggleShowPass,
  openEditUserModal,
  closeEditUserModal,
  deleteUserFromModal,
  handleSaveEditUser,
  selectPermRole,
  saveRolePermissions,
  moveNavOrderItem,
  openUserPermsModal,
  closeUserPermsModal,
  handleSaveUserPerms,
  setUsersRoleFilter,
  setUsersViewMode,
  addConditionRuleRow,
  openSelfRegFieldBuilder,
  handleSaveSelfRegSettings,
  openFirmModal,
  closeFirmModal,
  handleSaveFirm,
  deleteFirm,
  setApprovalsFilter,
  loadApprovals,
  reviewApproval,
  handleForceChangePassword,
  switchReportTab,
  openIndividualDossier,
  loadCurrentReport,
  renderCurrentReport,
  clearReportFilters,
  exportStyledExcel,
  exportAllReportsWorkbook,
  toggleAllExportFields,
  openQrPassModal,
  closeQrPassModal,
  downloadQrPassPng,
  loadGateDashboard,
  toggleGateQrScanner,
  toggleGateTorch,
  scanGateQrFromFile,
  handleManualGateLookup,
  submitGateScan,
  quickGateExit,
  openDynamicGateQrModal,
  closeDynamicGateQrModal,
  fetchAndRenderDynamicGateQr,
  toggleDynGateFullscreen,
  verifyRiderSelfScan,
  loadRiderSelfDashboard,
  onRiderVehicleChange,
  setRiderScanAction,
  refreshRiderGps,
  openMyDigitalPass,
  toggleRiderQrScanner,
  toggleRiderTorch,
  scanRiderQrFromFile,
  loadGatePolicyAdminSettings,
  rotateGateQrSecret,
  fillCurrentGpsForGate,
  handleSaveGatePolicy,
  loadMasterLists,
  renderMasterListsUI,
  drillMasterNode,
  addMasterCategory,
  renameMasterCategory,
  removeMasterCategory,
  addMasterSubField,
  removeMasterSubField,
  addMasterSubItem,
  renameMasterSubItem,
  removeMasterSubItem,
  addGlobalVehicleType,
  renameGlobalVehicleType,
  removeGlobalVehicleType,
  saveMasterTaxonomy,
  resetMasterTaxonomyDefaults,
  saveMasterLists,
  loadStickersStudio,
  switchStickerStudioMode,
  setStickerColorMode,
  toggleCatColorEditor,
  updateCatColor,
  updateCatColorText,
  toggleMarginMode,
  onSheetSizeChange,
  saveStickerPolicy,
  applyStickerSizePreset,
  onStickerDimInput,
  onSlipModeChange,
  toggleStyleCustomizer,
  toggleStkAccordion,
  updateDigitalPassCountBadge,
  toggleAllDigitalPassFields,
  closePublicPassView,
  applyStickerStylePreset,
  selectStyleTarget,
  patchActiveStyle,
  stepActiveFontSize,
  stepActiveGap,
  stepQrGap,
  stepBorderProp,
  selectStickerLayoutCard,
  stepStickerPreview,
  stepSheetPreview,
  syncSheetInkEditor,
  applySheetInkChange,
  applySheetInkText,
  zoomPhotoLightbox,
  resetPhotoLightboxZoom,
  togglePhotoLightboxZoom,
  downloadLightboxPhoto,
  exportPhotosZip,
  toggleActiveStyleBool,
  resetActiveStyleElement,
  patchQrStyle,
  stepQrSize,
  renderStickerVehiclePicker,
  toggleStickerVehicle,
  selectAllStickers,
  selectStickersByCategory,
  updateStickerPreview,
  downloadSingleSticker,
  printStickers,
  downloadBulkZip,
  renderBigSheetPreview,
  downloadSheetExport,
  printBigSheet,
  renderGatePosterPreview,
  downloadGatePosterPng,
  printGatePoster,
  updateExportPreview,
  handleSaveExportSettings,
  resolveInAppDialog,
  submitInAppDialog,
  showInAppConfirm,
  showInAppPrompt,
  toggleTheme
});

let scrollSaveTimer = null;
window.addEventListener("scroll", () => {
  clearTimeout(scrollSaveTimer);
  scrollSaveTimer = setTimeout(() => {
    if (!$("app-view")?.classList.contains("hidden")) {
      sessionStorage.setItem("ncrvs_scroll_y", String(Math.round(window.scrollY)));
    }
  }, 150);
}, { passive: true });

document.addEventListener("DOMContentLoaded", init);
