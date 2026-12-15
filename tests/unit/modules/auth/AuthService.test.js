import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthService } from "../../../../src/modules/auth/AuthService.js";
import { eventBus } from "../../../../src/core/services/EventBus.js";
import { EVENTS } from "../../../../src/shared/constants/Events.js";
import { ApiError } from "../../../../src/shared/services/api.service.js";
import {
  clearCsrfToken,
  getCsrfToken,
  setCsrfToken,
} from "../../../../src/shared/utils/csrf.js";

describe("AuthService", () => {
  let api;
  let service;

  beforeEach(() => {
    clearCsrfToken();
    sessionStorage.clear();
    document.cookie = "csrfToken=; Max-Age=0; Path=/";

    api = {
      baseURL: "/api",
      get: vi.fn(),
      post: vi.fn(),
    };

    service = new AuthService(api);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stores CSRF token after successful login", async () => {
    api.post.mockResolvedValue({
      user: {
        id: "user-1",
        email: "test@example.com",
      },
      csrfToken: "login-csrf-token",
    });

    const result = await service.login("test@example.com", "password");

    expect(api.post).toHaveBeenCalledWith("/auth/login", {
      email: "test@example.com",
      password: "password",
    });
    expect(getCsrfToken()).toBe("login-csrf-token");
    expect(result.user.id).toBe("user-1");
  });

  it("keeps login state in memory when session storage writes fail", async () => {
    const user = { id: "storage-user", email: "storage@example.com" };
    api.post.mockResolvedValue({ user, csrfToken: "storage-csrf-token" });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage access denied", "SecurityError");
    });

    await expect(service.login(user.email, "password")).resolves.toEqual({
      user,
    });

    expect(service.getCurrentUser()).toEqual(user);
    expect(service.isAuthenticated).toBe(true);
  });

  it("emits AUTH_LOGIN when session storage writes fail", async () => {
    const user = { id: "event-user", email: "event@example.com" };
    api.post.mockResolvedValue({ user, csrfToken: "event-csrf-token" });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage access denied", "SecurityError");
    });
    const emitSpy = vi.spyOn(eventBus, "emit");

    await service.login(user.email, "password");

    expect(emitSpy).toHaveBeenCalledWith(EVENTS.AUTH_LOGIN, { user });
  });

  it("completes logout and emits AUTH_LOGOUT when session storage removal fails", async () => {
    const user = { id: "logout-user", email: "logout@example.com" };
    service._persistUser(user);
    api.post.mockResolvedValue({});
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("Storage access denied", "SecurityError");
    });
    const emitSpy = vi.spyOn(eventBus, "emit");

    await expect(service.logout()).resolves.toBeUndefined();

    expect(service.getCurrentUser()).toBeNull();
    expect(service.isAuthenticated).toBe(false);
    expect(emitSpy).toHaveBeenCalledWith(EVENTS.AUTH_LOGOUT);
  });

  it("persists the authenticated user and CSRF token after email verification", async () => {
    const user = { id: "verified-user", email: "test@example.com" };
    api.get.mockResolvedValue({ user, csrfToken: "verification-csrf-token" });

    const result = await service.verifyEmail("example-verification-token");

    expect(api.get).toHaveBeenCalledWith("/auth/verify-email", {
      token: "example-verification-token",
    });
    expect(result.user).toEqual(user);
    expect(service.isAuthenticated).toBe(true);
    expect(getCsrfToken()).toBe("verification-csrf-token");
    expect(new AuthService(api).getCurrentUser()).toEqual(user);
  });

  it("returns the email-verification TOTP challenge without creating a session", async () => {
    api.get.mockResolvedValue({
      requires2FA: true,
      preAuthToken: "email-pre-auth",
      message: "2FA required",
    });

    await expect(service.verifyEmail("verification-token")).resolves.toEqual({
      requires2FA: true,
      preAuthToken: "email-pre-auth",
      message: "2FA required",
    });

    expect(service.isAuthenticated).toBe(false);
    expect(getCsrfToken()).toBeNull();
    expect(sessionStorage.getItem("triad_current_user")).toBeNull();
  });

  it("does not authenticate when email verification fails", async () => {
    api.get.mockRejectedValue(new Error("Expired verification link"));

    await expect(service.verifyEmail("expired-example-token")).rejects.toThrow(
      "Expired verification link",
    );

    expect(service.isAuthenticated).toBe(false);
    expect(getCsrfToken()).toBeNull();
    expect(sessionStorage.getItem("triad_current_user")).toBeNull();
  });

  it("finishes two-factor sign-in and saves the returned session", async () => {
    const user = { id: "totp-user", email: "totp@example.com" };
    api.post.mockResolvedValue({
      user,
      csrfToken: "totp-csrf-token",
    });

    await expect(
      service.verifyTOTP("pre-auth-token", "123456"),
    ).resolves.toEqual({
      user,
    });

    expect(api.post).toHaveBeenCalledWith("/auth/verify-totp", {
      preAuthToken: "pre-auth-token",
      token: "123456",
    });
    expect(service.getCurrentUser()).toEqual(user);
    expect(getCsrfToken()).toBe("totp-csrf-token");
  });

  it("verifies OAuth TOTP with a short-lived one-time challenge code", async () => {
    const user = { id: "oauth-totp-user", email: "oauth@example.com" };
    const challengeCode = "c".repeat(43);
    api.post.mockResolvedValue({
      user,
      csrfToken: "oauth-totp-csrf-token",
    });

    await expect(service.verifyOAuthTOTP("123456", challengeCode)).resolves.toEqual({
      user,
    });

    expect(api.post).toHaveBeenCalledExactlyOnceWith("/auth/verify-totp", {
      token: "123456",
      oauthChallengeCode: challengeCode,
    });
    expect(service.getCurrentUser()).toEqual(user);
    expect(getCsrfToken()).toBe("oauth-totp-csrf-token");
  });

  it("requests a new verification email without authenticating", async () => {
    const response = {
      message: "If that account exists, an email will be sent.",
    };
    api.post.mockResolvedValue(response);

    await expect(
      service.resendVerification("test@example.com"),
    ).resolves.toEqual(response);

    expect(api.post).toHaveBeenCalledWith("/auth/resend-verification", {
      email: "test@example.com",
    });
    expect(service.isAuthenticated).toBe(false);
    expect(getCsrfToken()).toBeNull();
  });

  it("replaces CSRF token after refresh", async () => {
    setCsrfToken("old-csrf-token");

    api.post.mockResolvedValue({
      user: {
        id: "user-1",
        email: "test@example.com",
      },
      csrfToken: "rotated-csrf-token",
    });

    await service.refresh();

    expect(api.post).toHaveBeenCalledWith("/auth/refresh", {});
    expect(getCsrfToken()).toBe("rotated-csrf-token");
  });

  it("clears CSRF token after logout", async () => {
    setCsrfToken("existing-csrf-token");
    api.post.mockResolvedValue({});

    await service.logout();

    expect(api.post).toHaveBeenCalledWith("/auth/logout", {});
    expect(getCsrfToken()).toBeNull();
  });

  it("restores CSRF token for persisted authenticated user", async () => {
    sessionStorage.setItem(
      "triad_current_user",
      JSON.stringify({
        id: "user-1",
        email: "test@example.com",
      }),
    );

    service = new AuthService(api);

    api.get.mockResolvedValue({
      csrfToken: "restored-csrf-token",
    });

    await service.restoreCsrfToken();

    expect(api.get).toHaveBeenCalledWith("/auth/csrf");
    expect(getCsrfToken()).toBe("restored-csrf-token");
  });

  it("does not request CSRF token without a persisted user", async () => {
    await service.restoreCsrfToken();

    expect(api.get).not.toHaveBeenCalled();
    expect(getCsrfToken()).toBeNull();
  });

  it("restores an expired access session on reload using the same-origin CSRF cookie", async () => {
    const user = {
      id: "user-1",
      email: "test@example.com",
      firstName: "Current",
    };
    sessionStorage.setItem(
      "triad_current_user",
      JSON.stringify({ ...user, firstName: "Cached" }),
    );
    document.cookie = `csrfToken=${"a".repeat(64)}; Path=/`;
    service = new AuthService(api);
    api.get.mockRejectedValue(new ApiError("Access token expired", 401));
    api.post.mockImplementation(async () => {
      expect(getCsrfToken()).toBe("a".repeat(64));
      return { user, csrfToken: "rotated-csrf-token" };
    });

    await service.restoreCsrfToken();

    expect(api.post).toHaveBeenCalledExactlyOnceWith("/auth/refresh", {});
    expect(getCsrfToken()).toBe("rotated-csrf-token");
    expect(service.getCurrentUser()).toEqual(user);
  });

  it.each(["", "malformed-csrf-value"])(
    "clears a rejected cached session when a usable CSRF cookie is unavailable: %s",
    async (cookie) => {
      sessionStorage.setItem(
        "triad_current_user",
        JSON.stringify({ id: "cached-user" }),
      );
      if (cookie) document.cookie = `csrfToken=${cookie}; Path=/`;
      service = new AuthService(api);
      api.get.mockRejectedValue(new ApiError("No access token", 401));

      await service.restoreCsrfToken();

      expect(api.post).not.toHaveBeenCalled();
      expect(service.isAuthenticated).toBe(false);
      expect(sessionStorage.getItem("triad_current_user")).toBeNull();
      expect(getCsrfToken()).toBeNull();
    },
  );

  it("does not send a frontend CSRF cookie to an API on another origin", async () => {
    sessionStorage.setItem(
      "triad_current_user",
      JSON.stringify({ id: "cached-user" }),
    );
    document.cookie = `csrfToken=${"a".repeat(64)}; Path=/`;
    api.baseURL = "https://api.other-origin.invalid/api";
    service = new AuthService(api);
    api.get.mockRejectedValue(new ApiError("Access token expired", 401));

    await service.restoreCsrfToken();

    expect(api.post).not.toHaveBeenCalled();
    expect(service.isAuthenticated).toBe(false);
    expect(getCsrfToken()).toBeNull();
  });

  it.each([400, 401, 403])(
    "ends restoration after refresh is rejected with %i",
    async (status) => {
      sessionStorage.setItem(
        "triad_current_user",
        JSON.stringify({ id: "cached-user" }),
      );
      document.cookie = `csrfToken=${"a".repeat(64)}; Path=/`;
      service = new AuthService(api);
      api.get.mockRejectedValue(new ApiError("Access token expired", 401));
      api.post.mockRejectedValue(new ApiError("Refresh rejected", status));

      await service.restoreCsrfToken();

      expect(api.post).toHaveBeenCalledExactlyOnceWith("/auth/refresh", {});
      expect(service.isAuthenticated).toBe(false);
      expect(getCsrfToken()).toBeNull();
    },
  );

  it.each([0, 503])(
    "does not claim logout when refresh is unavailable with %i",
    async (status) => {
      const user = { id: "cached-user" };
      sessionStorage.setItem("triad_current_user", JSON.stringify(user));
      document.cookie = `csrfToken=${"a".repeat(64)}; Path=/`;
      service = new AuthService(api);
      api.get.mockRejectedValue(new ApiError("Access token expired", 401));
      api.post.mockRejectedValue(new ApiError("Unavailable", status));

      await service.restoreCsrfToken();

      expect(api.post).toHaveBeenCalledExactlyOnceWith("/auth/refresh", {});
      expect(service.getCurrentUser()).toEqual(user);
      expect(getCsrfToken()).toBeNull();
    },
  );

  it("does not start rotation when CSRF restoration fails with a dependency error", async () => {
    const user = { id: "cached-user" };
    sessionStorage.setItem("triad_current_user", JSON.stringify(user));
    document.cookie = `csrfToken=${"a".repeat(64)}; Path=/`;
    service = new AuthService(api);
    api.get.mockRejectedValue(new ApiError("Unavailable", 503));

    await service.restoreCsrfToken();

    expect(api.post).not.toHaveBeenCalled();
    expect(service.getCurrentUser()).toEqual(user);
  });

  it("clears CSRF token when restoration fails", async () => {
    sessionStorage.setItem(
      "triad_current_user",
      JSON.stringify({
        id: "user-1",
        email: "test@example.com",
      }),
    );

    service = new AuthService(api);
    setCsrfToken("stale-csrf-token");

    api.get.mockRejectedValue(new Error("Unauthorized"));

    await service.restoreCsrfToken();

    expect(getCsrfToken()).toBeNull();
  });
});

