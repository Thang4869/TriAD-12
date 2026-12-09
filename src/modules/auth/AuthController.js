import { authService } from "./AuthService.js";
import { ApiError } from "../../shared/services/api.service.js";
import { eventBus } from "../../core/services/EventBus.js";
import { EVENTS } from "../../shared/constants/Events.js";

/**
 * Điều khiển modal đăng nhập/đăng ký (pages/auth-modal.html).
 * Sau khi đăng nhập thành công, phát EVENTS.AUTH_LOGIN và gọi lại
 * callback `_pendingAction` (nếu có) — dùng khi CartController/CheckoutController
 * mở modal này để "yêu cầu đăng nhập trước khi thao tác".
 */
export class AuthController {
  constructor() {
    this.mode = "login"; // "login" | "register"
    this._pendingAction = null;
    this._preAuthToken = null;
    this._oauthTOTP = false;
    this._totpRetryReady = false;
    this.setupEventListeners();
    this.updateHeaderUI();
    this._handleOAuthCallback();

    eventBus.on(EVENTS.AUTH_LOGIN, () => this.updateHeaderUI());
    eventBus.on(EVENTS.AUTH_LOGOUT, () => this.updateHeaderUI());
    eventBus.on(EVENTS.AUTH_EXPIRED, () => authService.expireSession());
  }

