import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthController } from "../../../../src/modules/auth/AuthController.js";
import { ApiError } from "../../../../src/shared/services/api.service.js";
import { authService } from "../../../../src/modules/auth/AuthService.js";
import { eventBus } from "../../../../src/core/services/EventBus.js";

vi.mock("../../../../src/modules/auth/AuthService.js", () => ({
  authService: {
    isAuthenticated: false,
    register: vi.fn(),
    login: vi.fn(),
    verifyTOTP: vi.fn(),
    verifyOAuthTOTP: vi.fn(),
    startOAuth: vi.fn(),
    restoreOAuthSession: vi.fn(),
    logout: vi.fn(),
    getCurrentUser: vi.fn(),
    expireSession: vi.fn(),
    requestPasswordReset: vi.fn(),
    verifyPasswordResetCode: vi.fn(),
    completePasswordReset: vi.fn(),
  },
}));

vi.mock("../../../../src/core/services/EventBus.js", () => ({
  eventBus: {
    on: vi.fn(),
  },
}));

const renderAuthDom = () => {
  document.body.innerHTML = `
    <button id="account-btn"><span id="account-btn-label"></span></button>
    <button id="mobile-account-btn"></button>
    <div id="account-menu" class="hidden">
      <p id="account-menu-name"></p>
      <p id="account-menu-email"></p>
      <a id="account-profile-link"></a>
      <a id="account-orders-link"></a>
      <a id="account-admin-link" class="hidden"></a>
      <button id="account-logout-btn" class="hidden"></button>
    </div>
    <button id="close-auth-btn"></button>
    <a id="auth-switch-mode"></a>
    <span id="auth-switch-text"></span>
    <div id="auth-oauth-options">
      <button id="auth-google-btn" type="button"></button>
      <button id="auth-google-register-btn" type="button" hidden></button>
      <button id="auth-facebook-btn" type="button" hidden></button>
    </div>
    <form id="auth-form">
      <input id="auth-email" value="  user@example.com  ">
      <input id="auth-password" value="secret">
      <input id="auth-first-name" value=" First ">
      <input id="auth-last-name" value=" Last ">
      <input id="auth-phone" value=" 0900000000 ">
      <div id="auth-register-fields"></div>
      <button id="auth-submit-btn"></button>
      <button id="auth-forgot-password" type="button"></button>
    </form>
    <form id="auth-recovery-form" class="hidden">
      <div id="auth-recovery-identity-fields"><input id="auth-recovery-email"><input id="auth-recovery-full-name"><input id="auth-recovery-phone"><button id="auth-recovery-request" type="submit"></button></div>
      <div id="auth-recovery-code-fields" class="hidden"><input id="auth-recovery-code"><label id="auth-recovery-totp-field" class="hidden"><input id="auth-recovery-totp"></label><button id="auth-recovery-verify" type="submit"></button></div>
      <div id="auth-recovery-password-fields" class="hidden"><input id="auth-recovery-new-password"><input id="auth-recovery-confirm-password"><button id="auth-recovery-complete" type="submit"></button></div>
      <button id="auth-recovery-back" type="button"></button>
    </form>
    <a id="auth-resend-verification-link"></a>    <form id="auth-totp-form" class="hidden">
      <div id="auth-totp-control" class="auth-otp-control">
        <div class="auth-otp-cells" aria-hidden="true">
          <span></span><span></span><span></span><span></span><span></span><span></span>
        </div>
        <input id="auth-totp-code" value="123456">
        <button id="auth-totp-clear" type="button"></button>
      </div>
      <button id="auth-totp-submit"></button>
      <button id="auth-totp-back" type="button"></button>
    </form>
    <p id="auth-switch-container"></p>
    <h2 id="auth-modal-title"></h2>
    <div id="auth-error" class="hidden text-red-600"></div>
    <div id="auth-modal" class="hidden opacity-0">
      <div class="bg-white scale-95"></div>
    </div>
    <a id="admin-nav-link"></a>
    <a id="mobile-admin-nav-link"></a>
    <a id="support-staff-nav-link" class="hidden"></a>
    <a id="mobile-support-staff-nav-link" class="hidden"></a>
  `;
};

