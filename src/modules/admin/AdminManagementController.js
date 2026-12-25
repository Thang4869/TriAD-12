import "../../styles/components/admin-dashboard.css";
import "../../styles/components/admin-operations.css";
import { authService } from "../auth/AuthService.js";
import { AdminManagementService } from "./AdminManagementService.js";

const ORDER_STATUSES = [
  "PENDING",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
];

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("vi-VN", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(date);
}

function formatPrice(value) {
  return `${Number(value || 0).toLocaleString("vi-VN")} ₫`;
}

export class AdminManagementController {
  constructor(service = new AdminManagementService()) {
    this.service = service;
    this._bound = false;
    this.userListRequestSequence = 0;
    this.userDetailRequestSequence = 0;
  }

  async init() {
    const root = document.getElementById("admin-management-content");
    if (!root) return;

    if (
      !authService.isAuthenticated ||
      authService.getCurrentUser()?.role !== "ADMIN"
    ) {
      this.renderGate(
        "Bạn cần đăng nhập bằng tài khoản quản trị để truy cập khu vực này.",
      );
      return;
    }

    this.renderLoading();
    this._bindEvents();

    const results = await Promise.allSettled([
      this.service.getUsers(
        1,
        20,
        this._userSearch || "",
        this._userStatus || "ALL",
      ),
      this.service.getOrders(1, 20),
      this.service.getReviews(1, 20),
      this.service.getAuditLogs(1, 50),
    ]);

    this.renderUsers(results[0]);
    this.renderOrders(results[1]);
    this.renderReviews(results[2]);
    this.renderAuditLogs(results[3]);
    document
      .getElementById("admin-management-loading")
      ?.classList.add("hidden");
  }

  renderLoading() {
    document
      .getElementById("admin-management-loading")
      ?.classList.remove("hidden");
    document.getElementById("admin-management-gate")?.classList.add("hidden");
  }

  renderGate(message) {
    document
      .getElementById("admin-management-loading")
      ?.classList.add("hidden");
    const gate = document.getElementById("admin-management-gate");
    if (!gate) return;
    gate.textContent = message;
    gate.classList.remove("hidden");
  }

  _bindEvents() {
    if (this._bound) return;
    this._bound = true;
    const root = document.getElementById("admin-management-content");
    root?.addEventListener("change", (event) => {
      const select = event.target.closest("[data-order-status]");
      if (select) void this.handleOrderStatus(select);
    });
    root?.addEventListener("submit", (event) => {
      if (event.target.id !== "admin-users-filter") return;
      event.preventDefault();
      this._userSearch =
        document.getElementById("admin-users-search")?.value.trim() || "";
      this._userStatus =
        document.getElementById("admin-users-status")?.value || "ALL";
      void this.loadUsers();
    });
    root?.addEventListener("click", (event) => {
      if (event.target.closest("[data-open-delete-confirm]")) {
        document
          .getElementById("admin-user-delete-confirm")
          ?.classList.remove("hidden");
        return;
      }
      if (event.target.closest("[data-cancel-delete-confirm]")) {
        document
          .getElementById("admin-user-delete-confirm")
          ?.classList.add("hidden");
        return;
      }
      const confirmDelete = event.target.closest("[data-confirm-delete-user]");
      if (confirmDelete) {
        void this.handleUserAction(confirmDelete);
        return;
      }
      if (event.target.closest("[data-close-user-detail]")) {
        this.userDetailRequestSequence += 1;
        document
          .getElementById("admin-user-detail-modal")
          ?.classList.add("hidden");
        return;
      }
      const userAction = event.target.closest("[data-user-action]");
      if (userAction) {
        void this.handleUserAction(userAction);
        return;
      }
      const button = event.target.closest("[data-delete-review]");
      if (button) void this.handleDeleteReview(button);
    });
    document
      .getElementById("admin-management-refresh")
      ?.addEventListener("click", () => {
        void this.init();
      });
  }

  async loadUsers() {
    const sequence = ++this.userListRequestSequence;
    try {
      const result = await this.service.getUsers(
        1,
        20,
        this._userSearch || "",
        this._userStatus || "ALL",
      );
      if (sequence !== this.userListRequestSequence) return;
      this.renderUsers({ status: "fulfilled", value: result });
    } catch {
      if (sequence !== this.userListRequestSequence) return;
      this.renderUsers({ status: "rejected" });
    }
  }

