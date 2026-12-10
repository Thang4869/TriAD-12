import "../../styles/components/admin-support.css";
import { AdminSupportService } from "./AdminSupportService.js";
import { authService } from "../auth/AuthService.js";

const TYPE_LABELS = {
  ACCOUNT_RECOVERY: "Khôi phục tài khoản",
  ORDER_REFUND: "Hoàn tiền",
  RETURN: "Đổi / trả hàng",
  VOUCHER: "Voucher và ưu đãi",
  OTHER: "Yêu cầu khác",
};

const STATUS_LABELS = {
  OPEN: "Mới tiếp nhận",
  IN_PROGRESS: "Đang xử lý",
  WAITING_FOR_USER: "Chờ khách hàng",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
  RESOLVED: "Đã giải quyết",
  CLOSED: "Đã đóng",
};

const STATUS_OPTIONS = Object.keys(STATUS_LABELS);
const PAGE_SIZE = 20;

const escapeHtml = (value) =>
  String(value ?? "").replace(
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

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
};

const statusClass = (status) =>
  ({
    OPEN: "is-open",
    IN_PROGRESS: "is-progress",
    WAITING_FOR_USER: "is-waiting",
    APPROVED: "is-approved",
    REJECTED: "is-rejected",
    RESOLVED: "is-resolved",
    CLOSED: "is-closed",
  })[status] || "is-neutral";

export class AdminSupportController {
  constructor(service = new AdminSupportService()) {
    this.service = service;
    this.selectedId = null;
    this.page = 1;
    this.totalPages = 1;
    this.filters = { type: "", status: "", search: "" };
    this.loadSequence = 0;
    this.searchTimer = null;
    this.isAdmin = authService.getCurrentUser()?.role === "ADMIN";
  }

  async init() {
    document
      .getElementById("support-agent-management")
      ?.classList.toggle("hidden", !this.isAdmin);

    document
      .getElementById("support-agent-access-form")
      ?.addEventListener("submit", (event) => void this.setAgentAccess(event));

    document
      .getElementById("support-type-filters")
      ?.addEventListener("click", (event) => {
        const button = event.target.closest("[data-support-type]");
        if (!button) return;
        this.filters.type = button.dataset.supportType || "";
        this.page = 1;
        this.clearSelection();
        this.updateTypeFilterState();
        void this.load();
      });

    document
      .getElementById("support-status-filter")
      ?.addEventListener("change", (event) => {
        this.filters.status = event.currentTarget.value;
        this.page = 1;
        this.clearSelection();
        void this.load();
      });

    document
      .getElementById("support-search")
      ?.addEventListener("input", (event) => {
        this.filters.search = event.currentTarget.value.trim();
        this.page = 1;
        this.clearSelection();
        window.clearTimeout(this.searchTimer);
        this.searchTimer = window.setTimeout(() => void this.load(), 280);
      });

    document
      .getElementById("support-refresh")
      ?.addEventListener("click", () => void this.refresh());

    document
      .getElementById("support-prev-page")
      ?.addEventListener("click", () => {
        if (this.page <= 1) return;
        this.page -= 1;
        this.clearSelection();
        void this.load();
      });

    document
      .getElementById("support-next-page")
      ?.addEventListener("click", () => {
        if (this.page >= this.totalPages) return;
        this.page += 1;
        this.clearSelection();
        void this.load();
      });

    document
      .getElementById("support-desk-list")
      ?.addEventListener("click", (event) => {
        const button = event.target.closest("[data-ticket-id]");
        if (button) void this.open(button.dataset.ticketId);
      });

    const detail = document.getElementById("support-desk-detail");
    detail?.addEventListener("submit", (event) => {
      if (event.target.id === "support-staff-reply") void this.reply(event);
    });
    detail?.addEventListener("click", (event) => {
      if (event.target.closest("[data-restore-account]")) void this.restore();
    });
    detail?.addEventListener("change", (event) => {
      if (event.target.id === "support-ticket-status") {
        void this.changeStatus(event.target.value);
      }
    });

    await this.refresh();
  }

  async refresh() {
    await Promise.all([this.loadSummary(), this.load()]);
  }

  async loadSummary() {
    try {
      const summary = await this.service.summary();
      const status = summary.byStatus || {};
      document.getElementById("support-kpi-total").textContent = String(
        summary.total ?? 0,
      );
      document.getElementById("support-kpi-open").textContent = String(
        status.OPEN ?? 0,
      );
      document.getElementById("support-kpi-progress").textContent = String(
        status.IN_PROGRESS ?? 0,
      );
      document.getElementById("support-kpi-waiting").textContent = String(
        status.WAITING_FOR_USER ?? 0,
      );

      document.querySelectorAll("[data-type-count]").forEach((element) => {
        const type = element.dataset.typeCount;
        element.textContent = String(
          type === "ALL" ? (summary.total ?? 0) : (summary.byType?.[type] ?? 0),
        );
      });
    } catch (error) {
      window.toast?.error(
        "Không thể tải thống kê",
        error.message || "Vui lòng thử tải lại.",
      );
    }
  }

