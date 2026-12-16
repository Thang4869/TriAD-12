import { ApiError, apiService } from "../../shared/services/api.service.js";
import {
  setCsrfToken,
  clearCsrfToken,
  readSameOriginCsrfCookie,
} from "../../shared/utils/csrf.js";
import { eventBus } from "../../core/services/EventBus.js";
import { EVENTS } from "../../shared/constants/Events.js";

const CURRENT_USER_KEY = "triad_current_user";

/**
 * AuthService quản lý trạng thái đăng nhập của người dùng.
 *
 * QUAN TRỌNG: service này KHÔNG lưu access token (backend set httpOnly
 * cookie, JS không đọc được và không cần đọc — trình duyệt tự gửi kèm mọi
 * request nhờ credentials:'include'). Chỉ lưu THÔNG TIN HIỂN THỊ của user
 * (id, email, tên) vào sessionStorage để UI (header) biết "đang đăng nhập
 * là ai" ngay cả sau khi refresh trang, KHÔNG phải để xác thực.
 *
 * Khi khôi phục trang, xác minh access session qua backend; chỉ thử refresh
 * sau HTTP 401 và khi có CSRF cookie cùng origin với API.
 */
export class AuthService {
  constructor(api = apiService) {
    this.api = api;
    this.storageReadFailed = false;
    this.currentUser = this._loadPersistedUser();
  }

  _loadPersistedUser() {
    try {
      const raw = sessionStorage.getItem(CURRENT_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      this.storageReadFailed = true;
      return null;
    }
  }

  _persistUser(user) {
    this.currentUser = user;

    try {
      if (user) {
        sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(user));
      } else {
        sessionStorage.removeItem(CURRENT_USER_KEY);
      }
    } catch {
      // sessionStorage is a best-effort UI cache, not an authentication mechanism.
    }
  }

  get isAuthenticated() {
    return this.currentUser !== null;
  }

  async register({ email, password, firstName, lastName, phone }) {
    // Không tự đăng nhập sau khi đăng ký: backend yêu cầu xác minh email trước.
    return this.api.post("/auth/register", {
      email,
      password,
      firstName,
      lastName,
      phone,
    });
  }

  async verifyEmail(token) {
    const result = await this.api.get("/auth/verify-email", { token });

    if (result?.requires2FA) {
      return {
        requires2FA: true,
        preAuthToken: result.preAuthToken,
        message: result.message,
      };
    }

    setCsrfToken(result.csrfToken);
    this._persistUser(result.user);
    eventBus.emit(EVENTS.AUTH_LOGIN, { user: result.user });

    return { user: result.user };
  }

  startOAuth(provider) {
    if (!["google", "facebook"].includes(provider)) {
      throw new Error("Unsupported OAuth provider");
    }
    const target = new URL(
      this.api.baseURL + "/auth/" + provider,
      window.location.origin,
    );
    window.location.assign(target.toString());
  }

  async verifyOAuthTOTP(token, oauthChallengeCode) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(oauthChallengeCode || "")) {
      throw new Error("Phiên xác minh OAuth không hợp lệ hoặc đã hết hạn.");
    }
    const result = await this.api.post("/auth/verify-totp", {
      token,
      oauthChallengeCode,
    });

    setCsrfToken(result.csrfToken);
    this._persistUser(result.user);
    eventBus.emit(EVENTS.AUTH_LOGIN, { user: result.user });

    return { user: result.user };
  }

  async verifyTOTP(preAuthToken, token) {
    const result = await this.api.post("/auth/verify-totp", {
      preAuthToken,
      token,
    });

    setCsrfToken(result.csrfToken);
    this._persistUser(result.user);
    eventBus.emit(EVENTS.AUTH_LOGIN, { user: result.user });

    return { user: result.user };
  }

  async resendVerification(email) {
    return this.api.post("/auth/resend-verification", { email });
  }

  async requestPasswordReset({ email, fullName, phone }) {
    return this.api.post("/auth/password-reset/request", {
      email,
      fullName: fullName || undefined,
      phone: phone || undefined,
    });
  }

  async verifyPasswordResetCode({ email, code, totpCode }) {
    return this.api.post("/auth/password-reset/verify", {
      email,
      code,
      totpCode: totpCode || undefined,
    });
  }

  async completePasswordReset(resetToken, password) {
    return this.api.post("/auth/password-reset/complete", {
      resetToken,
      password,
    });
  }

  async login(email, password) {
    const result = await this.api.post("/auth/login", { email, password });

    if (result?.requires2FA) {
      return {
        requires2FA: true,
        preAuthToken: result.preAuthToken,
        message: result.message,
      };
    }

    setCsrfToken(result.csrfToken);
    this._persistUser(result.user);
    eventBus.emit(EVENTS.AUTH_LOGIN, { user: result.user });

    return { user: result.user };
  }

  async restoreOAuthSession() {
    const result = await this.api.get("/auth/csrf");
    if (!result?.user?.id) {
      throw new ApiError("Không thể khôi phục phiên OAuth.", 401);
    }
    setCsrfToken(result.csrfToken);
    this._persistUser(result.user);
    eventBus.emit(EVENTS.AUTH_LOGIN, { user: result.user });
    return result.user;
  }

  async logout() {
    try {
      await this.api.post("/auth/logout", {});
    } finally {
      clearCsrfToken();
      this._persistUser(null);
      eventBus.emit(EVENTS.AUTH_LOGOUT);
    }
  }

  expireSession() {
    const wasAuthenticated = this.isAuthenticated;
    clearCsrfToken();
    this._persistUser(null);
    if (wasAuthenticated) eventBus.emit(EVENTS.AUTH_LOGOUT);
  }

  async refresh() {
    const result = await this.api.post("/auth/refresh", {});

    setCsrfToken(result.csrfToken);
    this._persistUser(result.user);

    return result.user;
  }

  async restoreCsrfToken() {
    if (!this.isAuthenticated) {
      clearCsrfToken();

      const hasRecoverableCookieSession =
        this.storageReadFailed ||
        Boolean(readSameOriginCsrfCookie(this.api.baseURL));
      if (!hasRecoverableCookieSession) return;

      try {
        const result = await this.api.get("/auth/csrf");
        if (!result?.user?.id || !result?.csrfToken) return;

        setCsrfToken(result.csrfToken);
        this._persistUser(result.user);
        eventBus.emit(EVENTS.AUTH_LOGIN, { user: result.user });
      } catch (error) {
        clearCsrfToken();

        if (error.status === 401) {
          const token = readSameOriginCsrfCookie(this.api.baseURL);
          if (token) {
            setCsrfToken(token);
            try {
              const user = await this.refresh();
              if (user?.id) {
                eventBus.emit(EVENTS.AUTH_LOGIN, { user });
              }
            } catch {
              clearCsrfToken();
            }
          }
        }

        // A missing/expired cookie session or a temporary API outage must not
        // emit a logout event when no UI cache is available.
      }
      return;
    }

    try {
      const result = await this.api.get("/auth/csrf");
      setCsrfToken(result.csrfToken);
    } catch (error) {
      clearCsrfToken();
      if (error.status !== 401) return;

      const token = readSameOriginCsrfCookie(this.api.baseURL);
      if (token) {
        setCsrfToken(token);
        try {
          await this.refresh();
          return;
        } catch (refreshError) {
          clearCsrfToken();
          if (![400, 401, 403].includes(refreshError.status)) return;
        }
      }

      this._persistUser(null);
      eventBus.emit(EVENTS.AUTH_LOGOUT);
    }
  }

  getCurrentUser() {
    return this.currentUser;
  }
}

export const authService = new AuthService();