describe("AuthController", () => {
  let controller;

  beforeEach(() => {
    vi.clearAllMocks();
    renderAuthDom();

    authService.isAuthenticated = false;
    authService.register.mockResolvedValue({});
    authService.login.mockResolvedValue({
      user: { email: "user@example.com", firstName: "User" },
    });
    authService.verifyTOTP.mockResolvedValue({
      user: { email: "user@example.com", firstName: "User" },
    });
    authService.verifyOAuthTOTP.mockResolvedValue({
      user: { email: "user@example.com", firstName: "User" },
    });
    authService.restoreOAuthSession.mockResolvedValue({
      id: "oauth-user",
      email: "oauth@example.com",
    });
    authService.logout.mockResolvedValue(undefined);
    authService.getCurrentUser.mockReturnValue(null);

    window.toast = {
      success: vi.fn(),
      info: vi.fn(),
    };
    vi.stubGlobal("requestAnimationFrame", (callback) => callback());
    controller = new AuthController();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete window.toast;
  });

  it("subscribes to auth events and refreshes the header or expires the session", () => {
    expect(eventBus.on).toHaveBeenCalledTimes(3);

    const listeners = Object.fromEntries(
      eventBus.on.mock.calls.map(([event, callback]) => [event, callback]),
    );
    const updateSpy = vi.spyOn(controller, "updateHeaderUI");
    listeners["auth:login"]();
    listeners["auth:logout"]();
    listeners["auth:expired"]();

    expect(updateSpy).toHaveBeenCalledTimes(2);
    expect(authService.expireSession).toHaveBeenCalledOnce();
  });

  it("wires account, close, mode-switch, submit, and mobile account controls", () => {
    const openSpy = vi.spyOn(controller, "open");
    const closeSpy = vi.spyOn(controller, "close");
    const submitSpy = vi
      .spyOn(controller, "handleSubmit")
      .mockResolvedValue(undefined);

    document.getElementById("account-btn").click();
    expect(openSpy).toHaveBeenCalledWith("login");

    document.getElementById("close-auth-btn").click();
    expect(closeSpy).toHaveBeenCalledOnce();

    document.getElementById("auth-switch-mode").click();
    expect(controller.mode).toBe("register");

    document
      .getElementById("auth-form")
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(submitSpy).toHaveBeenCalledOnce();

    const accountClick = vi.spyOn(
      document.getElementById("account-btn"),
      "click",
    );
    document.getElementById("mobile-account-btn").click();
    expect(accountClick).toHaveBeenCalledOnce();
  });

  it("reads a non-secret OAuth TOTP marker and removes it from history", () => {
    window.history.replaceState(
      null,
      "",
      "/#oauth2fa=1&provider=google&challenge=" + "c".repeat(43),
    );

    controller._handleOAuthCallback();

    expect(controller._oauthTOTP).toBe(true);
    expect(controller._preAuthToken).toBeNull();
    expect(controller._oauthChallengeCode).toBe("c".repeat(43));
    expect(
      document.getElementById("auth-totp-form").classList.contains("hidden"),
    ).toBe(false);
    expect(window.location.hash).toBe("");
  });

  it("explains that unverified OAuth email must be verified before sign-in", () => {
    window.history.replaceState(
      null,
      "",
      "/?error=email_verification_required",
    );

    controller._handleOAuthCallback();

    expect(document.getElementById("auth-error").textContent).toContain(
      "TriAD không tự động liên kết tài khoản",
    );
    expect(window.location.search).toBe("");
  });

  it("restores the session after a successful OAuth callback", () => {
    window.history.replaceState(null, "", "/#oauth=success");

    controller._handleOAuthCallback();

    expect(authService.restoreOAuthSession).toHaveBeenCalledOnce();
    expect(window.location.hash).toBe("");
  });

  it("starts Google OAuth from the login and registration buttons", () => {
    document.getElementById("auth-google-btn").click();
    document.getElementById("auth-google-register-btn").click();

    expect(authService.startOAuth).toHaveBeenNthCalledWith(1, "google");
    expect(authService.startOAuth).toHaveBeenNthCalledWith(2, "google");
  });

  it("starts Facebook OAuth from its provider button", () => {
    document.getElementById("auth-facebook-btn").click();

    expect(authService.startOAuth).toHaveBeenCalledExactlyOnceWith("facebook");
  });

  it("opens the account menu for authenticated users and logs out only from its action", () => {
    authService.isAuthenticated = true;
    const logoutSpy = vi
      .spyOn(controller, "handleLogout")
      .mockResolvedValue(undefined);

    document.getElementById("account-btn").click();
    expect(
      document.getElementById("account-menu").classList.contains("hidden"),
    ).toBe(false);
    expect(logoutSpy).not.toHaveBeenCalled();

    document.getElementById("account-logout-btn").click();
    expect(logoutSpy).toHaveBeenCalledOnce();
  });

  it("opens and closes the modal while updating body scroll state", () => {
    const modal = document.getElementById("auth-modal");
    const content = modal.querySelector(".bg-white");

    controller.open("register", vi.fn());

    expect(controller.mode).toBe("register");
    expect(modal.classList.contains("hidden")).toBe(false);
    expect(modal.classList.contains("opacity-0")).toBe(false);
    expect(content.classList.contains("scale-95")).toBe(false);
    expect(document.body.style.overflow).toBe("hidden");

    vi.useFakeTimers();
    controller.close();

    expect(modal.classList.contains("opacity-0")).toBe(true);
    expect(content.classList.contains("scale-95")).toBe(true);
    expect(document.body.style.overflow).toBe("");
    expect(
      document.getElementById("auth-error").classList.contains("hidden"),
    ).toBe(true);

    vi.advanceTimersByTime(300);
    expect(modal.classList.contains("hidden")).toBe(true);
  });

  it("does not fail to open or close when the modal is absent", () => {
    document.getElementById("auth-modal").remove();

    expect(() => controller.open()).not.toThrow();
    expect(() => controller.close()).not.toThrow();
  });

  it("shows only the Google OAuth button matching the active auth mode", () => {
    const options = document.getElementById("auth-oauth-options");
    const loginButton = document.getElementById("auth-google-btn");
    const registerButton = document.getElementById("auth-google-register-btn");

    controller.setMode("register");
    expect(options.classList.contains("hidden")).toBe(false);
    expect(loginButton.hidden).toBe(true);
    expect(registerButton.hidden).toBe(false);

    controller.setMode("login");
    expect(loginButton.hidden).toBe(false);
    expect(registerButton.hidden).toBe(true);
  });

  it("switches between login and registration labels and clears prior errors", () => {
    const error = document.getElementById("auth-error");
    error.textContent = "Previous error";
    error.classList.remove("hidden");

    controller.setMode("register");
    expect(document.getElementById("auth-password").autocomplete).toBe(
      "new-password",
    );
    expect(document.getElementById("auth-modal-title").textContent).toBe(
      "Tạo tài khoản",
    );
    expect(
      document
        .getElementById("auth-register-fields")
        .classList.contains("hidden"),
    ).toBe(false);
    expect(document.getElementById("auth-submit-btn").textContent).toBe(
      "Đăng ký",
    );
    expect(document.getElementById("auth-switch-text").textContent).toBe(
      "Đã có tài khoản?",
    );
    expect(document.getElementById("auth-switch-mode").textContent).toBe(
      "Đăng nhập",
    );
    expect(error.textContent).toBe("");
    expect(error.classList.contains("hidden")).toBe(true);

    controller.setMode("login");
    expect(document.getElementById("auth-password").autocomplete).toBe(
      "current-password",
    );
    expect(document.getElementById("auth-modal-title").textContent).toBe(
      "Đăng nhập",
    );
    expect(
      document
        .getElementById("auth-register-fields")
        .classList.contains("hidden"),
    ).toBe(true);
    expect(document.getElementById("auth-submit-btn").textContent).toBe(
      "Đăng nhập",
    );
    expect(document.getElementById("auth-switch-text").textContent).toBe(
      "Chưa có tài khoản?",
    );
    expect(document.getElementById("auth-switch-mode").textContent).toBe(
      "Đăng ký ngay",
    );
  });

  it("registers with trimmed profile fields and shows the server message", async () => {
    authService.register.mockResolvedValue({ message: "Check your inbox" });
    controller.setMode("register");

    await controller.handleSubmit({ preventDefault: vi.fn() });

    expect(authService.register).toHaveBeenCalledWith({
      email: "user@example.com",
      password: "secret",
      firstName: "First",
      lastName: "Last",
      phone: "0900000000",
    });
    expect(document.getElementById("auth-error").textContent).toBe(
      "Check your inbox",
    );
    expect(
      document
        .getElementById("auth-error")
        .classList.contains("text-green-600"),
    ).toBe(true);
    expect(document.getElementById("auth-submit-btn").disabled).toBe(false);
  });

  it("uses the default registration message and returns to login after the delay", async () => {
    vi.useFakeTimers();
    authService.register.mockResolvedValue({});
    controller.setMode("register");

    await controller.handleSubmit({ preventDefault: vi.fn() });

    expect(document.getElementById("auth-error").textContent).toContain(
      "Đăng ký thành công",
    );
    vi.advanceTimersByTime(1500);
    expect(controller.mode).toBe("login");
  });

  it("shows a registration error and always re-enables the submit button", async () => {
    authService.register.mockRejectedValue(new ApiError("Email exists", 409));
    controller.setMode("register");

    await controller.handleSubmit({ preventDefault: vi.fn() });

    expect(document.getElementById("auth-error").textContent).toBe(
      "Email exists",
    );
    expect(document.getElementById("auth-submit-btn").disabled).toBe(false);
  });

  it("shows the TOTP challenge after password authentication", async () => {
    authService.login.mockResolvedValue({
      requires2FA: true,
      preAuthToken: "pre-auth",
    });

    await controller.handleSubmit({ preventDefault: vi.fn() });

    expect(
      document.getElementById("auth-form").classList.contains("hidden"),
    ).toBe(true);
    expect(
      document.getElementById("auth-totp-form").classList.contains("hidden"),
    ).toBe(false);
    expect(
      document
        .getElementById("auth-switch-container")
        .classList.contains("hidden"),
    ).toBe(true);
    expect(document.getElementById("auth-modal-title").textContent).toBe(
      "Xác minh hai bước",
    );
    expect(controller._preAuthToken).toBe("pre-auth");
    expect(document.getElementById("auth-submit-btn").disabled).toBe(false);
  });

  it("sanitizes TOTP input and mirrors the six digits into the visual cells", () => {
    const input = document.getElementById("auth-totp-code");
    input.value = "12a34-56";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    expect(input.value).toBe("123456");
    expect(
      Array.from(
        document.querySelectorAll("#auth-totp-control .auth-otp-cells span"),
      )
        .map((cell) => cell.textContent)
        .join(""),
    ).toBe("123456");
  });

  it("clears OTP digits and feedback when the user returns to login", () => {
    controller._showTOTPChallenge("pre-auth");
    const input = document.getElementById("auth-totp-code");
    input.value = "654321";
    controller._showError("M? kh?ng ch?nh x?c");
    document.getElementById("auth-totp-back").click();
    expect(input.value).toBe("");
    expect(
      document.getElementById("auth-error").classList.contains("hidden"),
    ).toBe(true);
    expect(controller._preAuthToken).toBeNull();
    expect(controller._oauthTOTP).toBe(false);
  });

  it("starts a fresh challenge with an empty OTP after a previous attempt", () => {
    controller._showTOTPChallenge("first-challenge");
    document.getElementById("auth-totp-code").value = "123456";
    controller._resetTOTPChallenge();
    controller._showTOTPChallenge("second-challenge");
    expect(document.getElementById("auth-totp-code").value).toBe("");
    expect(controller._preAuthToken).toBe("second-challenge");
  });

  it("replaces all six rejected digits when the user types a seventh digit", async () => {
    authService.verifyTOTP.mockRejectedValueOnce(
      new ApiError("Invalid OTP", 401),
    );
    controller._showTOTPChallenge("pre-auth");
    const input = document.getElementById("auth-totp-code");
    input.value = "123456";
    await controller.handleTOTPSubmit({ preventDefault: vi.fn() });
    input.value = "1234567";
    input.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        data: "7",
        inputType: "insertText",
      }),
    );
    expect(input.value).toBe("7");
    expect(
      Array.from(
        document.querySelectorAll("#auth-totp-control .auth-otp-cells span"),
      )
        .map((cell) => cell.textContent)
        .join(""),
    ).toBe("7");
    expect(document.getElementById("auth-error").textContent).toContain(
      "Invalid OTP",
    );
  });

  it("clears the OTP and error when the clear-code control is clicked", () => {
    controller._showTOTPChallenge("pre-auth");
    const input = document.getElementById("auth-totp-code");
    input.value = "123456";
    controller._showError("Expired code");
    document.getElementById("auth-totp-clear").click();
    expect(input.value).toBe("");
    expect(
      document.getElementById("auth-error").classList.contains("hidden"),
    ).toBe(true);
  });

  it("completes login after a valid TOTP challenge", async () => {
    const pending = vi.fn();
    controller._pendingAction = pending;
    controller._showTOTPChallenge("pre-auth");
    document.getElementById("auth-totp-code").value = "123456";

    await controller.handleTOTPSubmit({ preventDefault: vi.fn() });

    expect(authService.verifyTOTP).toHaveBeenCalledExactlyOnceWith(
      "pre-auth",
      "123456",
    );
    expect(window.toast.success).toHaveBeenCalledWith(
      "Đăng nhập thành công",
      "Chào mừng User!",
    );
    expect(pending).toHaveBeenCalledOnce();
    expect(controller._preAuthToken).toBeNull();
  });

  it("completes OAuth TOTP using the short-lived one-time challenge code", async () => {
    const challengeCode = "c".repeat(43);
    controller._showTOTPChallenge(null, {
      oauthProvider: "google",
      oauthChallengeCode: challengeCode,
    });
    document.getElementById("auth-totp-code").value = "123456";

    await controller.handleTOTPSubmit({ preventDefault: vi.fn() });

    expect(authService.verifyOAuthTOTP).toHaveBeenCalledExactlyOnceWith(
      "123456",
      challengeCode,
    );
    expect(authService.verifyTOTP).not.toHaveBeenCalled();
    expect(controller._preAuthToken).toBeNull();
    expect(window.toast.success).toHaveBeenCalledWith(
      "Đăng nhập thành công",
      "Chào mừng User!",
    );
    expect(controller._oauthTOTP).toBe(false);
  });

  it("rejects malformed TOTP input without calling the API", async () => {
    controller._showTOTPChallenge("pre-auth");
    document.getElementById("auth-totp-code").value = "12";

    await controller.handleTOTPSubmit({ preventDefault: vi.fn() });

    expect(authService.verifyTOTP).not.toHaveBeenCalled();
    expect(document.getElementById("auth-error").textContent).toContain(
      "6 chữ số",
    );
  });

  it("closes after login and invokes a pending action exactly once", async () => {
    const pending = vi.fn();
    controller.open("login", pending);

    await controller.handleSubmit({ preventDefault: vi.fn() });

    expect(authService.login).toHaveBeenCalledWith(
      "user@example.com",
      "secret",
    );
    expect(window.toast.success).toHaveBeenCalledWith(
      "Đăng nhập thành công",
      "Chào mừng User!",
    );
    expect(pending).toHaveBeenCalledOnce();
    expect(controller._pendingAction).toBeNull();
  });

  it("uses the email when the logged-in user has no first name", async () => {
    authService.login.mockResolvedValue({
      user: { email: "fallback@example.com" },
    });

    await controller.handleSubmit({ preventDefault: vi.fn() });

    expect(window.toast.success).toHaveBeenCalledWith(
      "Đăng nhập thành công",
      "Chào mừng fallback@example.com!",
    );
  });

  it("shows a Retry-After wait message after login is rate limited", async () => {
    authService.login.mockRejectedValueOnce(
      new ApiError("Too many requests", 429, null, "60"),
    );

    await controller.handleSubmit({ preventDefault: vi.fn() });

    expect(document.getElementById("auth-error").textContent).toBe(
      "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 1 phút.",
    );
    expect(document.getElementById("auth-email").value).toBe(
      "  user@example.com  ",
    );
    expect(document.getElementById("auth-submit-btn").disabled).toBe(false);
  });

  it("shows ApiError messages but hides unexpected error details", async () => {
    authService.login.mockRejectedValueOnce(
      new ApiError("Invalid password", 401),
    );

    await controller.handleSubmit({ preventDefault: vi.fn() });
    expect(document.getElementById("auth-error").textContent).toBe(
      "Invalid password",
    );

    authService.login.mockRejectedValueOnce(new Error("Database internals"));
    await controller.handleSubmit({ preventDefault: vi.fn() });
    expect(document.getElementById("auth-error").textContent).toBe(
      "Có lỗi xảy ra, vui lòng thử lại.",
    );
    expect(document.getElementById("auth-submit-btn").disabled).toBe(false);
  });

  it("logs out and displays the informational toast", async () => {
    await controller.handleLogout();

    expect(authService.logout).toHaveBeenCalledOnce();
    expect(window.toast.info).toHaveBeenCalledWith(
      "Đã đăng xuất",
      "Hẹn gặp lại!",
    );
  });

  it("updates guest and user header states, including admin links", () => {
    const account = document.getElementById("account-btn");
    const label = document.getElementById("account-btn-label");
    const admin = document.getElementById("admin-nav-link");
    const mobileAdmin = document.getElementById("mobile-admin-nav-link");
    const supportStaff = document.getElementById("support-staff-nav-link");
    const mobileSupportStaff = document.getElementById(
      "mobile-support-staff-nav-link",
    );

    controller.updateHeaderUI();
    expect(label.textContent).toBe("Đăng nhập");
    expect(account.title).toBe("Đăng nhập");
    expect(admin.classList.contains("hidden")).toBe(true);
    expect(mobileAdmin.classList.contains("hidden")).toBe(true);
    expect(supportStaff.classList.contains("hidden")).toBe(true);
    expect(mobileSupportStaff.classList.contains("hidden")).toBe(true);

    authService.getCurrentUser.mockReturnValue({
      email: "admin@example.com",
      role: "ADMIN",
    });
    controller.updateHeaderUI();
    expect(label.textContent).toBe("admin@example.com");
    expect(account.title).toBe("Mở menu tài khoản");
    expect(document.getElementById("account-menu-name").textContent).toBe(
      "admin@example.com",
    );
    expect(
      document
        .getElementById("account-profile-link")
        .classList.contains("hidden"),
    ).toBe(false);
    expect(
      document
        .getElementById("account-logout-btn")
        .classList.contains("hidden"),
    ).toBe(false);
    expect(
      document
        .getElementById("account-admin-link")
        .classList.contains("hidden"),
    ).toBe(false);
    expect(admin.classList.contains("hidden")).toBe(false);
    expect(mobileAdmin.classList.contains("hidden")).toBe(false);
    expect(supportStaff.classList.contains("hidden")).toBe(true);
    expect(mobileSupportStaff.classList.contains("hidden")).toBe(true);

    authService.getCurrentUser.mockReturnValue({
      firstName: "Admin",
      email: "admin@example.com",
      role: "USER",
    });
    controller.updateHeaderUI();
    expect(label.textContent).toBe("Admin");
    expect(admin.classList.contains("hidden")).toBe(true);
    expect(mobileAdmin.classList.contains("hidden")).toBe(true);
    expect(supportStaff.classList.contains("hidden")).toBe(true);
    expect(mobileSupportStaff.classList.contains("hidden")).toBe(true);

    authService.getCurrentUser.mockReturnValue({
      firstName: "Support Agent",
      email: "support@example.com",
      role: "SUPPORT",
    });
    controller.updateHeaderUI();
    expect(supportStaff.classList.contains("hidden")).toBe(false);
    expect(mobileSupportStaff.classList.contains("hidden")).toBe(false);
    expect(admin.classList.contains("hidden")).toBe(true);
    expect(mobileAdmin.classList.contains("hidden")).toBe(true);
  });

  it("returns early from header update when the account button is missing", () => {
    document.getElementById("account-btn").remove();
    authService.getCurrentUser.mockClear();

    expect(() => controller.updateHeaderUI()).not.toThrow();
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
  });

  it("runs protected actions immediately for authenticated users", () => {
    authService.isAuthenticated = true;
    const action = vi.fn();

    controller.requireAuth(action);

    expect(action).toHaveBeenCalledOnce();
    expect(window.toast.info).not.toHaveBeenCalled();
  });

  it("prompts guests to log in before running a protected action", () => {
    const action = vi.fn();
    const openSpy = vi.spyOn(controller, "open");

    controller.requireAuth(action);

    expect(window.toast.info).toHaveBeenCalledWith(
      "Cần đăng nhập",
      "Vui lòng đăng nhập để tiếp tục.",
    );
    expect(openSpy).toHaveBeenCalledWith("login", action);
  });

  it("tolerates a page without auth controls", () => {
    document.body.innerHTML = "";

    expect(() => new AuthController()).not.toThrow();
  });

  it("covers the reverse mode-switch branch", () => {
    document.getElementById("auth-switch-mode").click();
    expect(controller.mode).toBe("register");

    document.getElementById("auth-switch-mode").click();
    expect(controller.mode).toBe("login");
  });

  it("tolerates missing optional mode controls", () => {
    [
      "auth-modal-title",
      "auth-register-fields",
      "auth-submit-btn",
      "auth-switch-text",
      "auth-switch-mode",
    ].forEach((id) => document.getElementById(id)?.remove());

    expect(() => controller.setMode("register")).not.toThrow();
    expect(controller.mode).toBe("register");
  });

  it("covers missing optional controls when switching back to login", () => {
    [
      "auth-modal-title",
      "auth-register-fields",
      "auth-submit-btn",
      "auth-switch-text",
      "auth-switch-mode",
    ].forEach((id) => document.getElementById(id)?.remove());

    expect(() => controller.setMode("login")).not.toThrow();
    expect(controller.mode).toBe("login");
  });

  it("submits successfully when the submit button is absent", async () => {
    document.getElementById("auth-submit-btn").remove();

    await controller.handleSubmit({ preventDefault: vi.fn() });

    expect(authService.login).toHaveBeenCalledWith(
      "user@example.com",
      "secret",
    );
  });

  it("updates the header when the account label is absent", () => {
    document.getElementById("account-btn-label").remove();
    authService.getCurrentUser.mockReturnValue({
      firstName: "Member",
      email: "member@example.com",
      role: "USER",
    });

    expect(() => controller.updateHeaderUI()).not.toThrow();
    expect(document.getElementById("account-btn").title).toBe(
      "Mở menu tài khoản",
    );
  });

  it("tolerates a missing auth message element", () => {
    document.getElementById("auth-error").remove();

    expect(() => controller._showError("Failure")).not.toThrow();
    expect(() => controller._showInfo("Information")).not.toThrow();
    expect(() => controller._clearError()).not.toThrow();
  });

  it("allows guest auth checks when the toast service is unavailable", () => {
    delete window.toast;
    const action = vi.fn();

    expect(() => controller.requireAuth(action)).not.toThrow();
    expect(action).not.toHaveBeenCalled();
    expect(controller._pendingAction).toBe(action);
  });
  it("opens the recovery view from the sign-in form", () => {
    document.getElementById("auth-forgot-password").click();
    expect(document.getElementById("auth-modal-title").textContent).toBe(
      "Khôi phục tài khoản",
    );
    expect(
      document
        .getElementById("auth-recovery-form")
        .classList.contains("hidden"),
    ).toBe(false);
    expect(
      document.getElementById("auth-form").classList.contains("hidden"),
    ).toBe(true);
    expect(document.getElementById("auth-recovery-email").value).toBe(
      "user@example.com",
    );
  });
  it("moves through the email recovery steps", async () => {
    authService.requestPasswordReset.mockResolvedValue({
      message: "If the details match, a code was sent.",
    });
    authService.verifyPasswordResetCode.mockResolvedValue({
      resetToken: "r".repeat(64),
    });
    authService.completePasswordReset.mockResolvedValue({ message: "Updated" });
    document.getElementById("auth-forgot-password").click();
    const form = document.getElementById("auth-recovery-form");
    await controller.handlePasswordRecoverySubmit({
      preventDefault: vi.fn(),
      currentTarget: form,
    });
    document.getElementById("auth-recovery-code").value = "123456";
    await controller.handlePasswordRecoverySubmit({
      preventDefault: vi.fn(),
      currentTarget: form,
    });
    expect(
      document
        .getElementById("auth-recovery-password-fields")
        .classList.contains("hidden"),
    ).toBe(false);
    document.getElementById("auth-recovery-new-password").value =
      "replacement-value";
    document.getElementById("auth-recovery-confirm-password").value =
      "replacement-value";
    await controller.handlePasswordRecoverySubmit({
      preventDefault: vi.fn(),
      currentTarget: form,
    });
    expect(authService.completePasswordReset).toHaveBeenCalled();
    expect(
      document
        .getElementById("auth-recovery-form")
        .classList.contains("hidden"),
    ).toBe(true);
  });
});