  async handleUserAction(button) {
    const userId = button.dataset.userId;
    const action = button.dataset.userAction;
    if (
      !userId ||
      !["detail", "lock", "unlock", "delete", "restore", "revoke"].includes(
        action,
      )
    )
      return;
    if (action === "detail") {
      await this.showUserDetails(userId);
      return;
    }
    if (
      action === "delete" &&
      button.dataset.confirmed !== "true" &&
      !window.confirm(
        "Xóa mềm tài khoản này? Người dùng sẽ không thể đăng nhập; dữ liệu đơn hàng được giữ nguyên.",
      )
    )
      return;
    if (
      action === "revoke" &&
      !window.confirm("Thu hồi tất cả phiên đăng nhập của người dùng này?")
    )
      return;
    button.disabled = true;
    try {
      if (action === "lock") await this.service.setUserLocked(userId, true);
      if (action === "unlock") await this.service.setUserLocked(userId, false);
      if (action === "delete") await this.service.deleteUser(userId);
      if (action === "restore") await this.service.restoreUser(userId);
      if (action === "revoke") await this.service.revokeUserSessions(userId);
      window.toast?.success(
        "Đã cập nhật",
        "Thao tác quản lý tài khoản đã hoàn tất.",
      );
      await this.loadUsers();
      if (action === "delete") {
        document
          .getElementById("admin-user-detail-modal")
          ?.classList.add("hidden");
      } else if (
        action === "restore" &&
        button.closest("#admin-user-detail-content")
      ) {
        await this.showUserDetails(userId);
      }
    } catch (error) {
      window.toast?.error(
        "Không thể cập nhật",
        error?.message || "Vui lòng thử lại.",
      );
      button.disabled = false;
    }
  }

  async showUserDetails(userId) {
    const modal = document.getElementById("admin-user-detail-modal");
    const content = document.getElementById("admin-user-detail-content");
    if (!modal || !content) return;
    const sequence = ++this.userDetailRequestSequence;
    content.textContent = "Đang tải thông tin tài khoản...";
    modal.classList.remove("hidden");
    try {
      const user = await this.service.getUser(userId);
      if (sequence !== this.userDetailRequestSequence) return;
      const isDeleted = Boolean(user.deletedAt);
      const isLocked = Boolean(user.isSuspended) && !isDeleted;
      const currentUserId = authService.getCurrentUser()?.id;
      const canManageAccount =
        user.role !== "ADMIN" && user.id !== currentUserId;
      const fields = [
        [
          "Họ tên",
          [user.firstName, user.lastName].filter(Boolean).join(" ") || "—",
        ],
        ["Email", user.email],
        ["Số điện thoại", user.phone || "—"],
        ["Vai trò", user.role],
        [
          "Trạng thái tài khoản",
          isDeleted ? "Đã xóa mềm" : isLocked ? "Đã khóa" : "Hoạt động",
        ],
        ["Email xác minh", user.isVerified ? "Đã xác minh" : "Chưa xác minh"],
        ["Xác thực hai bước", user.is2FAEnabled ? "Đã bật" : "Chưa bật"],
        ["Đơn hàng", Number(user._count?.orders || 0)],
        ["Đánh giá", Number(user._count?.reviews || 0)],
        ["Ngày tạo", formatDate(user.createdAt)],
        ["Cập nhật gần nhất", formatDate(user.updatedAt)],
      ];
      const accountAction = !canManageAccount
        ? ""
        : isDeleted
          ? `<button type="button" data-user-action="restore" data-user-id="${escapeHtml(user.id)}" class="rounded-lg border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">Khôi phục tài khoản</button>`
          : `<button type="button" data-open-delete-confirm class="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50">Xóa mềm tài khoản</button>`;
      const deleteConfirmation =
        canManageAccount && !isDeleted
          ? `<div id="admin-user-delete-confirm" class="hidden mt-4 rounded-xl border border-red-200 bg-red-50 p-4" role="alertdialog" aria-labelledby="admin-user-delete-title" aria-describedby="admin-user-delete-description">
              <h5 id="admin-user-delete-title" class="font-semibold text-red-800">Xác nhận xóa mềm tài khoản</h5>
              <p id="admin-user-delete-description" class="mt-1 text-sm text-red-700">Tài khoản sẽ không thể đăng nhập. Đơn hàng, đánh giá và nhật ký hoạt động vẫn được giữ lại. Bạn có thể khôi phục tài khoản sau đó.</p>
              <div class="mt-3 flex flex-wrap justify-end gap-2">
                <button type="button" data-cancel-delete-confirm class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">Hủy</button>
                <button type="button" data-confirm-delete-user data-user-action="delete" data-confirmed="true" data-user-id="${escapeHtml(user.id)}" class="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700">Xác nhận xóa mềm</button>
              </div>
            </div>`
          : "";
      content.innerHTML =
        '<dl class="grid gap-4 sm:grid-cols-2">' +
        fields
          .map(
            ([label, value]) =>
              '<div><dt class="text-xs text-slate-500">' +
              escapeHtml(label) +
              '</dt><dd class="mt-1 font-medium">' +
              escapeHtml(value) +
              "</dd></div>",
          )
          .join("") +
        `</dl>
          ${accountAction ? `<div class="mt-6 border-t border-slate-100 pt-4">${accountAction}</div>` : ""}
          ${deleteConfirmation}`;
    } catch (error) {
      if (sequence !== this.userDetailRequestSequence) return;
      content.textContent =
        error?.message || "Không thể tải thông tin tài khoản.";
    }
  }

