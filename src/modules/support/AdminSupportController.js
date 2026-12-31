import "../../styles/components/admin-dashboard.css";
import "../../styles/components/admin-operations.css";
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
const PAGE_SIZE = 80;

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
    this.filters = { type: "", status: "", search: "", archived: false };
    const savedView = (() => {
      try {
        return window.localStorage.getItem("triad_support_view");
      } catch {
        return null;
      }
    })();
    this.viewMode = ["kanban", "list", "grouped"].includes(savedView)
      ? savedView
      : "kanban";
    this.loadSequence = 0;
    this.summaryRequestSequence = 0;
    this.detailRequestSequence = 0;
    this.pendingStatusUpdates = new Set();
    this.pendingReplies = new Set();
    this.pendingArchiveMutations = new Set();
    this.searchTimer = null;
    this.isAdmin = authService.getCurrentUser()?.role === "ADMIN";
  }

  async init() {
    document
      .getElementById("admin-agent-nav-link")
      ?.classList.toggle("hidden", !this.isAdmin);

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
      .getElementById("support-status-filters")
      ?.addEventListener("click", (event) => {
        const button = event.target.closest("[data-support-status]");
        if (!button) return;
        this.filters.status = button.dataset.supportStatus || "";
        this.page = 1;
        this.clearSelection();
        this.updateStatusFilterState();
        void this.load();
      });

    document
      .getElementById("support-search")
      ?.addEventListener("input", (event) => {
        this.filters.search = event.currentTarget.value.trim();
        // Invalidate pending list responses before the debounced request starts.
        this.loadSequence += 1;
        this.page = 1;
        this.clearSelection();
        window.clearTimeout(this.searchTimer);
        this.searchTimer = window.setTimeout(() => void this.load(), 280);
      });

    document
      .getElementById("support-view-modes")
      ?.addEventListener("click", (event) => {
        const button = event.target.closest("[data-support-view]");
        if (!button) return;
        this.viewMode = button.dataset.supportView;
        try {
          window.localStorage.setItem("triad_support_view", this.viewMode);
        } catch {
          /* session-only preference */
        }
        this.updateViewModeState();
        void this.load();
      });

    document
      .getElementById("support-archive-views")
      ?.addEventListener("click", (event) => {
        const button = event.target.closest("[data-support-archive-view]");
        if (!button) return;
        this.filters.archived =
          button.dataset.supportArchiveView === "archived";
        this.page = 1;
        this.clearSelection();
        document
          .querySelectorAll("[data-support-archive-view]")
          .forEach((item) => {
            const active = item === button;
            item.classList.toggle("is-active", active);
            item.setAttribute("aria-pressed", String(active));
          });
        void this.load();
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

    const board = document.getElementById("support-desk-list");
    board?.addEventListener("click", (event) => {
      if (event.target.closest("[data-archive-completed]")) {
        void this.archiveCompletedTickets();
        return;
      }
      if (event.target.closest("[data-archive-ticket]")) {
        void this.archiveTicket();
        return;
      }
      if (event.target.closest("[data-restore-archive]")) {
        void this.restoreArchived();
        return;
      }
      const button = event.target.closest("[data-ticket-id]");
      if (button) void this.open(button.dataset.ticketId);
    });
    board?.addEventListener("dragstart", (event) => {
      if (this.filters.archived) return;
      const card = event.target.closest("[data-ticket-id]");
      if (!card) return;
      event.dataTransfer?.setData("text/plain", card.dataset.ticketId);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
      card.classList.add("is-dragging");
    });
    board?.addEventListener("dragend", (event) => {
      event.target.closest("[data-ticket-id]")?.classList.remove("is-dragging");
      board
        .querySelectorAll("[data-status-lane]")
        .forEach((lane) => lane.classList.remove("is-drop-target"));
    });
    board?.addEventListener("dragover", (event) => {
      const lane = event.target.closest("[data-status-lane]");
      if (!lane) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      lane.classList.add("is-drop-target");
    });
    board?.addEventListener("dragleave", (event) => {
      const lane = event.target.closest("[data-status-lane]");
      if (lane && !lane.contains(event.relatedTarget))
        lane.classList.remove("is-drop-target");
    });
    board?.addEventListener("drop", (event) => {
      const lane = event.target.closest("[data-status-lane]");
      if (!lane) return;
      event.preventDefault();
      lane.classList.remove("is-drop-target");
      const ticketId = event.dataTransfer?.getData("text/plain");
      const nextStatus = lane.dataset.statusLane;
      if (!ticketId || !nextStatus) return;
      const card = [...board.querySelectorAll("[data-ticket-id]")].find(
        (item) => item.dataset.ticketId === ticketId,
      );
      const currentStatus = card?.dataset.ticketStatus;
      const isAlreadyClosed = [
        "APPROVED",
        "REJECTED",
        "RESOLVED",
        "CLOSED",
      ].includes(currentStatus);
      if (
        currentStatus === nextStatus ||
        (nextStatus === "CLOSED" && isAlreadyClosed)
      ) {
        return;
      }
      void this.changeStatus(nextStatus, ticketId);
    });

    const detail = document.getElementById("support-desk-detail");
    detail?.addEventListener("submit", (event) => {
      if (event.target.id === "support-staff-reply") void this.reply(event);
    });
    detail?.addEventListener("click", (event) => {
      if (event.target.closest("[data-restore-account]")) void this.restore();
      if (event.target.closest("[data-archive-ticket]"))
        void this.archiveTicket();
      if (event.target.closest("[data-restore-archive]"))
        void this.restoreArchived();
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
    const sequence = ++this.summaryRequestSequence;
    try {
      const summary = await this.service.summary();
      if (sequence !== this.summaryRequestSequence) return;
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
      const archiveCount = document.getElementById("support-kpi-archived");
      if (archiveCount)
        archiveCount.textContent = String(summary.archived ?? 0);

      document.querySelectorAll("[data-type-count]").forEach((element) => {
        const type = element.dataset.typeCount;
        element.textContent = String(
          type === "ALL" ? (summary.total ?? 0) : (summary.byType?.[type] ?? 0),
        );
      });
    } catch (error) {
      if (sequence !== this.summaryRequestSequence) return;
      window.toast?.error(
        "Không thể tải thống kê",
        error.message || "Vui lòng thử tải lại.",
      );
    }
  }

  clearSelection() {
    this.detailRequestSequence += 1;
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

  updateStatusFilterState() {
    document.querySelectorAll("[data-support-status]").forEach((button) => {
      const active =
        (button.dataset.supportStatus || "") === this.filters.status;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  updateViewModeState() {
    document.querySelectorAll("[data-support-view]").forEach((button) => {
      const active = button.dataset.supportView === this.viewMode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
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

      this.tickets = result.tickets || [];
      root.innerHTML = this.renderBoard(this.tickets);
      this.updateViewModeState();
      this.updateTypeFilterState();
      this.updateStatusFilterState();
      if (this.selectedId) {
        root.querySelectorAll("[data-ticket-id]").forEach((card) => {
          card.classList.toggle(
            "is-selected",
            card.dataset.ticketId === this.selectedId,
          );
        });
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

  renderBoard(tickets) {
    if (!tickets.length) {
      return '<div class="support-empty-list"><i class="ph ph-tray" aria-hidden="true"></i><strong>Không tìm thấy phiếu phù hợp</strong><span>Thử thay đổi nhóm hoặc từ khóa tìm kiếm.</span></div>';
    }
    if (this.viewMode === "list") return this.renderList(tickets);
    if (this.viewMode === "grouped") return this.renderGrouped(tickets);

    const lanes = this.filters.archived
      ? [{ status: "ARCHIVE", title: "Kho lưu trữ", icon: "ph-archive-box" }]
      : [
          { status: "OPEN", title: "Mới tiếp nhận", icon: "ph-inbox" },
          {
            status: "IN_PROGRESS",
            title: "Đang xử lý",
            icon: "ph-spinner-gap",
          },
          {
            status: "WAITING_FOR_USER",
            title: "Chờ khách hàng",
            icon: "ph-hourglass-medium",
          },
          { status: "CLOSED", title: "Hoàn tất", icon: "ph-check-circle" },
        ];
    const laneMarkup = lanes
      .map((lane) => {
        const laneTickets = tickets.filter((ticket) =>
          lane.status === "ARCHIVE"
            ? true
            : lane.status === "CLOSED"
              ? ["APPROVED", "REJECTED", "RESOLVED", "CLOSED"].includes(
                  ticket.status,
                )
              : ticket.status === lane.status,
        );
        const cards = laneTickets.length
          ? laneTickets.map((ticket) => this.renderTicketCard(ticket)).join("")
          : this.filters.archived
            ? '<div class="support-kanban-empty">Kho lưu trữ đang trống</div>'
            : '<div class="support-kanban-empty">Thả phiếu vào đây</div>';
        return (
          '<section class="support-kanban-lane" data-status-lane="' +
          lane.status +
          '" aria-label="' +
          lane.title +
          '">' +
          '<header class="support-kanban-lane-header"><span><i class="ph ' +
          lane.icon +
          '" aria-hidden="true"></i>' +
          lane.title +
          '</span><span class="support-kanban-count">' +
          laneTickets.length +
          "</span>" +
          (lane.status === "CLOSED" && this.isAdmin && !this.filters.archived
            ? '<button type="button" class="support-archive-all" data-archive-completed>Lưu trữ tất cả</button>'
            : "") +
          "</header>" +
          '<div class="support-kanban-cards">' +
          cards +
          "</div></section>"
        );
      })
      .join("");
    return '<div class="support-kanban-board">' + laneMarkup + "</div>";
  }

  renderList(tickets) {
    const rows = tickets
      .map(
        (ticket) => `
      <tr data-ticket-row="${escapeHtml(ticket.id)}">
        <td><button type="button" data-ticket-id="${escapeHtml(ticket.id)}" class="support-list-ticket-link">${escapeHtml(ticket.ticketNumber)}</button></td>
        <td><strong>${escapeHtml(ticket.subject)}</strong><small>${escapeHtml(ticket.requesterName)} · ${escapeHtml(ticket.requesterEmail)}</small></td>
        <td>${escapeHtml(TYPE_LABELS[ticket.type] || ticket.type)}</td>
        <td><span class="support-status ${statusClass(ticket.status)}">${escapeHtml(STATUS_LABELS[ticket.status] || ticket.status)}</span></td>
        <td><time datetime="${escapeHtml(ticket.createdAt)}">${escapeHtml(formatDate(ticket.createdAt))}</time></td>
      </tr>`,
      )
      .join("");
    return `<div class="support-list-view"><table><thead><tr><th>Mã phiếu</th><th>Yêu cầu</th><th>Phân loại</th><th>Trạng thái</th><th>Tiếp nhận</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  renderGrouped(tickets) {
    const groups = Object.entries(TYPE_LABELS)
      .map(([type, label]) => {
        const items = tickets.filter((ticket) => ticket.type === type);
        if (!items.length) return "";
        return `<section class="support-grouped-section">
        <header><h4>${escapeHtml(label)}</h4><span>${items.length}</span></header>
        <div class="support-grouped-cards">${items.map((ticket) => this.renderTicketCard(ticket)).join("")}</div>
      </section>`;
      })
      .join("");
    return `<div class="support-grouped-view">${groups}</div>`;
  }

  renderTicketCard(ticket) {
    const selected = ticket.id === this.selectedId;
    return `
      <button type="button" draggable="${this.filters.archived ? "false" : "true"}" data-ticket-status="${escapeHtml(ticket.status)}" data-ticket-id="${escapeHtml(ticket.id)}"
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
    const sequence = ++this.detailRequestSequence;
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
      if (sequence !== this.detailRequestSequence) return;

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
      const isArchived = Boolean(ticket.archivedAt);
      const canArchive =
        !isArchived &&
        ["RESOLVED", "CLOSED", "REJECTED"].includes(ticket.status);

      root.innerHTML = `
        <div class="support-detail-header">
          <div class="min-w-0">
            <p class="support-ticket-number">${escapeHtml(ticket.ticketNumber)} · ${escapeHtml(TYPE_LABELS[ticket.type] || ticket.type)}</p>
            <h2>${escapeHtml(ticket.subject)}</h2>
            <p>Tiếp nhận ${escapeHtml(formatDate(ticket.createdAt))}</p>
          </div>
          <label class="support-status-control">Trạng thái
            <select id="support-ticket-status" ${isArchived ? "disabled" : ""}>${statusOptions}</select>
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
          ${isArchived ? '<div class="support-archive-notice">Phiếu đang được lưu trữ. Hãy khôi phục để tiếp tục thao tác.</div>' : ""}
          ${canArchive ? '<div class="support-archive-actions"><button type="button" data-archive-ticket class="admin-button admin-button-secondary"><i class="ph ph-archive-box"></i> Lưu trữ phiếu</button></div>' : ""}
          ${isArchived ? '<div class="support-archive-actions"><button type="button" data-restore-archive class="admin-button admin-button-primary"><i class="ph ph-arrow-counter-clockwise"></i> Khôi phục khỏi kho</button></div>' : ""}
          ${
            isArchived
              ? ""
              : `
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
            </form>`
          }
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
      if (sequence !== this.detailRequestSequence) return;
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
    const ticketId = this.selectedId;
    const form = event.target;
    if (!ticketId || this.pendingReplies.has(ticketId)) return;
    const data = new FormData(form);
    const isInternal = data.get("replyMode") === "internal";
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    this.pendingReplies.add(ticketId);

    try {
      const result = await this.service.reply(
        ticketId,
        String(data.get("body") || ""),
        isInternal,
      );
      if (this.selectedId === ticketId) await this.open(ticketId);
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
      window.toast?.error(
        "Không thể gửi phản hồi",
        error.message || "Vui lòng thử lại.",
      );
    } finally {
      this.pendingReplies.delete(ticketId);
      button.disabled = false;
    }
  }

  async changeStatus(status, ticketId = this.selectedId) {
    if (this.filters.archived || !ticketId || this.pendingStatusUpdates.has(ticketId) || this.pendingArchiveMutations.has(ticketId)) return;
    const ticket = this.tickets?.find((item) => item.id === ticketId);
    if (!ticket) return;

    const previousStatus = ticket.status;
    if (previousStatus === status) return;
    this.pendingStatusUpdates.add(ticketId);
    try {
      await this.service.updateStatus(ticketId, status);
      ticket.status = status;
      this.updateTicketCard(ticket);
      if (this.selectedId === ticketId) await this.open(ticketId);
      await this.loadSummary();
      window.toast?.success(
        "Đã cập nhật trạng thái",
        STATUS_LABELS[status] || status,
      );
    } catch (error) {
      ticket.status = previousStatus;
      window.toast?.error(
        "Không thể cập nhật trạng thái",
        error.message || "Vui lòng thử lại.",
      );
      if (this.selectedId === ticketId) await this.open(ticketId);
    } finally {
      this.pendingStatusUpdates.delete(ticketId);
    }
  }

  updateTicketCard(ticket) {
    const board = document.getElementById("support-desk-list");
    if (!board || this.viewMode !== "kanban") {
      if (board && this.viewMode === "list") {
        const row = board.querySelector(`[data-ticket-row="${ticket.id}"]`);
        const status = row?.querySelector(".support-status");
        if (status) {
          status.className = `support-status ${statusClass(ticket.status)}`;
          status.textContent = STATUS_LABELS[ticket.status] || ticket.status;
        }
      }
      return;
    }

    const currentCard = board.querySelector(`[data-ticket-id="${ticket.id}"]`);
    if (!currentCard) return;
    const targetStatus = [
      "APPROVED",
      "REJECTED",
      "RESOLVED",
      "CLOSED",
    ].includes(ticket.status)
      ? "CLOSED"
      : ticket.status;
    const targetLane = board.querySelector(
      `[data-status-lane="${targetStatus}"] .support-kanban-cards`,
    );
    if (!targetLane) return;

    const sourceLane = currentCard.closest("[data-status-lane]");
    const sourceCards = currentCard.parentElement;
    const template = document.createElement("template");
    template.innerHTML = this.renderTicketCard(ticket).trim();
    const replacement = template.content.firstElementChild;
    currentCard.replaceWith(replacement);
    targetLane.querySelector(".support-kanban-empty")?.remove();
    targetLane.append(replacement);

    if (
      sourceLane &&
      sourceLane !== targetLane.closest("[data-status-lane]") &&
      !sourceCards.querySelector("[data-ticket-id]")
    ) {
      sourceCards.innerHTML =
        '<div class="support-kanban-empty">Thả phiếu vào đây</div>';
    }

    board.querySelectorAll("[data-status-lane]").forEach((lane) => {
      const cards = lane.querySelector(".support-kanban-cards");
      const count = lane.querySelector(".support-kanban-count");
      if (count && cards)
        count.textContent = String(
          cards.querySelectorAll("[data-ticket-id]").length,
        );
    });
  }

  async archiveCompletedTickets() {
    if (!this.isAdmin || this.filters.archived) return;
    if (
      !window.confirm(
        "Lưu trữ tất cả phiếu đã hoàn tất, kể cả các phiếu ở trang khác?",
      )
    )
      return;

    const button = document.querySelector("[data-archive-completed]");
    if (button) button.disabled = true;
    try {
      const result = await this.service.archiveCompleted();
      const count = result.archivedCount ?? result.data?.archivedCount ?? 0;
      window.toast?.success(
        "Đã lưu trữ phiếu hoàn tất",
        `Đã lưu trữ ${count} phiếu.`,
      );
      this.clearSelection();
      await this.refresh();
    } catch (error) {
      if (button) button.disabled = false;
      window.toast?.error(
        "Không thể lưu trữ hàng loạt",
        error.message || "Vui lòng thử lại.",
      );
    }
  }

  async archiveTicket() {
    const ticketId = this.selectedId;
    if (!ticketId || this.pendingArchiveMutations.has(ticketId) || this.pendingStatusUpdates.has(ticketId)) return;
    if (
      !window.confirm(
        "Lưu trữ phiếu đã hoàn tất? Bạn vẫn có thể khôi phục phiếu sau này.",
      )
    )
      return;
    this.pendingArchiveMutations.add(ticketId);
    try {
      await this.service.archive(ticketId);
      if (this.selectedId === ticketId) this.clearSelection();
      await this.refresh();
      window.toast?.success(
        "Đã lưu trữ",
        "Phiếu đã được chuyển vào kho lưu trữ.",
      );
    } catch (error) {
      window.toast?.error(
        "Không thể lưu trữ phiếu",
        error.message || "Vui lòng thử lại.",
      );
    } finally {
      this.pendingArchiveMutations.delete(ticketId);
    }
  }

  async restoreArchived() {
    const ticketId = this.selectedId;
    if (!ticketId || this.pendingArchiveMutations.has(ticketId) || this.pendingStatusUpdates.has(ticketId)) return;
    this.pendingArchiveMutations.add(ticketId);
    try {
      await this.service.restoreArchived(ticketId);
      if (this.selectedId === ticketId) this.clearSelection();
      await this.refresh();
      window.toast?.success(
        "Đã khôi phục",
        "Phiếu đã trở lại hàng đợi đang hoạt động.",
      );
    } catch (error) {
      window.toast?.error(
        "Không thể khôi phục phiếu",
        error.message || "Vui lòng thử lại.",
      );
    } finally {
      this.pendingArchiveMutations.delete(ticketId);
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
      const ticketId = this.selectedId;
      await this.service.restoreAccount(ticketId);
      window.toast?.success(
        "Đã khôi phục tài khoản",
        "Phiếu hỗ trợ đã được hoàn tất.",
      );
      await Promise.all([
        this.load(),
        this.loadSummary(),
        this.selectedId === ticketId ? this.open(ticketId) : Promise.resolve(),
      ]);
    } catch (error) {
      window.toast?.error(
        "Không thể khôi phục",
        error.message || "Vui lòng kiểm tra trạng thái phê duyệt.",
      );
    }
  }
}