  clearSelection() {
    this.selectedId = null;
    const detail = document.getElementById("support-desk-detail");
    if (!detail) return;
    detail.innerHTML = `
      <div class="support-empty-state">
        <i class="ph ph-chat-circle-dots" aria-hidden="true"></i>
        <h3>Chọn một phiếu yêu cầu</h3>
        <p>Chọn một phiếu trong hàng đợi để xem đúng hồ sơ và quy trình xử lý.</p>
      </div>`;
  }

  updateTypeFilterState() {
    document.querySelectorAll("[data-support-type]").forEach((button) => {
      const active = (button.dataset.supportType || "") === this.filters.type;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  async load() {
    const root = document.getElementById("support-desk-list");
    if (!root) return;
    const sequence = ++this.loadSequence;
    root.innerHTML =
      '<div class="admin-loading p-6 text-center text-sm">Đang tải danh sách phiếu...</div>';

    try {
      const result = await this.service.list(
        this.page,
        PAGE_SIZE,
        this.filters,
      );
      if (sequence !== this.loadSequence) return;

      this.totalPages = Math.max(1, result.totalPages || 1);
      document.getElementById("support-result-count").textContent =
        `${result.total ?? 0} phiếu`;
      document.getElementById("support-page-label").textContent =
        `Trang ${this.page}/${this.totalPages}`;
      document.getElementById("support-prev-page").disabled = this.page <= 1;
      document.getElementById("support-next-page").disabled =
        this.page >= this.totalPages;

      root.innerHTML = (result.tickets || [])
        .map((ticket) => this.renderTicketCard(ticket))
        .join("");

      if (!result.tickets?.length) {
        root.innerHTML = `
          <div class="support-empty-list">
            <i class="ph ph-tray" aria-hidden="true"></i>
            <strong>Không tìm thấy phiếu phù hợp</strong>
            <span>Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm.</span>
          </div>`;
      }

      this.updateTypeFilterState();
      if (this.selectedId) {
        const selected = [...root.querySelectorAll("[data-ticket-id]")].find(
          (button) => button.dataset.ticketId === this.selectedId,
        );
        if (selected) selected.classList.add("is-selected");
      }
    } catch (error) {
      if (sequence !== this.loadSequence) return;
      root.innerHTML = `
        <div class="support-error-state">
          <i class="ph ph-warning-circle" aria-hidden="true"></i>
          <strong>Không thể tải hàng đợi</strong>
          <span>${escapeHtml(error.message || "Vui lòng thử lại.")}</span>
          <button type="button" class="admin-button admin-button-secondary" data-support-retry>Thử lại</button>
        </div>`;
      root
        .querySelector("[data-support-retry]")
        ?.addEventListener("click", () => {
          void this.load();
        });
    }
  }

  renderTicketCard(ticket) {
    const selected = ticket.id === this.selectedId;
    return `
      <button type="button" data-ticket-id="${escapeHtml(ticket.id)}"
        class="support-ticket-card ${selected ? "is-selected" : ""}">
        <div class="flex items-start justify-between gap-3">
          <span class="support-ticket-number">${escapeHtml(ticket.ticketNumber)}</span>
          <span class="support-status ${statusClass(ticket.status)}">${escapeHtml(STATUS_LABELS[ticket.status] || ticket.status)}</span>
        </div>
        <strong class="support-ticket-subject">${escapeHtml(ticket.subject)}</strong>
        <span class="support-ticket-requester">${escapeHtml(ticket.requesterName)} · ${escapeHtml(ticket.requesterEmail)}</span>
        <span class="support-ticket-meta">
          <span>${escapeHtml(TYPE_LABELS[ticket.type] || ticket.type)}</span>
          <time datetime="${escapeHtml(ticket.createdAt)}">${escapeHtml(formatDate(ticket.createdAt))}</time>
        </span>
      </button>`;
  }

  renderTicketContext(ticket) {
    if (ticket.type === "ACCOUNT_RECOVERY") {
      return `
        <div class="support-context-card">
          <p class="support-context-title">Dữ liệu phục vụ xác minh tài khoản</p>
          <dl class="support-context-grid">
            <div><dt>Email tài khoản cần khôi phục</dt><dd>${escapeHtml(ticket.relatedEmail || "Chưa cung cấp")}</dd></div>
            <div><dt>Email liên hệ yêu cầu</dt><dd>${escapeHtml(ticket.requesterEmail)}</dd></div>
            <div><dt>Họ tên người yêu cầu</dt><dd>${escapeHtml(ticket.requesterName)}</dd></div>
            <div><dt>Số điện thoại</dt><dd>${escapeHtml(ticket.requesterPhone || "Chưa cung cấp")}</dd></div>
          </dl>
          <p class="support-security-note"><i class="ph ph-shield-check"></i> Không yêu cầu hoặc lưu mật khẩu dạng văn bản. Chỉ khôi phục sau quy trình xác minh quyền sở hữu tài khoản.</p>
        </div>`;
    }

    if (ticket.type === "ORDER_REFUND" || ticket.type === "RETURN") {
      return `
        <div class="support-context-card">
          <p class="support-context-title">Thông tin đơn hàng</p>
          <dl class="support-context-grid">
            <div><dt>Mã đơn hàng</dt><dd>${escapeHtml(ticket.orderNumber || "Chưa cung cấp")}</dd></div>
            <div><dt>Email người đặt</dt><dd>${escapeHtml(ticket.requesterEmail)}</dd></div>
            <div><dt>Số điện thoại</dt><dd>${escapeHtml(ticket.requesterPhone || "Chưa cung cấp")}</dd></div>
          </dl>
        </div>`;
    }

    return `
      <div class="support-context-card">
        <p class="support-context-title">Thông tin người gửi</p>
        <dl class="support-context-grid">
          <div><dt>Họ tên</dt><dd>${escapeHtml(ticket.requesterName)}</dd></div>
          <div><dt>Email</dt><dd>${escapeHtml(ticket.requesterEmail)}</dd></div>
          <div><dt>Số điện thoại</dt><dd>${escapeHtml(ticket.requesterPhone || "Chưa cung cấp")}</dd></div>
        </dl>
      </div>`;
  }

  renderMessages(messages = []) {
    if (!messages.length) {
      return '<p class="text-sm text-slate-400">Chưa có trao đổi nào.</p>';
    }
    return messages
      .map(
        (message) => `
          <article class="support-message ${message.isInternal ? "is-internal" : ""}">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <strong>${escapeHtml(message.authorName)}</strong>
              <span>${message.isInternal ? "Ghi chú nội bộ" : "Trao đổi khách hàng"} · ${escapeHtml(formatDate(message.createdAt))}</span>
            </div>
            <p>${escapeHtml(message.body)}</p>
          </article>`,
      )
      .join("");
  }

  async open(id) {
    this.selectedId = id;
    const root = document.getElementById("support-desk-detail");
    root.innerHTML =
      '<div class="support-empty-state"><i class="ph ph-spinner-gap"></i><h3>Đang mở hồ sơ...</h3></div>';
    document
      .querySelectorAll("[data-ticket-id]")
      .forEach((button) =>
        button.classList.toggle("is-selected", button.dataset.ticketId === id),
      );

    try {
      const ticket = await this.service.get(id);
      const availableStatuses = this.isAdmin
        ? STATUS_OPTIONS
        : STATUS_OPTIONS.filter(
            (status) => !["APPROVED", "REJECTED"].includes(status),
          );
      const statusOptions = availableStatuses
        .map(
          (status) => `
            <option value="${status}" ${ticket.status === status ? "selected" : ""}>
              ${escapeHtml(STATUS_LABELS[status])}
            </option>`,
        )
        .join("");
      const canRestore =
        this.isAdmin &&
        ticket.type === "ACCOUNT_RECOVERY" &&
        ticket.status === "APPROVED";

      root.innerHTML = `
        <div class="support-detail-header">
          <div class="min-w-0">
            <p class="support-ticket-number">${escapeHtml(ticket.ticketNumber)} · ${escapeHtml(TYPE_LABELS[ticket.type] || ticket.type)}</p>
            <h2>${escapeHtml(ticket.subject)}</h2>
            <p>Tiếp nhận ${escapeHtml(formatDate(ticket.createdAt))}</p>
          </div>
          <label class="support-status-control">Trạng thái
            <select id="support-ticket-status">${statusOptions}</select>
          </label>
        </div>
        <div class="support-detail-body">
          ${this.renderTicketContext(ticket)}
          <section class="support-description">
            <h3>Nội dung yêu cầu</h3>
            <p>${escapeHtml(ticket.description)}</p>
          </section>
          <section class="support-conversation">
            <div class="flex items-center justify-between gap-3">
              <h3>Lịch sử trao đổi</h3>
              <span>${ticket.messages?.length || 0} nội dung</span>
            </div>
            <div class="mt-3 space-y-3">${this.renderMessages(ticket.messages)}</div>
          </section>
          <form id="support-staff-reply" class="support-reply-form">
            <div>
              <h3>Phản hồi yêu cầu</h3>
              <p>Phản hồi công khai sẽ được gửi đến email ${escapeHtml(ticket.requesterEmail)}.</p>
            </div>
            <label class="support-reply-mode">Loại nội dung
              <select name="replyMode">
                <option value="public">Phản hồi qua email cho khách hàng</option>
                <option value="internal">Ghi chú nội bộ (không gửi email)</option>
              </select>
            </label>
            <textarea name="body" required minlength="2" maxlength="4000" placeholder="Nhập nội dung phản hồi hoặc ghi chú xử lý..."></textarea>
            <div class="flex flex-wrap items-center justify-between gap-3">
              <span class="text-xs text-slate-400">Tối đa 4.000 ký tự</span>
              <button type="submit" class="admin-button admin-button-primary"><i class="ph ph-paper-plane-tilt"></i> Gửi phản hồi</button>
            </div>
          </form>
          ${
            canRestore
              ? `
            <div class="support-restore-panel">
              <div><strong>Yêu cầu đã được Admin phê duyệt</strong><p>Chỉ tiếp tục nếu quy trình xác minh quyền sở hữu đã hoàn tất.</p></div>
              <button type="button" data-restore-account class="admin-button admin-button-primary">Khôi phục tài khoản</button>
            </div>`
              : ""
          }
        </div>`;
    } catch (error) {
      root.innerHTML = `
        <div class="support-error-state">
          <i class="ph ph-warning-circle"></i>
          <strong>Không thể mở phiếu</strong>
          <span>${escapeHtml(error.message || "Vui lòng thử lại.")}</span>
        </div>`;
    }
  }

  async reply(event) {
    event.preventDefault();
    const form = event.target;
    const data = new FormData(form);
    const isInternal = data.get("replyMode") === "internal";
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;

    try {
      const result = await this.service.reply(
        this.selectedId,
        String(data.get("body") || ""),
        isInternal,
      );
      await this.open(this.selectedId);
      if (isInternal) {
        window.toast?.success(
          "Đã lưu ghi chú",
          "Nội dung chỉ hiển thị trong Support Desk.",
        );
      } else if (result.emailSent) {
        window.toast?.success(
          "Đã gửi phản hồi",
          "Email phản hồi đã được đưa vào hàng đợi gửi đến khách hàng.",
        );
      } else {
        window.toast?.error(
          "Đã lưu nhưng chưa gửi email",
          "Tin nhắn đã được lưu trong phiếu. Hàng đợi email chưa xác nhận tiếp nhận, cần kiểm tra cấu hình gửi thư.",
        );
      }
    } catch (error) {
      button.disabled = false;
      window.toast?.error(
        "Không thể gửi phản hồi",
        error.message || "Vui lòng thử lại.",
      );
    }
  }

  async changeStatus(status) {
    try {
      await this.service.updateStatus(this.selectedId, status);
      await Promise.all([
        this.load(),
        this.open(this.selectedId),
        this.loadSummary(),
      ]);
      window.toast?.success(
        "Đã cập nhật trạng thái",
        STATUS_LABELS[status] || status,
      );
    } catch (error) {
      window.toast?.error(
        "Không thể cập nhật trạng thái",
        error.message || "Vui lòng thử lại.",
      );
      await this.open(this.selectedId);
    }
  }

  async setAgentAccess(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await this.service.setAgentAccess(
        String(data.get("email") || ""),
        data.get("enabled") === "true",
      );
      window.toast?.success(
        "Đã cập nhật quyền",
        "Quyền hỗ trợ viên đã được cập nhật.",
      );
      form.reset();
    } catch (error) {
      window.toast?.error(
        "Không thể cập nhật quyền",
        error.message || "Vui lòng kiểm tra tài khoản.",
      );
    }
  }

  async restore() {
    if (
      !this.isAdmin ||
      !window.confirm(
        "Chỉ xác nhận khi đã hoàn tất xác minh quyền sở hữu tài khoản. Tiếp tục khôi phục?",
      )
    ) {
      return;
    }

    try {
      await this.service.restoreAccount(this.selectedId);
      window.toast?.success(
        "Đã khôi phục tài khoản",
        "Phiếu hỗ trợ đã được hoàn tất.",
      );
      await Promise.all([
        this.load(),
        this.loadSummary(),
        this.open(this.selectedId),
      ]);
    } catch (error) {
      window.toast?.error(
        "Không thể khôi phục",
        error.message || "Vui lòng kiểm tra trạng thái phê duyệt.",
      );
    }
  }
}
