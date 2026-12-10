const STORAGE_KEY = "triad_admin_sidebar_compact";

function readCompactPreference() {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function applyCompactPreference(compact) {
  globalThis.document?.body?.classList.toggle("admin-sidebar-compact", compact);
  globalThis.document?.querySelectorAll("[data-admin-sidebar-toggle]").forEach((button) => {
    button.setAttribute("aria-pressed", String(compact));
    button.setAttribute("aria-label", compact ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng");
    button.title = compact ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng";
    const label = button.querySelector("span");
    if (label) label.textContent = compact ? "Mở rộng" : "Thu gọn";
  });
}

applyCompactPreference(readCompactPreference());

if (globalThis.MutationObserver && globalThis.document?.body) {
  const observer = new MutationObserver(() => {
    if (!globalThis.document.querySelector("[data-admin-sidebar-toggle]")) return;
    applyCompactPreference(readCompactPreference());
    observer.disconnect();
  });
  observer.observe(globalThis.document.body, { childList: true, subtree: true });
}

globalThis.document?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-admin-sidebar-toggle]");
  if (!button) return;
  const compact = !globalThis.document.body.classList.contains("admin-sidebar-compact");
  applyCompactPreference(compact);
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, String(compact));
  } catch {
    // Keep the preference for the current page when storage is unavailable.
  }
});