  renderUsers(result) {
    const container = document.getElementById("admin-users-table");
    if (!container) return;
    if (result.status !== "fulfilled") {
      container.textContent =
        "Không thể tải danh sách người dùng. Vui lòng làm mới để thử lại.";
      return;
    }
    const users = result.value?.users || [];
    if (!users.length) {
      container.textContent = "Không tìm thấy người dùng phù hợp.";
      return;
    }
    container.innerHTML = `
      <div class="overflow-x-auto"><table class="w-full min-w-[980px] text-left text-sm">
        <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr>
          <th class="px-4 py-3">Người dùng</th><th class="px-4 py-3">Xác minh</th><th class="px-4 py-3">2FA</th><th class="px-4 py-3">Đơn hàng</th><th class="px-4 py-3">Trạng thái</th><th class="px-4 py-3">Ngày tạo</th><th class="px-4 py-3">Thao tác</th>
        </tr></thead><tbody class="divide-y divide-slate-100">
          ${users
            .map((user) => {
              const deleted = Boolean(user.deletedAt);
              const locked = Boolean(user.isSuspended) && !deleted;
              const status = deleted
                ? "Đã xóa mềm"
                : locked
                  ? "Đã khóa"
                  : "Hoạt động";
              const actions = deleted
                ? `<button data-user-action="restore" data-user-id="${escapeHtml(user.id)}" class="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-xs text-emerald-700">Khôi phục</button>`
                : `${locked ? `<button data-user-action="unlock" data-user-id="${escapeHtml(user.id)}" class="rounded-lg border px-2.5 py-1.5 text-xs">Mở khóa</button>` : `<button data-user-action="lock" data-user-id="${escapeHtml(user.id)}" class="rounded-lg border px-2.5 py-1.5 text-xs">Khóa</button>`}
                 <button data-user-action="revoke" data-user-id="${escapeHtml(user.id)}" class="rounded-lg border px-2.5 py-1.5 text-xs">Thu hồi phiên</button>
                 <button data-user-action="delete" data-user-id="${escapeHtml(user.id)}" class="rounded-lg border border-red-200 px-2.5 py-1.5 text-xs text-red-600">Xóa mềm</button>`;
              return `<tr>
              <td class="px-4 py-3"><span class="font-semibold">${escapeHtml([user.firstName, user.lastName].filter(Boolean).join(" ") || "—")}</span><span class="block text-xs text-slate-500">${escapeHtml(user.email)}</span><span class="block text-xs text-slate-400">${escapeHtml(user.phone || "")}</span></td>
              <td class="px-4 py-3">${user.isVerified ? "Đã xác minh" : "Chưa xác minh"}</td>
              <td class="px-4 py-3">${user.is2FAEnabled ? "Bật" : "Tắt"}</td>
              <td class="px-4 py-3">${Number(user._count?.orders || 0)}</td>
              <td class="px-4 py-3">${status}</td>
              <td class="px-4 py-3 whitespace-nowrap">${formatDate(user.createdAt)}</td>
              <td class="px-4 py-3"><div class="flex flex-wrap gap-2"><button data-user-action="detail" data-user-id="${escapeHtml(user.id)}" class="rounded-lg border px-2.5 py-1.5 text-xs">Chi tiết</button>${actions}</div></td>
            </tr>`;
            })
            .join("")}
        </tbody></table></div>
        <p class="mt-3 text-xs text-slate-400">${Number(result.value?.total || users.length)} tài khoản · Xóa mềm giữ nguyên dữ liệu liên quan; không có thao tác xóa vĩnh viễn.</p>`;
  }

