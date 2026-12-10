import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../src/modules/profile/TwoFactorQrCode.js", () => ({
  createTotpQrDataUrl: vi.fn().mockResolvedValue("data:image/png;base64,qr"),
}));

import { ProfileRenderer } from "../../../../src/modules/profile/ProfileRenderer.js";

describe("ProfileRenderer", () => {
  let container;
  let renderer;

  afterEach(() => {
    window.history.replaceState(null, "", window.location.pathname);
  });

  beforeEach(() => {
    document.body.innerHTML = '<div id="profile-content" aria-busy="false"></div>';
    container = document.getElementById("profile-content");
    renderer = new ProfileRenderer(container);
  });

  it("uses the profile page mount point by default and enables profile styling", () => {
    const defaultRenderer = new ProfileRenderer();

    expect(defaultRenderer.container).toBe(container);
    expect(container.classList.contains("profile-view")).toBe(true);
  });

  it("renders an accessible loading state", () => {
    renderer.renderLoading();

    expect(container.getAttribute("aria-busy")).toBe("true");
    expect(container.textContent).toContain("Đang tải hồ sơ");
  });

  it("renders an error and invokes the retry action", () => {
    const retry = vi.fn();
    renderer.renderError("Network unavailable", retry);
    container.querySelector("button").click();

    expect(container.textContent).toContain("Network unavailable");
    expect(retry).toHaveBeenCalledOnce();
    expect(container.getAttribute("aria-busy")).toBe("false");
  });

  it("renders an error without a retry button when no callback is provided", () => {
    renderer.renderError("Unavailable");

    expect(container.querySelector("button")).toBeNull();
    expect(container.textContent).toContain("Không thể tải hồ sơ");
  });

  it("renders login-required state and invokes the login action", () => {
    const login = vi.fn();
    renderer.renderLoginRequired(login);
    container.querySelector("button").click();

    expect(container.textContent).toContain("Đăng nhập để xem hồ sơ");
    expect(login).toHaveBeenCalledOnce();
    expect(container.getAttribute("aria-busy")).toBe("false");
  });

  it("renders customer profile fields, account metadata and navigation", () => {
    renderer.renderProfile({
      firstName: "An",
      lastName: "Nguyen",
      email: "an@example.com",
      phone: "0900000000",
      role: "ADMIN",
      isVerified: true,
      is2FAEnabled: true,
      createdAt: "2025-01-15T00:00:00.000Z",
    }, vi.fn());

    expect(container.textContent).toContain("An Nguyen");
    expect(container.textContent).toContain("an@example.com");
    expect(container.textContent).toContain("Quản trị viên");
    expect(container.textContent).toContain("Đã xác minh");
    expect(container.textContent).toContain("Đang bật");
    expect(container.querySelector('a[href="order-history.html"]')).toBeTruthy();
    expect(container.querySelector('a[href="products.html"]')).toBeTruthy();
    expect(container.getAttribute("aria-busy")).toBe("false");
  });

  it("uses safe fallbacks for missing profile values and invalid dates", () => {
    renderer.renderProfile({}, vi.fn());

    expect(container.textContent).toContain("Khách hàng TriAD");
    expect(container.textContent).toContain("Chưa có email");
    expect(container.textContent).toContain("Chưa xác minh");
    expect(container.textContent).toContain("Chưa bật");
    expect(container.textContent).toContain("Chưa có thông tin");
    expect(container.textContent).toContain("Thành viên");
  });

  it("sets up a TOTP authenticator and verifies the code before enabling 2FA", async () => {
    const onEnableTwoFactor = vi.fn().mockResolvedValue({
      otpauthUrl: "otpauth://totp/TriAD:user@example.com",
      secret: "JBSWY3DPEHPK3PXP",
    });
    const onVerifyTwoFactor = vi.fn().mockResolvedValue();
    renderer.renderProfile(
      { email: "user@example.com", is2FAEnabled: false },
      vi.fn(),
      { onEnableTwoFactor, onVerifyTwoFactor },
    );

    const securityCard = container.querySelector(".profile-security-card");
    const setupButton = Array.from(securityCard.querySelectorAll("button"))
      .find((button) => button.textContent === "Thiết lập 2FA");
    expect(setupButton).toBeTruthy();
    setupButton.click();

    await vi.waitFor(() => {
      expect(onEnableTwoFactor).toHaveBeenCalledOnce();
      expect(securityCard.querySelector("img[alt='Mã QR thiết lập xác thực hai lớp']")).toBeTruthy();
    });
    expect(securityCard.textContent).toContain("JBSWY3DPEHPK3PXP");

    const form = securityCard.querySelector("form");
    const otpInput = form.querySelector("input");
    otpInput.value = "12a3456";
    otpInput.dispatchEvent(new Event("input", { bubbles: true }));
    expect(otpInput.value).toBe("123456");
    expect(
      Array.from(form.querySelectorAll(".auth-otp-cells span"))
        .map((cell) => cell.textContent)
        .join(""),
    ).toBe("123456");
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

    await vi.waitFor(() => {
      expect(onVerifyTwoFactor).toHaveBeenCalledExactlyOnceWith("123456");
    });
  });

  it("requires a valid six-digit code before disabling 2FA", async () => {
    const onDisableTwoFactor = vi.fn().mockResolvedValue();
    renderer.renderProfile(
      { email: "user@example.com", is2FAEnabled: true },
      vi.fn(),
      { onDisableTwoFactor },
    );

    const disableButton = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === "Tắt 2FA");
    disableButton.click();

    const form = container.querySelector(".profile-security-disable-form");
    const input = form.querySelector("input");
    input.value = "12a3456";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(input.value).toBe("123456");
    expect(
      Array.from(form.querySelectorAll(".auth-otp-cells span"))
        .map((cell) => cell.textContent)
        .join(""),
    ).toBe("123456");

    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await vi.waitFor(() => {
      expect(onDisableTwoFactor).toHaveBeenCalledExactlyOnceWith("123456");
    });
  });

  it("submits edited fields and rerenders the updated profile", async () => {
    const updated = { firstName: "Binh", lastName: "Tran", email: "binh@example.com" };
    const onSave = vi.fn().mockResolvedValue(updated);
    const onEnableTwoFactor = vi.fn();
    renderer.renderProfile(
      { firstName: "An", lastName: "Nguyen", is2FAEnabled: false },
      onSave,
      { onEnableTwoFactor },
    );

    const form = container.querySelector("form");
    form.querySelector('[name="firstName"]').value = "Binh";
    form.querySelector('[name="lastName"]').value = "Tran";
    form.querySelector('[name="phone"]').value = "0911111111";
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledOnce());

    expect(onSave).toHaveBeenCalledWith({
      firstName: "Binh",
      lastName: "Tran",
      phone: "0911111111",
    });
    expect(container.textContent).toContain("Binh Tran");
    const setupButton = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === "Thiết lập 2FA");
    expect(setupButton).toBeTruthy();

    setupButton.click();
    await vi.waitFor(() => expect(onEnableTwoFactor).toHaveBeenCalledOnce());
  });

  it("shows save errors and re-enables the submit button", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("Save failed"));
    renderer.renderProfile({ firstName: "An", lastName: "Nguyen" }, onSave);
    const form = container.querySelector("form");
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

    await vi.waitFor(() => expect(form.querySelector("button[type='submit']").disabled).toBe(false));
    expect(container.textContent).toContain("Save failed");
  });

  it("shows a fallback save error when the failure has no message", async () => {
    const onSave = vi.fn().mockRejectedValue({});
    renderer.renderProfile({}, onSave);
    const form = container.querySelector("form");
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

    await vi.waitFor(() => expect(container.textContent).toContain("Không thể lưu thông tin"));
  });

  it("handles a missing container without throwing", () => {
    const emptyRenderer = new ProfileRenderer(null);

    expect(() => emptyRenderer.renderLoading()).not.toThrow();
    expect(() => emptyRenderer.renderError("Error")).not.toThrow();
    expect(() => emptyRenderer.renderLoginRequired(vi.fn())).not.toThrow();
    expect(() => emptyRenderer.renderProfile({}, vi.fn())).not.toThrow();
  });

  it("shows one profile section at a time and exposes an accessible tab list", () => {
    renderer.renderProfile({ firstName: "An", lastName: "Nguyen" }, vi.fn());

    expect(container.querySelector("#profile-personal").hidden).toBe(false);
    expect(container.querySelector("#profile-account").hidden).toBe(true);
    expect(container.querySelector("#profile-security").hidden).toBe(true);
    expect(container.querySelector("#profile-preferences").hidden).toBe(true);

    const tabList = container.querySelector('[role="tablist"]');
    expect(tabList.children).toHaveLength(4);
    expect(tabList.querySelector("h3")).toBeNull();
    expect(
      container.querySelector("#profile-tab-personal").getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("switches profile sections and preserves the selected section in the URL", () => {
    renderer.renderProfile({}, vi.fn());
    const securityTab = container.querySelector("#profile-tab-security");

    securityTab.click();

    expect(container.querySelector("#profile-personal").hidden).toBe(true);
    expect(container.querySelector("#profile-security").hidden).toBe(false);
    expect(securityTab.getAttribute("aria-selected")).toBe("true");
    expect(window.location.hash).toBe("#profile-security");
  });

  it("supports arrow-key navigation between profile sections", () => {
    renderer.renderProfile({}, vi.fn());
    const personalTab = container.querySelector("#profile-tab-personal");

    personalTab.focus();
    personalTab.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    );

    expect(container.querySelector("#profile-account").hidden).toBe(false);
    expect(document.activeElement.id).toBe("profile-tab-account");
  });

  it("restores the selected profile section from the URL", () => {
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}#profile-preferences`,
    );
    renderer.renderProfile({}, vi.fn());

    expect(container.querySelector("#profile-preferences").hidden).toBe(false);
    expect(container.querySelector("#profile-personal").hidden).toBe(true);
  });

  it("exposes eight independently configurable animation groups", () => {
    renderer.renderProfile({}, vi.fn());

    const preferenceTab = container.querySelector("#profile-tab-preferences");
    preferenceTab.click();

    const toggles = Array.from(
      container.querySelectorAll("#profile-preferences input[type='checkbox']"),
    );
    expect(toggles.map((toggle) => toggle.name)).toEqual([
      "pageTransitions",
      "navigationProgress",
      "microInteractions",
      "loadingEffects",
      "revealAnimations",
      "overlayTransitions",
      "chartAnimations",
      "dragDropAnimations",
    ]);

    const chartToggle = container.querySelector(
      "#profile-preferences input[name='chartAnimations']",
    );
    chartToggle.click();
    expect(document.documentElement.dataset.motionChartAnimations).toBe("false");

    chartToggle.click();
    expect(document.documentElement.dataset.motionChartAnimations).toBe("true");
  });
});