describe("AuthService alternate authentication states", () => {
  it("returns the two-factor challenge without persisting a user", async () => {
    sessionStorage.removeItem("triad_current_user");
    clearCsrfToken();
    const apiClient = {
      baseURL: "/api",
      get: vi.fn(),
      post: vi.fn().mockResolvedValue({
        requires2FA: true,
        preAuthToken: "pre-auth",
        message: "Verify",
      }),
    };
    const instance = new AuthService(apiClient);
    await expect(
      instance.login("test@example.com", "password"),
    ).resolves.toMatchObject({ requires2FA: true, preAuthToken: "pre-auth" });
    expect(instance.isAuthenticated).toBe(false);
    expect(sessionStorage.getItem("triad_current_user")).toBeNull();
  });

  it("expires an already unauthenticated session without persisting a user", () => {
    sessionStorage.removeItem("triad_current_user");
    clearCsrfToken();
    const instance = new AuthService({
      baseURL: "/api",
      get: vi.fn(),
      post: vi.fn(),
    });
    instance.expireSession();
    expect(instance.isAuthenticated).toBe(false);
    expect(getCsrfToken()).toBeNull();
    expect(sessionStorage.getItem("triad_current_user")).toBeNull();
  });
});

describe("AuthService persisted user state", () => {
  it("persists a user and clears it when the session expires", () => {
    sessionStorage.removeItem("triad_current_user");
    const instance = new AuthService({
      baseURL: "/api",
      get: vi.fn(),
      post: vi.fn(),
    });
    const user = { id: "coverage-user", email: "coverage@example.com" };
    instance._persistUser(user);
    expect(instance.currentUser).toEqual(user);
    expect(JSON.parse(sessionStorage.getItem("triad_current_user"))).toEqual(
      user,
    );
    instance._persistUser(null);
    expect(instance.currentUser).toBeNull();
    expect(sessionStorage.getItem("triad_current_user")).toBeNull();
  });
});

describe("AuthService persistence and registration fallbacks", () => {
  let api;
  let service;

  beforeEach(() => {
    api = {
      baseURL: "/api",
      get: vi.fn(),
      post: vi.fn(),
    };
    service = new AuthService(api);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("treats persisted user data as absent when session storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage unavailable");
    });

    const restoredService = new AuthService(api);

    expect(restoredService.getCurrentUser()).toBeNull();
    expect(restoredService.isAuthenticated).toBe(false);
  });

  it("forwards all registration fields without authenticating the user", async () => {
    const payload = {
      email: "new@example.com",
      password: "secure-password",
      firstName: "New",
      lastName: "User",
      phone: "0123456789",
    };
    const response = { message: "Verification email sent" };
    api.post.mockResolvedValue(response);

    await expect(service.register(payload)).resolves.toEqual(response);

    expect(api.post).toHaveBeenCalledWith("/auth/register", payload);
    expect(service.isAuthenticated).toBe(false);
  });
});