  async handleOrderStatus(select) {
    const { orderId } = select.dataset;
    const status = select.value;
    if (!orderId || !ORDER_STATUSES.includes(status)) return;
    select.disabled = true;
    try {
      await this.service.updateOrderStatus(orderId, status);
      window.toast?.success(
        "Đã cập nhật",
        "Trạng thái đơn hàng đã được thay đổi.",
      );
      const result = await this.service.getOrders(1, 20);
      this.renderOrders({ status: "fulfilled", value: result });
    } catch (error) {
      window.toast?.error(
        "Không thể cập nhật",
        error?.message || "Vui lòng thử lại.",
      );
      select.value = select.dataset.currentStatus || "";
    } finally {
      select.disabled = false;
    }
  }

  async handleDeleteReview(button) {
    const reviewId = button.dataset.deleteReview;
    if (!reviewId || !window.confirm("Bạn có chắc muốn xóa đánh giá này?"))
      return;
    button.disabled = true;
    try {
      await this.service.deleteReview(reviewId);
      window.toast?.success("Đã xóa", "Đánh giá đã được gỡ khỏi cửa hàng.");
      const result = await this.service.getReviews(1, 20);
      this.renderReviews({ status: "fulfilled", value: result });
    } catch (error) {
      window.toast?.error(
        "Không thể xóa",
        error?.message || "Vui lòng thử lại.",
      );
      button.disabled = false;
    }
  }

  renderOrders(result) {
    const container = document.getElementById("admin-orders-table");
    if (!container) return;
    if (result.status !== "fulfilled") {
      container.textContent =
        "Không thể tải đơn hàng. Vui lòng làm mới để thử lại.";
      return;
    }
    const orders = result.value?.orders || [];
    if (!orders.length) {
      container.textContent = "Chưa có đơn hàng.";
      return;
    }
    container.innerHTML = `
      <div class="overflow-x-auto"><table class="w-full min-w-[760px] text-left text-sm">
        <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr>
          <th class="px-4 py-3">Mã đơn</th><th class="px-4 py-3">Khách hàng</th><th class="px-4 py-3">Tổng tiền</th><th class="px-4 py-3">Ngày tạo</th><th class="px-4 py-3">Trạng thái</th>
        </tr></thead><tbody class="divide-y divide-slate-100">
          ${orders
            .map(
              (order) => `<tr>
            <td class="px-4 py-3 font-semibold">${escapeHtml(order.orderNumber)}</td>
            <td class="px-4 py-3">${escapeHtml([order.user?.firstName, order.user?.lastName].filter(Boolean).join(" ") || order.user?.email || "—")}<span class="block text-xs text-slate-400">${escapeHtml(order.user?.email)}</span></td>
            <td class="px-4 py-3">${formatPrice(order.total)}</td>
            <td class="px-4 py-3 text-slate-500">${formatDate(order.createdAt)}</td>
            <td class="px-4 py-3"><select data-order-status data-order-id="${escapeHtml(order.id)}" data-current-status="${escapeHtml(order.status)}" class="rounded-lg border border-slate-200 px-2 py-1.5 text-xs">
              <option value="">${escapeHtml(order.status)}</option>
              ${ORDER_STATUSES.filter((status) => status !== order.status)
                .map((status) => `<option value="${status}">${status}</option>`)
                .join("")}
            </select></td>
          </tr>`,
            )
            .join("")}
        </tbody></table></div>
        <p class="mt-3 text-xs text-slate-400">Hiển thị tối đa 20 đơn hàng gần nhất.</p>`;
  }

