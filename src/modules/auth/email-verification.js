import { authService } from "./AuthService.js";
import { ApiError } from "../../shared/services/api.service.js";

export async function initializeEmailVerification(service = authService) {
  const url = new URL(window.location.href);
  const tokens = url.searchParams.getAll("token");
  // Do not retain the one-time credential in navigation history or outgoing links.
  window.history.replaceState(null, "", url.pathname);

  const status = document.getElementById("verification-status");
  const form = document.getElementById("resend-verification-form");
  const email = document.getElementById("verification-email");
  const submit = document.getElementById("resend-verification-submit");
  const totpForm = document.getElementById("verification-totp-form");
  const totpCode = document.getElementById("verification-totp-code");
  const totpSubmit = document.getElementById("verification-totp-submit");
  let preAuthToken = null;

  const showError = (error) => {
    status.textContent =
      error instanceof ApiError
        ? error.message
        : "Không thể hoàn tất yêu cầu. Vui lòng thử lại.";
    status.dataset.state = "error";
  };

  totpForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (totpSubmit.disabled || !totpForm.reportValidity()) return;

    const token = totpCode.value.trim();
    if (!preAuthToken || !/^\d{6}$/.test(token)) {
      status.textContent = "Vui lòng nhập mã xác thực gồm 6 chữ số.";
      status.dataset.state = "error";
      return;
    }

    totpSubmit.disabled = true;
    status.textContent = "Đang xác minh mã 2FA…";
    status.dataset.state = "pending";
    try {
      await service.verifyTOTP(preAuthToken, token);
      preAuthToken = null;
      status.textContent =
        "Email đã được xác minh và đăng nhập thành công. Bạn có thể tiếp tục mua sắm.";
      status.dataset.state = "success";
      totpForm.hidden = true;
    } catch (error) {
      showError(error);
    } finally {
      totpSubmit.disabled = false;
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled || !form.reportValidity()) return;

    submit.disabled = true;
    status.textContent = "Đang gửi yêu cầu…";
    status.dataset.state = "pending";
    try {
      await service.resendVerification(email.value.trim());
      status.textContent =
        "Nếu tài khoản tồn tại và chưa xác minh, email mới sẽ được gửi. Vui lòng kiểm tra cả thư rác.";
      status.dataset.state = "success";
    } catch (error) {
      showError(error);
    } finally {
      submit.disabled = false;
    }
  });

  if (tokens.length === 0) {
    status.textContent =
      "Mở liên kết xác minh trong email, hoặc yêu cầu gửi lại bên dưới.";
    return;
  }
  if (tokens.length !== 1 || !tokens[0].trim()) {
    status.textContent =
      "Liên kết xác minh không hợp lệ. Vui lòng yêu cầu email mới.";
    status.dataset.state = "error";
    return;
  }

  submit.disabled = true;
  status.textContent = "Đang xác minh email…";
  status.dataset.state = "pending";
  try {
    const result = await service.verifyEmail(tokens[0]);
    if (result?.requires2FA) {
      if (!result.preAuthToken) {
        throw new Error("Missing two-factor challenge token");
      }
      preAuthToken = result.preAuthToken;
      status.textContent =
        "Email đã được xác minh. Nhập mã 6 chữ số từ ứng dụng xác thực để hoàn tất đăng nhập.";
      status.dataset.state = "pending";
      form.hidden = true;
      if (totpForm) totpForm.hidden = false;
      totpCode?.focus();
      return;
    }

    status.textContent = "Email đã được xác minh. Bạn có thể tiếp tục mua sắm.";
    status.dataset.state = "success";
    form.hidden = true;
  } catch (error) {
    showError(error);
  } finally {
    submit.disabled = false;
  }
}
