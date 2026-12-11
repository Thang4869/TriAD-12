import "../../styles/components/admin-dashboard.css";
import { authService } from "../auth/AuthService.js";
import { AdminSupportService } from "./AdminSupportService.js";

export class AdminSupportAgentController {
  constructor(service = new AdminSupportService()) {
    this.service = service;
  }

  async init() {
    const form = document.getElementById("support-agent-access-form");
    if (!form) return;

    if (
      !authService.isAuthenticated ||
      authService.getCurrentUser()?.role !== "ADMIN"
    ) {
      form.closest("section")?.replaceChildren(
        Object.assign(document.createElement("p"), {
          className: "text-sm text-red-600",
          textContent:
            "Bạn cần đăng nhập bằng tài khoản Admin để quản lý quyền hỗ trợ viên.",
        }),
      );
      return;
    }

    form.addEventListener("submit", (event) => void this.setAgentAccess(event));
  }

  async setAgentAccess(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    const data = new FormData(form);
    if (submit) submit.disabled = true;

    try {
      await this.service.setAgentAccess(
        String(data.get("email") || "").trim(),
        data.get("enabled") === "true",
      );
      window.toast?.success(
        "Đã cập nhật quyền",
        "Quyền hỗ trợ viên đã được cập nhật và ghi audit.",
      );
      form.reset();
    } catch (error) {
      window.toast?.error(
        "Không thể cập nhật quyền",
        error.message || "Vui lòng kiểm tra tài khoản.",
      );
    } finally {
      if (submit) submit.disabled = false;
    }
  }
}