  renderReviews(result) {
    const container = document.getElementById("admin-reviews-table");
    if (!container) return;
    if (result.status !== "fulfilled") {
      container.textContent =
        "Không thể tải đánh giá. Vui lòng làm mới để thử lại.";
      return;
    }
    const reviews = result.value?.reviews || [];
    if (!reviews.length) {
      container.textContent = "Chưa có đánh giá.";
      return;
    }
    container.innerHTML = `
      <div class="overflow-x-auto"><table class="w-full min-w-[720px] text-left text-sm">
        <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr>
          <th class="px-4 py-3">Sản phẩm</th><th class="px-4 py-3">Người đánh giá</th><th class="px-4 py-3">Điểm</th><th class="px-4 py-3">Nội dung</th><th class="px-4 py-3">Ngày tạo</th><th class="px-4 py-3">Thao tác</th>
        </tr></thead><tbody class="divide-y divide-slate-100">
          ${reviews
            .map(
              (review) => `<tr>
            <td class="px-4 py-3 font-medium">${escapeHtml(review.product?.name || "—")}</td>
            <td class="px-4 py-3">${escapeHtml(review.user?.email || "—")}</td>
            <td class="px-4 py-3 whitespace-nowrap">${"★".repeat(Math.max(0, Math.min(5, Number(review.rating) || 0)))} <span class="text-slate-500">${escapeHtml(review.rating)}/5</span></td>
            <td class="max-w-xs px-4 py-3 text-slate-600">${escapeHtml(review.comment || review.content || "—")}</td>
            <td class="px-4 py-3 text-slate-500">${formatDate(review.createdAt)}</td>
            <td class="px-4 py-3"><button type="button" data-delete-review="${escapeHtml(review.id)}" class="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50">Xóa</button></td>
          </tr>`,
            )
            .join("")}
        </tbody></table></div>
        <p class="mt-3 text-xs text-slate-400">Hiển thị tối đa 20 đánh giá gần nhất. Xóa đánh giá được ghi vào Admin Audit Log.</p>`;
  }

  renderAuditLogs(result) {
    const container = document.getElementById("admin-audit-table");
    if (!container) return;
    if (result.status !== "fulfilled") {
      container.textContent =
        "Không thể tải nhật ký hoạt động. Vui lòng làm mới để thử lại.";
      return;
    }
    const records = result.value?.records || [];
    if (!records.length) {
      container.textContent = "Chưa có bản ghi audit.";
      return;
    }
    container.innerHTML = `
      <div class="overflow-x-auto"><table class="w-full min-w-[760px] text-left text-sm">
        <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr>
          <th class="px-4 py-3">Thời gian</th><th class="px-4 py-3">Quản trị viên</th><th class="px-4 py-3">Hành động</th><th class="px-4 py-3">Đối tượng</th><th class="px-4 py-3">Kết quả</th><th class="px-4 py-3">Request ID</th>
        </tr></thead><tbody class="divide-y divide-slate-100">
          ${records
            .map(
              (record) => `<tr>
            <td class="px-4 py-3 whitespace-nowrap">${formatDate(record.createdAt)}</td>
            <td class="px-4 py-3">${escapeHtml(record.actorId)}<span class="block text-xs text-slate-400">${escapeHtml(record.actorRole)}</span></td>
            <td class="px-4 py-3 font-medium">${escapeHtml(record.action)}</td>
            <td class="px-4 py-3">${escapeHtml(record.targetType)}<span class="block text-xs text-slate-400">${escapeHtml(record.targetId)}</span></td>
            <td class="px-4 py-3">${escapeHtml(record.outcome)}</td>
            <td class="px-4 py-3 font-mono text-xs text-slate-500">${escapeHtml(record.requestId)}</td>
          </tr>`,
            )
            .join("")}
        </tbody></table></div>
        <p class="mt-3 text-xs text-slate-400">Hiển thị tối đa 50 bản ghi mới nhất. API chưa cung cấp chức năng xuất audit log.</p>`;
  }
}
