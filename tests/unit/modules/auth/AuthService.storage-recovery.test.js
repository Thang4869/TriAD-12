import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthService } from "../../../../src/modules/auth/AuthService.js";
import { eventBus } from "../../../../src/core/services/EventBus.js";
import { EVENTS } from "../../../../src/shared/constants/Events.js";
import { ApiError } from "../../../../src/shared/services/api.service.js";
import { clearCsrfToken, getCsrfToken } from "../../../../src/shared/utils/csrf.js";

describe("AuthService cookie-backed session recovery", () => {
  let api;

  beforeEach(() => {
    sessionStorage.clear();
    clearCsrfToken();
    document.cookie = "csrfToken=; Max-Age=0; Path=/";

    api = {
      baseURL: "/api",
      get: vi.fn(),
      post: vi.fn(),
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("restores a valid cookie session when reading sessionStorage fails", async () => {
    const user = { id: "cookie-user", email: "cookie@example.com" };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage access denied", "SecurityError");
    });
    api.get.mockResolvedValue({ user, csrfToken: "cookie-csrf-token" });
    const emitSpy = vi.spyOn(eventBus, "emit");

    const service = new AuthService(api);
    await service.restoreCsrfToken();

    expect(api.get).toHaveBeenCalledExactlyOnceWith("/auth/csrf");
    expect(service.getCurrentUser()).toEqual(user);
    expect(service.isAuthenticated).toBe(true);
    expect(getCsrfToken()).toBe("cookie-csrf-token");
    expect(emitSpy).toHaveBeenCalledExactlyOnceWith(EVENTS.AUTH_LOGIN, { user });
  });

  it("recovers the backend session after a login cache write fails and the page reloads", async () => {
    const user = { id: "reload-user", email: "reload@example.com" };
    api.post.mockResolvedValue({ user, csrfToken: "login-csrf-token" });
    document.cookie = `csrfToken=${"a".repeat(64)}; Path=/`;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage access denied", "SecurityError");
    });

    const loginService = new AuthService(api);
    await expect(loginService.login(user.email, "password")).resolves.toEqual({
      user,
    });
    expect(loginService.getCurrentUser()).toEqual(user);

    vi.restoreAllMocks();
    api.get.mockResolvedValue({ user, csrfToken: "restored-csrf-token" });
    const reloadedService = new AuthService(api);
    const emitSpy = vi.spyOn(eventBus, "emit");

    await reloadedService.restoreCsrfToken();

    expect(reloadedService.getCurrentUser()).toEqual(user);
    expect(reloadedService.isAuthenticated).toBe(true);
    expect(getCsrfToken()).toBe("restored-csrf-token");
    expect(emitSpy).toHaveBeenCalledExactlyOnceWith(EVENTS.AUTH_LOGIN, { user });
  });

  it("refreshes an expired cookie session when the user cache is unavailable", async () => {
    const user = { id: "expired-cookie-user", email: "refresh@example.com" };
    document.cookie = `csrfToken=${"a".repeat(64)}; Path=/`;
    api.get.mockRejectedValue(new ApiError("Access token expired", 401));
    api.post.mockResolvedValue({
      user,
      csrfToken: "rotated-refresh-csrf-token",
    });
    const service = new AuthService(api);
    const emitSpy = vi.spyOn(eventBus, "emit");

    await service.restoreCsrfToken();

    expect(api.post).toHaveBeenCalledExactlyOnceWith("/auth/refresh", {});
    expect(service.getCurrentUser()).toEqual(user);
    expect(service.isAuthenticated).toBe(true);
    expect(getCsrfToken()).toBe("rotated-refresh-csrf-token");
    expect(emitSpy).toHaveBeenCalledExactlyOnceWith(EVENTS.AUTH_LOGIN, { user });
  });

  it("stays anonymous when the backend confirms there is no cookie session", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage access denied", "SecurityError");
    });
    api.get.mockRejectedValue(new ApiError("No active session", 401));
    const service = new AuthService(api);
    const emitSpy = vi.spyOn(eventBus, "emit");

    await service.restoreCsrfToken();

    expect(api.get).toHaveBeenCalledExactlyOnceWith("/auth/csrf");
    expect(service.getCurrentUser()).toBeNull();
    expect(service.isAuthenticated).toBe(false);
    expect(getCsrfToken()).toBeNull();
    expect(emitSpy).not.toHaveBeenCalledWith(
      EVENTS.AUTH_LOGIN,
      expect.anything(),
    );
  });

  it("does not infer logout or emit AUTH_LOGIN when the backend is unavailable", async () => {
    api.get.mockRejectedValue(new ApiError("Service unavailable", 503));
    const service = new AuthService(api);
    const emitSpy = vi.spyOn(eventBus, "emit");

    await service.restoreCsrfToken();

    expect(service.getCurrentUser()).toBeNull();
    expect(service.isAuthenticated).toBe(false);
    expect(getCsrfToken()).toBeNull();
    expect(emitSpy).not.toHaveBeenCalledWith(
      EVENTS.AUTH_LOGIN,
      expect.anything(),
    );
    expect(emitSpy).not.toHaveBeenCalledWith(EVENTS.AUTH_LOGOUT);
  });

  it("emits AUTH_LOGIN only after the backend returns a user and CSRF token", async () => {
    api.get.mockResolvedValue({ csrfToken: "orphan-csrf-token" });
    const service = new AuthService(api);
    const emitSpy = vi.spyOn(eventBus, "emit");

    await service.restoreCsrfToken();

    expect(service.getCurrentUser()).toBeNull();
    expect(getCsrfToken()).toBeNull();
    expect(emitSpy).not.toHaveBeenCalledWith(
      EVENTS.AUTH_LOGIN,
      expect.anything(),
    );
  });

  it("throws ApiError rather than ReferenceError when OAuth session has no user", async () => {
    api.get.mockResolvedValue({ csrfToken: "orphan-csrf-token" });
    const service = new AuthService(api);

    await expect(service.restoreOAuthSession()).rejects.toBeInstanceOf(ApiError);
  });
});