  setupEventListeners() {
    document.getElementById("account-btn")?.addEventListener("click", () => {
      if (!authService.isAuthenticated) {
        this.open("login");
        return;
      }
      this.toggleAccountMenu();
    });

    document
      .getElementById("account-logout-btn")
      ?.addEventListener("click", () => this.handleLogout());

    document
      .getElementById("account-profile-link")
      ?.addEventListener("click", () => this.closeAccountMenu());

    document
      .getElementById("account-orders-link")
      ?.addEventListener("click", () => this.closeAccountMenu());

    document
      .getElementById("account-admin-link")
      ?.addEventListener("click", () => this.closeAccountMenu());

    document.addEventListener("click", (event) => {
      const menu = document.getElementById("account-menu");
      const button = document.getElementById("account-btn");
      if (
        menu &&
        !menu.contains(event.target) &&
        !button?.contains(event.target)
      ) {
        this.closeAccountMenu();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.closeAccountMenu();
    });

    document
      .getElementById("close-auth-btn")
      ?.addEventListener("click", () => this.close());

    document
      .getElementById("auth-switch-mode")
      ?.addEventListener("click", (e) => {
        e.preventDefault();
        this.setMode(this.mode === "login" ? "register" : "login");
      });

    document.getElementById("auth-form")?.addEventListener("submit", (e) => {
      this.handleSubmit(e);
    });

    document
      .getElementById("auth-google-btn")
      ?.addEventListener("click", () => {
        this.startOAuth("google");
      });
    document
      .getElementById("auth-google-register-btn")
      ?.addEventListener("click", () => {
        this.startOAuth("google");
      });
    document
      .getElementById("auth-facebook-btn")
      ?.addEventListener("click", () => {
        this.startOAuth("facebook");
      });

    document
      .getElementById("auth-totp-form")
      ?.addEventListener("submit", (e) => {
        this.handleTOTPSubmit(e);
      });

    document.getElementById("auth-totp-back")?.addEventListener("click", () => {
      this._resetTOTPChallenge();
      this._clearError();
    });
    document
      .getElementById("auth-totp-clear")
      ?.addEventListener("click", () => {
        const input = document.getElementById("auth-totp-code");
        if (!input) return;
        input.value = "";
        this._totpRetryReady = false;
        this._syncTotpCells();
        this._clearError();
        input.focus();
      });

    const totpInput = document.getElementById("auth-totp-code");
    totpInput?.addEventListener("input", (event) => {
      const normalized = totpInput.value.replace(/\D/g, "");
      if (this._totpRetryReady && normalized.length > 6) {
        const typedDigit = String(event.data || "")
          .replace(/\D/g, "")
          .slice(-1);
        totpInput.value = typedDigit || normalized.slice(-1);
        this._totpRetryReady = false;
      } else {
        totpInput.value = normalized.slice(0, 6);
      }
      this._syncTotpCells();
    });

    document
      .getElementById("mobile-account-btn")
      ?.addEventListener("click", () => {
        document.getElementById("account-btn")?.click();
      });
  }

  /** Mở modal. `onSuccess` (tuỳ chọn) được gọi lại ngay sau khi đăng nhập xong. */
  open(mode = "login", onSuccess = null) {
    this._pendingAction = onSuccess;
    this.setMode(mode);

    const modal = document.getElementById("auth-modal");
    if (!modal) return;
    const content = modal.querySelector(".bg-white");
    modal.classList.remove("hidden");
    requestAnimationFrame(() => {
      modal.classList.remove("opacity-0");
      content?.classList.remove("scale-95");
    });
    document.body.style.overflow = "hidden";
  }

  close() {
    const modal = document.getElementById("auth-modal");
    if (!modal) return;
    const content = modal.querySelector(".bg-white");
    modal.classList.add("opacity-0");
    content?.classList.add("scale-95");
    setTimeout(() => modal.classList.add("hidden"), 300);
    document.body.style.overflow = "";
    this._resetTOTPChallenge();
    this._clearError();
  }

  setMode(mode) {
    this.mode = mode;
    const title = document.getElementById("auth-modal-title");
    const registerFields = document.getElementById("auth-register-fields");
    const submitBtn = document.getElementById("auth-submit-btn");
    const passwordInput = document.getElementById("auth-password");
    const switchText = document.getElementById("auth-switch-text");
    const switchLink = document.getElementById("auth-switch-mode");

    if (mode === "register") {
      if (title) title.textContent = "Tạo tài khoản";
      registerFields?.classList.remove("hidden");
      if (submitBtn) submitBtn.textContent = "Đăng ký";
      if (switchText) switchText.textContent = "Đã có tài khoản?";
      if (switchLink) switchLink.textContent = "Đăng nhập";
    } else {
      if (title) title.textContent = "Đăng nhập";
      registerFields?.classList.add("hidden");
      if (submitBtn) submitBtn.textContent = "Đăng nhập";
      if (switchText) switchText.textContent = "Chưa có tài khoản?";
      if (switchLink) switchLink.textContent = "Đăng ký ngay";
    }
    if (passwordInput) {
      passwordInput.autocomplete =
        mode === "register" ? "new-password" : "current-password";
    }
    this._resetTOTPChallenge();
    const providers = window.APP_CONFIG?.OAUTH_PROVIDERS || {};
    const googleLoginButton = document.getElementById("auth-google-btn");
    const googleRegisterButton = document.getElementById(
      "auth-google-register-btn",
    );
    const facebookButton = document.getElementById("auth-facebook-btn");
    const oauthOptions = document.getElementById("auth-oauth-options");
    oauthOptions?.classList.remove("hidden");
    const googleEnabled = providers.google !== false;
    if (googleLoginButton) {
      googleLoginButton.hidden = !googleEnabled || mode !== "login";
    }
    if (googleRegisterButton) {
      googleRegisterButton.hidden = !googleEnabled || mode !== "register";
    }
    if (facebookButton) {
      facebookButton.hidden = providers.facebook !== true;
      const label =
        facebookButton.querySelector("[data-oauth-label]") ||
        document.createElement("span");
      label.dataset.oauthLabel = "";
      label.textContent =
        mode === "register" ? "Đăng ký với Facebook" : "Tiếp tục với Facebook";
      if (!label.parentElement) facebookButton.append(label);
    }
    this._clearError();
  }

  startOAuth(provider) {
    try {
      authService.startOAuth(provider);
    } catch (error) {
      this._showError("Không thể bắt đầu đăng nhập OAuth. Vui lòng thử lại.");
    }
  }

  _handleOAuthCallback() {
    const currentHash = window.location.hash || "";
    const fragment = new URLSearchParams(
      currentHash.startsWith("#") ? currentHash.slice(1) : currentHash,
    );
    if (fragment.get("oauth") === "success") {
      window.history.replaceState(
        null,
        "",
        (window.location.pathname || "/") + (window.location.search || ""),
      );
      authService.restoreOAuthSession().catch(() => {
        this.open("login");
        this._showError(
          "Không thể khôi phục phiên đăng nhập OAuth. Vui lòng đăng nhập lại.",
        );
      });
      return;
    }

    if (fragment.get("oauth2fa") === "1") {
      const provider = fragment.get("provider");
      window.history.replaceState(
        null,
        "",
        (window.location.pathname || "/") + (window.location.search || ""),
      );
      if (provider === "google" || provider === "facebook") {
        this.open("login");
        this._showTOTPChallenge(null, { oauthProvider: provider });
      } else {
        this.open("login");
        this._showError(
          "Phiên xác minh OAuth không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.",
        );
      }
      return;
    }

    const url = new URL(
      window.location.href || window.location.pathname || "/",
      window.location.origin || "http://localhost",
    );
    const error = url.searchParams.get("error");
    if (error) {
      url.searchParams.delete("error");
      window.history.replaceState(null, "", url.pathname + url.search);
      this.open("login");
      this._showError(
        error === "oauth_unavailable"
          ? "Phương thức đăng nhập này hiện chưa được bật."
          : error === "account_recovery_required"
            ? "Tài khoản này đã bị xóa mềm. Vui lòng gửi yêu cầu khôi phục tại Trung tâm hỗ trợ; không thể đăng ký tài khoản mới bằng email này."
            : error === "email_verification_required"
              ? "Nhà cung cấp chưa xác minh quyền sở hữu email. Nếu đây là tài khoản mới, hãy kiểm tra hộp thư; nếu email đã có tài khoản, hãy đăng nhập bằng phương thức hiện có. TriAD không tự động liên kết tài khoản."
              : "Đăng nhập OAuth không thành công. Vui lòng thử lại.",
      );
    }
  }

  async handleSubmit(e) {
    e.preventDefault();
    this._clearError();

    const email = document.getElementById("auth-email")?.value.trim();
    const password = document.getElementById("auth-password")?.value;

    const submitBtn = document.getElementById("auth-submit-btn");
    if (submitBtn) submitBtn.disabled = true;

    try {
      if (this.mode === "register") {
        const firstName = document
          .getElementById("auth-first-name")
          ?.value.trim();
        const lastName = document
          .getElementById("auth-last-name")
          ?.value.trim();
        const phone = document.getElementById("auth-phone")?.value.trim();

        const result = await authService.register({
          email,
          password,
          firstName,
          lastName,
          phone,
        });
        this._showInfo(
          result.message ||
            "Đăng ký thành công. Vui lòng kiểm tra email để xác minh tài khoản.",
        );
        setTimeout(() => this.setMode("login"), 1500);
        return;
      }

      const result = await authService.login(email, password);

      if (result.requires2FA) {
        this._showTOTPChallenge(result.preAuthToken);
        return;
      }

      window.toast?.success(
        "Đăng nhập thành công",
        `Chào mừng ${result.user.firstName || result.user.email}!`,
      );
      this.close();

      const pending = this._pendingAction;
      this._pendingAction = null;
      if (typeof pending === "function") pending();
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Có lỗi xảy ra, vui lòng thử lại.";
      this._showError(message);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  _showTOTPChallenge(preAuthToken, { oauthProvider = null } = {}) {
    this._totpRetryReady = false;
    const codeInput = document.getElementById("auth-totp-code");
    if (codeInput) codeInput.value = "";
    this._syncTotpCells();
    this._clearError();
    this._oauthTOTP = Boolean(oauthProvider);
    if (!preAuthToken && !this._oauthTOTP) {
      this._showError(
        "Không thể khởi tạo xác minh 2FA. Vui lòng đăng nhập lại.",
      );
      return;
    }

    this._preAuthToken = this._oauthTOTP ? null : preAuthToken;
    document.getElementById("auth-oauth-options")?.classList.add("hidden");
    document.getElementById("auth-form")?.classList.add("hidden");
    document.getElementById("auth-switch-container")?.classList.add("hidden");
    document.getElementById("auth-totp-form")?.classList.remove("hidden");
    const title = document.getElementById("auth-modal-title");
    if (title) title.textContent = "Xác minh hai bước";
    this._syncTotpCells();
    document.getElementById("auth-totp-code")?.focus();
    this._showInfo("Nhập mã 6 chữ số từ ứng dụng xác thực của bạn.");
  }

  _resetTOTPChallenge() {
    this._preAuthToken = null;
    this._oauthTOTP = false;
    this._totpRetryReady = false;
    const form = document.getElementById("auth-totp-form");
    form?.classList.add("hidden");
    form?.reset();
    const codeInput = document.getElementById("auth-totp-code");
    if (codeInput) codeInput.value = "";
    this._syncTotpCells();
    document.getElementById("auth-form")?.classList.remove("hidden");
    document.getElementById("auth-oauth-options")?.classList.remove("hidden");
    document
      .getElementById("auth-switch-container")
      ?.classList.remove("hidden");
    if (document.getElementById("auth-modal-title")) {
      document.getElementById("auth-modal-title").textContent =
        this.mode === "register" ? "Tạo tài khoản" : "Đăng nhập";
    }
  }

  _syncTotpCells() {
    const input = document.getElementById("auth-totp-code");
    const cells = document.querySelectorAll(
      "#auth-totp-control .auth-otp-cells span",
    );
    if (!input || cells.length === 0) return;
    cells.forEach((cell, index) => {
      cell.textContent = input.value[index] || "";
    });
  }

  async handleTOTPSubmit(event) {
    event.preventDefault();
    this._clearError();

    const token = document.getElementById("auth-totp-code")?.value.trim();
    const submit = document.getElementById("auth-totp-submit");
    if (
      (!this._preAuthToken && !this._oauthTOTP) ||
      !/^\d{6}$/.test(token || "")
    ) {
      this._showError("Vui lòng nhập mã xác thực gồm 6 chữ số.");
      return;
    }

    if (submit) submit.disabled = true;
    try {
      const result = this._oauthTOTP
        ? await authService.verifyOAuthTOTP(token)
        : await authService.verifyTOTP(this._preAuthToken, token);
      this._preAuthToken = null;
      window.toast?.success(
        "Đăng nhập thành công",
        `Chào mừng ${result.user.firstName || result.user.email}!`,
      );
      this.close();

      const pending = this._pendingAction;
      this._pendingAction = null;
      if (typeof pending === "function") pending();
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Không thể xác minh mã. Vui lòng thử lại.";
      this._totpRetryReady = true;
      this._showError(message);
      document.getElementById("auth-totp-code")?.focus();
    } finally {
      if (submit) submit.disabled = false;
    }
  }

  toggleAccountMenu() {
    const menu = document.getElementById("account-menu");
    const button = document.getElementById("account-btn");
    if (!menu || !button) return;

    const isOpen = !menu.classList.contains("hidden");
    menu.classList.toggle("hidden", isOpen);
    button.setAttribute("aria-expanded", String(!isOpen));
  }

  closeAccountMenu() {
    document.getElementById("account-menu")?.classList.add("hidden");
    document
      .getElementById("account-btn")
      ?.setAttribute("aria-expanded", "false");
  }

  async handleLogout() {
    this.closeAccountMenu();
    await authService.logout();
    window.toast?.info("Đã đăng xuất", "Hẹn gặp lại!");
  }

  updateHeaderUI() {
    const btn = document.getElementById("account-btn");
    const label = document.getElementById("account-btn-label");
    if (!btn) return;

    const user = authService.getCurrentUser();
    if (label) {
      label.textContent = user ? user.firstName || user.email : "Đăng nhập";
    }
    btn.title = user ? "Mở menu tài khoản" : "Đăng nhập";
    btn.setAttribute("aria-expanded", "false");

    const isAdmin = user?.role === "ADMIN";
    const isSupportStaff = isAdmin || user?.role === "SUPPORT";
    const menu = document.getElementById("account-menu");
    const menuName = document.getElementById("account-menu-name");
    const menuEmail = document.getElementById("account-menu-email");
    const profileLink = document.getElementById("account-profile-link");
    const ordersLink = document.getElementById("account-orders-link");
    const accountAdminLink = document.getElementById("account-admin-link");
    const logoutButton = document.getElementById("account-logout-btn");

    if (menuName)
      menuName.textContent = user?.firstName || user?.email || "Tài khoản";
    if (menuEmail) menuEmail.textContent = user?.email || "";
    profileLink?.classList.toggle("hidden", !user);
    ordersLink?.classList.toggle("hidden", !user);
    accountAdminLink?.classList.toggle("hidden", !isAdmin);
    logoutButton?.classList.toggle("hidden", !user);
    this.closeAccountMenu();

    const adminLink = document.getElementById("admin-nav-link");
    const mobileAdminLink = document.getElementById("mobile-admin-nav-link");
    const supportStaffLink = document.getElementById("support-staff-nav-link");
    const mobileSupportStaffLink = document.getElementById(
      "mobile-support-staff-nav-link",
    );
    adminLink?.classList.toggle("hidden", !isAdmin);
    mobileAdminLink?.classList.toggle("hidden", !isAdmin);
    supportStaffLink?.classList.toggle("hidden", !isSupportStaff);
    mobileSupportStaffLink?.classList.toggle("hidden", !isSupportStaff);
  }

  _showError(message) {
    const el = document.getElementById("auth-error");
    if (el) {
      el.textContent = message;
      el.classList.remove("hidden");
    }
  }

  _showInfo(message) {
    const el = document.getElementById("auth-error");
    if (el) {
      el.textContent = message;
      el.classList.remove("hidden", "text-red-600");
      el.classList.add("text-green-600");
    }
  }

  _clearError() {
    const el = document.getElementById("auth-error");
    if (el) {
      el.textContent = "";
      el.classList.add("hidden");
      el.classList.remove("text-green-600");
      el.classList.add("text-red-600");
    }
  }

  /** Đảm bảo đã đăng nhập trước khi thực hiện `action`. Nếu chưa, mở modal login. */
  requireAuth(action) {
    if (authService.isAuthenticated) {
      action();
    } else {
      window.toast?.info("Cần đăng nhập", "Vui lòng đăng nhập để tiếp tục.");
      this.open("login", action);
    }
  }
}
