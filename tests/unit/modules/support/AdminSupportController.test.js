// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminSupportController } from "../../../../src/modules/support/AdminSupportController.js";
import { authService } from "../../../../src/modules/auth/AuthService.js";

const ticket = {
  id: "ticket-1",
  ticketNumber: "SUP-2026-ABCD1234",
  type: "ACCOUNT_RECOVERY",
  subject: "Khôi phục tài khoản",
  requesterName: "Nguyen Van A",
  requesterEmail: "contact@example.com",
  requesterPhone: "0900000000",
  relatedEmail: "account@example.com",
  orderNumber: null,
  description: "Tôi không thể truy cập tài khoản đã đăng ký trước đây.",
  status: "OPEN",
  createdAt: "2026-12-10T01:00:00.000Z",
  messages: [],
};

const createService = () => ({
  summary: vi.fn().mockResolvedValue({
    total: 8,
    byStatus: { OPEN: 3, IN_PROGRESS: 2, WAITING_FOR_USER: 1 },
    byType: { ACCOUNT_RECOVERY: 4, ORDER_REFUND: 2, RETURN: 1, OTHER: 1 },
  }),
  list: vi.fn().mockResolvedValue({
    tickets: [{ ...ticket, messages: [...ticket.messages] }],
    total: 1,
    page: 1,
    limit: 20,
    totalPages: 1,
  }),
  get: vi.fn().mockResolvedValue({ ...ticket, messages: [...ticket.messages] }),
  reply: vi.fn().mockResolvedValue({ emailSent: true }),
  updateStatus: vi.fn().mockResolvedValue({ status: "IN_PROGRESS" }),
  restoreAccount: vi.fn().mockResolvedValue({}),
  archive: vi.fn().mockResolvedValue({}),
  archiveCompleted: vi.fn().mockResolvedValue({ archivedCount: 4 }),
  restoreArchived: vi.fn().mockResolvedValue({}),
  setAgentAccess: vi.fn().mockResolvedValue({}),
});

describe("AdminSupportController production ticket workspace", () => {
  let service;

  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    vi.spyOn(authService, "getCurrentUser").mockReturnValue({
      role: "ADMIN",
    });
    service = createService();
    document.body.innerHTML = `
      <details id="support-agent-management"></details>
      <form id="support-agent-access-form"></form>
      <nav id="support-type-filters">
        <button data-support-type="" aria-pressed="true"></button>
        <button data-support-type="ACCOUNT_RECOVERY" aria-pressed="false"></button>
      </nav>
      <nav id="support-status-filters"><button data-support-status="" aria-pressed="true"></button><button data-support-status="OPEN" aria-pressed="false"></button></nav>
      <input id="support-search">
      <button id="support-refresh"></button>
      <nav id="support-view-modes">
        <button data-support-view="kanban" aria-pressed="true"></button>
        <button data-support-view="list" aria-pressed="false"></button>
        <button data-support-view="grouped" aria-pressed="false"></button>
      </nav>
      <nav id="support-archive-views">
        <button data-support-archive-view="active" aria-pressed="true"></button>
        <button data-support-archive-view="archived" aria-pressed="false"></button>
      </nav>
      <span id="support-kpi-archived"></span>
      <button id="support-prev-page"></button>
      <button id="support-next-page"></button>
      <span id="support-result-count"></span>
      <span id="support-page-label"></span>
      <span id="support-kpi-total"></span>
      <span id="support-kpi-open"></span>
      <span id="support-kpi-progress"></span>
      <span id="support-kpi-waiting"></span>
      <span data-type-count="ALL"></span>
      <span data-type-count="ACCOUNT_RECOVERY"></span>
      <div id="support-desk-list"></div>
      <section id="support-desk-detail"></section>
    `;
    window.toast = { success: vi.fn(), error: vi.fn() };
  });

  it("loads dashboard KPIs and server-filtered tickets", async () => {
    const controller = new AdminSupportController(service);
    await controller.init();

    expect(service.summary).toHaveBeenCalledOnce();
    expect(service.list).toHaveBeenCalledWith(1, 80, {
      type: "",
      status: "",
      search: "",
      archived: false,
    });
    expect(document.getElementById("support-kpi-total").textContent).toBe("8");
    expect(document.getElementById("support-kpi-open").textContent).toBe("3");
    expect(document.getElementById("support-kpi-progress").textContent).toBe(
      "2",
    );
    expect(document.getElementById("support-kpi-waiting").textContent).toBe(
      "1",
    );
    expect(document.getElementById("support-desk-list").textContent).toContain(
      "SUP-2026-ABCD1234",
    );
  });

  it.each(["resolve", "reject"])(
    "keeps the latest summary when an older request completes with %s",
    async (completion) => {
      const controller = new AdminSupportController(service);
      let completeOlder;
      service.summary.mockImplementationOnce(
        () => new Promise((resolve, reject) => {
          completeOlder = completion === "resolve" ? resolve : reject;
        }),
      );

      const older = controller.loadSummary();
      const newer = controller.loadSummary();
      await newer;
      expect(document.getElementById("support-kpi-total").textContent).toBe("8");
      expect(document.getElementById("support-kpi-open").textContent).toBe("3");

      completeOlder(
        completion === "resolve"
          ? { total: 1, byStatus: { OPEN: 1 }, byType: {} }
          : new Error("Stale summary failure"),
      );
      await older;

      expect(document.getElementById("support-kpi-total").textContent).toBe("8");
      expect(document.getElementById("support-kpi-open").textContent).toBe("3");
      expect(window.toast.error).not.toHaveBeenCalled();
    },
  );

  it("ignores stale ticket detail responses when a newer ticket opens", async () => {
    const requests = new Map();
    service.get.mockImplementation(
      (id) =>
        new Promise((resolve, reject) => {
          requests.set(id, { resolve, reject });
        }),
    );
    const controller = new AdminSupportController(service);

    const openingA = controller.open("ticket-a");
    const openingB = controller.open("ticket-b");
    const ticketB = { ...ticket, id: "ticket-b", subject: "Ticket B" };
    const ticketA = { ...ticket, id: "ticket-a", subject: "Ticket A" };

    requests.get("ticket-b").resolve(ticketB);
    await openingB;
    requests.get("ticket-a").resolve(ticketA);
    await openingA;

    const detail = document.getElementById("support-desk-detail");
    expect(controller.selectedId).toBe("ticket-b");
    expect(detail.textContent).toContain("Ticket B");
    expect(detail.textContent).not.toContain("Ticket A");
  });

  it("ignores a stale ticket detail failure after a newer ticket opens", async () => {
    const requests = new Map();
    service.get.mockImplementation(
      (id) =>
        new Promise((resolve, reject) => {
          requests.set(id, { resolve, reject });
        }),
    );
    const controller = new AdminSupportController(service);

    const openingA = controller.open("ticket-a");
    const openingB = controller.open("ticket-b");
    requests.get("ticket-b").resolve({
      ...ticket,
      id: "ticket-b",
      subject: "Ticket B",
    });
    await openingB;
    requests.get("ticket-a").reject(new Error("Stale request failed"));
    await openingA;

    const detail = document.getElementById("support-desk-detail");
    expect(controller.selectedId).toBe("ticket-b");
    expect(detail.textContent).toContain("Ticket B");
    expect(detail.textContent).not.toContain("Stale request failed");
    expect(detail.querySelector(".support-error-state")).toBeNull();
  });

  it("does not restore ticket details after the selection is cleared", async () => {
    let resolveTicket;
    service.get.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveTicket = resolve;
        }),
    );
    const controller = new AdminSupportController(service);

    const opening = controller.open(ticket.id);
    controller.clearSelection();
    resolveTicket(ticket);
    await opening;

    const detail = document.getElementById("support-desk-detail");
    expect(controller.selectedId).toBeNull();
    expect(detail.querySelector(".support-empty-state")).not.toBeNull();
    expect(detail.textContent).toContain("Chọn một phiếu yêu cầu");
    expect(detail.textContent).not.toContain(ticket.subject);
  });

  it("filters the queue by request category without mixing other ticket types", async () => {
    const controller = new AdminSupportController(service);
    await controller.init();
    const categoryButton = document.querySelector(
      '[data-support-type="ACCOUNT_RECOVERY"]',
    );

    categoryButton.click();
    await vi.waitFor(() =>
      expect(service.list).toHaveBeenLastCalledWith(1, 80, {
        type: "ACCOUNT_RECOVERY",
        status: "",
        search: "",
        archived: false,
      }),
    );
    expect(categoryButton.getAttribute("aria-pressed")).toBe("true");
  });

  it("filters tickets with compact status chips", async () => {
    const controller = new AdminSupportController(service);
    await controller.init();
    document.querySelector('[data-support-status="OPEN"]').click();
    await vi.waitFor(() =>
      expect(service.list).toHaveBeenLastCalledWith(1, 80, {
        type: "",
        status: "OPEN",
        search: "",
        archived: false,
      }),
    );
    expect(
      document
        .querySelector('[data-support-status="OPEN"]')
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("switches between kanban, list and grouped views and persists the choice", async () => {
    const controller = new AdminSupportController(service);
    await controller.init();

    document.querySelector('[data-support-view="list"]').click();
    await vi.waitFor(() => {
      expect(
        document
          .getElementById("support-desk-list")
          .querySelector(".support-list-view"),
      ).not.toBeNull();
    });
    expect(window.localStorage.getItem("triad_support_view")).toBe("list");
    expect(
      document
        .querySelector('[data-support-view="list"]')
        .getAttribute("aria-pressed"),
    ).toBe("true");

    document.querySelector('[data-support-view="grouped"]').click();
    await vi.waitFor(() => {
      expect(
        document
          .getElementById("support-desk-list")
          .querySelector(".support-grouped-view"),
      ).not.toBeNull();
    });
  });

  it("switches to the archive without losing the selected queue filters", async () => {
    const controller = new AdminSupportController(service);
    await controller.init();

    document.querySelector('[data-support-archive-view="archived"]').click();

    await vi.waitFor(() => {
      expect(service.list).toHaveBeenLastCalledWith(1, 80, {
        type: "",
        status: "",
        search: "",
        archived: true,
      });
    });
    expect(
      document
        .querySelector('[data-support-archive-view="archived"]')
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("archives a completed ticket only after explicit confirmation", async () => {
    service.get.mockResolvedValue({ ...ticket, status: "RESOLVED" });
    window.confirm = vi.fn().mockReturnValue(true);
    const controller = new AdminSupportController(service);
    await controller.open(ticket.id);

    expect(document.querySelector("[data-archive-ticket]")).not.toBeNull();
    await controller.archiveTicket();

    expect(service.archive).toHaveBeenCalledWith(ticket.id);
    expect(window.toast.success).toHaveBeenCalledWith(
      "Đã lưu trữ",
      expect.any(String),
    );
  });

  it("archives every completed ticket through the dedicated bulk endpoint", async () => {
    window.confirm = vi.fn().mockReturnValue(true);
    const controller = new AdminSupportController(service);
    await controller.init();
    await controller.archiveCompletedTickets();

    expect(service.archiveCompleted).toHaveBeenCalledOnce();
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(window.toast.success).toHaveBeenCalledWith(
      "Đã lưu trữ phiếu hoàn tất",
      "Đã lưu trữ 4 phiếu.",
    );
  });

  it("serializes archive and restore mutations for the same ticket", async () => {
    let resolveArchive;
    let resolveRestore;
    service.archive.mockImplementationOnce(
      () => new Promise((resolve) => { resolveArchive = resolve; }),
    );
    service.restoreArchived.mockImplementationOnce(
      () => new Promise((resolve) => { resolveRestore = resolve; }),
    );
    window.confirm = vi.fn().mockReturnValue(true);
    const controller = new AdminSupportController(service);
    controller.selectedId = ticket.id;

    const archiving = controller.archiveTicket();
    await controller.restoreArchived();
    expect(service.archive).toHaveBeenCalledOnce();
    expect(service.restoreArchived).not.toHaveBeenCalled();
    resolveArchive({});
    await archiving;
    expect(controller.pendingArchiveMutations.size).toBe(0);

    controller.selectedId = ticket.id;
    const restoring = controller.restoreArchived();
    await controller.archiveTicket();
    expect(service.restoreArchived).toHaveBeenCalledOnce();
    expect(service.archive).toHaveBeenCalledOnce();
    resolveRestore({});
    await restoring;
    expect(controller.pendingArchiveMutations.size).toBe(0);

    controller.selectedId = ticket.id;
    await controller.archiveTicket();
    expect(service.archive).toHaveBeenCalledTimes(2);
  });

  it.each(["archiveTicket", "restoreArchived"])(
    "blocks %s and status updates while the other mutation is pending",
    async (archiveMethod) => {
      let resolveStatus;
      let resolveArchive;
      service.updateStatus.mockImplementationOnce(
        () => new Promise((resolve) => { resolveStatus = resolve; }),
      );
      service[archiveMethod === "archiveTicket" ? "archive" : "restoreArchived"].mockImplementationOnce(
        () => new Promise((resolve) => { resolveArchive = resolve; }),
      );
      window.confirm = vi.fn().mockReturnValue(true);
      const controller = new AdminSupportController(service);
      controller.tickets = [{ ...ticket, status: "OPEN" }];
      controller.selectedId = ticket.id;
      const endpoint = archiveMethod === "archiveTicket" ? "archive" : "restoreArchived";

      const statusUpdate = controller.changeStatus("RESOLVED");
      await controller[archiveMethod]();
      expect(service[endpoint]).not.toHaveBeenCalled();
      resolveStatus({});
      await statusUpdate;
      expect(controller.pendingStatusUpdates.size).toBe(0);

      controller.selectedId = ticket.id;
      const archiveUpdate = controller[archiveMethod]();
      await controller.changeStatus("CLOSED");
      expect(service.updateStatus).toHaveBeenCalledOnce();
      resolveArchive({});
      await archiveUpdate;
      expect(controller.pendingArchiveMutations.size).toBe(0);

      controller.selectedId = ticket.id;
      await controller.changeStatus("CLOSED");
      expect(service.updateStatus).toHaveBeenCalledTimes(2);
    },
  );

  it("restores archived tickets to the active queue", async () => {
    service.get.mockResolvedValue({
      ...ticket,
      status: "RESOLVED",
      archivedAt: "2026-12-01T00:00:00.000Z",
    });
    const controller = new AdminSupportController(service);
    await controller.open(ticket.id);

    expect(document.querySelector("[data-restore-archive]")).not.toBeNull();
    expect(document.getElementById("support-staff-reply")).toBeNull();
    await controller.restoreArchived();

    expect(service.restoreArchived).toHaveBeenCalledWith(ticket.id);
    expect(window.toast.success).toHaveBeenCalledWith(
      "Đã khôi phục",
      expect.any(String),
    );
  });

  it.each([
    ["archiveTicket", "archive", "RESOLVED"],
    ["restoreArchived", "restoreArchived", "RESOLVED"],
  ])("keeps a newer selection after %s finishes", async (method, endpoint, status) => {
    let resolveMutation;
    service[endpoint].mockImplementation(() => new Promise((resolve) => {
      resolveMutation = resolve;
    }));
    service.get.mockImplementation(async (id) => ({ ...ticket, id, status }));
    window.confirm = vi.fn().mockReturnValue(true);
    const controller = new AdminSupportController(service);
    await controller.init();
    await controller.open("ticket-a");

    const mutation = controller[method]();
    await controller.open("ticket-b");
    resolveMutation({});
    await mutation;

    expect(service[endpoint]).toHaveBeenCalledWith("ticket-a");
    expect(controller.selectedId).toBe("ticket-b");
    expect(document.getElementById("support-desk-detail").textContent)
      .toContain(ticket.subject);
  });

  it("prevents overlapping status writes for the same ticket", async () => {
    let resolveStatus;
    service.updateStatus.mockImplementation(() => new Promise((resolve) => {
      resolveStatus = resolve;
    }));
    const controller = new AdminSupportController(service);
    await controller.init();

    const first = controller.changeStatus("IN_PROGRESS", ticket.id);
    await controller.changeStatus("WAITING_FOR_USER", ticket.id);
    expect(service.updateStatus).toHaveBeenCalledTimes(1);
    resolveStatus({ status: "IN_PROGRESS" });
    await first;

    expect(controller.pendingStatusUpdates.size).toBe(0);
  });

  it("updates a ticket when its card is dragged to another Kanban lane", async () => {
    const controller = new AdminSupportController(service);
    await controller.init();
    const board = document.getElementById("support-desk-list");
    const card = board.querySelector('[data-ticket-id="ticket-1"]');
    const lane = board.querySelector('[data-status-lane="IN_PROGRESS"]');
    const transfer = {
      value: "",
      setData(_type, value) {
        this.value = value;
      },
      getData() {
        return this.value;
      },
    };
    const start = new Event("dragstart", { bubbles: true, cancelable: true });
    Object.defineProperty(start, "dataTransfer", { value: transfer });
    card.dispatchEvent(start);
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", { value: transfer });
    lane.dispatchEvent(drop);

    await vi.waitFor(() =>
      expect(service.updateStatus).toHaveBeenCalledWith(
        "ticket-1",
        "IN_PROGRESS",
      ),
    );
    expect(service.list).toHaveBeenCalledOnce();
    await vi.waitFor(() =>
      expect(
        board.querySelector(
          '[data-status-lane="IN_PROGRESS"] [data-ticket-id="ticket-1"]',
        ),
      ).not.toBeNull(),
    );
  });
  it("shows account-recovery identity fields and warns staff not to collect passwords", async () => {
    const controller = new AdminSupportController(service);
    await controller.open(ticket.id);

    const detail = document.getElementById("support-desk-detail");
    expect(detail.textContent).toContain("account@example.com");
    expect(detail.textContent).toContain("0900000000");
    expect(detail.textContent).toContain("Không yêu cầu hoặc lưu mật khẩu");
    expect(detail.textContent).toContain("Phản hồi qua email cho khách hàng");
    expect(detail.textContent).toContain("Ghi chú nội bộ");
  });

  it("sends a public response through the email-backed staff reply endpoint", async () => {
    const controller = new AdminSupportController(service);
    await controller.init();
    await controller.open(ticket.id);

    const form = document.getElementById("support-staff-reply");
    form.elements.namedItem("body").value = "Chúng tôi đã tiếp nhận yêu cầu.";
    form.elements.namedItem("replyMode").value = "public";
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );

    await vi.waitFor(() =>
      expect(service.reply).toHaveBeenCalledWith(
        ticket.id,
        "Chúng tôi đã tiếp nhận yêu cầu.",
        false,
      ),
    );
    await vi.waitFor(() =>
      expect(window.toast.success).toHaveBeenCalledWith(
        "Đã gửi phản hồi",
        expect.stringContaining("được đưa vào hàng đợi"),
      ),
    );
  });

  it("submits only one reply for overlapping submissions and releases the guard", async () => {
    let resolveReply;
    service.reply.mockImplementationOnce(
      () => new Promise((resolve) => { resolveReply = resolve; }),
    );
    const controller = new AdminSupportController(service);
    await controller.init();
    await controller.open(ticket.id);
    const form = document.getElementById("support-staff-reply");
    form.elements.namedItem("body").value = "Duplicate reply guard.";
    const event = { preventDefault: vi.fn(), target: form };

    const first = controller.reply(event);
    await controller.reply(event);
    expect(service.reply).toHaveBeenCalledTimes(1);
    expect(form.querySelector('button[type="submit"]').disabled).toBe(true);
    resolveReply({ emailSent: true });
    await first;

    expect(controller.pendingReplies.size).toBe(0);
    const refreshedForm = document.getElementById("support-staff-reply");
    refreshedForm.elements.namedItem("body").value = "Follow-up reply.";
    await controller.reply({ preventDefault: vi.fn(), target: refreshedForm });
    expect(service.reply).toHaveBeenCalledTimes(2);
  });

  it("keeps a reply bound to its original ticket when staff switches tickets", async () => {
    let resolveReply;
    service.reply.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveReply = resolve;
        }),
    );
    const controller = new AdminSupportController(service);
    await controller.init();
    await controller.open(ticket.id);
    const reopenTicket = vi.spyOn(controller, "open");

    const form = document.getElementById("support-staff-reply");
    form.elements.namedItem("body").value = "Reply for the original ticket.";
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
    await vi.waitFor(() => expect(service.reply).toHaveBeenCalledOnce());

    controller.selectedId = "ticket-2";
    resolveReply({ emailSent: true });
    await vi.waitFor(() => expect(window.toast.success).toHaveBeenCalledOnce());

    expect(service.reply).toHaveBeenCalledWith(
      ticket.id,
      "Reply for the original ticket.",
      false,
    );
    expect(reopenTicket).not.toHaveBeenCalled();
    expect(controller.selectedId).toBe("ticket-2");
  });

  it("stores an internal note without sending a customer email", async () => {
    const controller = new AdminSupportController(service);
    await controller.init();
    await controller.open(ticket.id);

    const form = document.getElementById("support-staff-reply");
    form.elements.namedItem("body").value = "Chờ kiểm tra dữ liệu tài khoản.";
    form.elements.namedItem("replyMode").value = "internal";
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );

    await vi.waitFor(() =>
      expect(service.reply).toHaveBeenCalledWith(
        ticket.id,
        "Chờ kiểm tra dữ liệu tài khoản.",
        true,
      ),
    );
    await vi.waitFor(() =>
      expect(window.toast.success).toHaveBeenCalledWith(
        "Đã lưu ghi chú",
        expect.stringContaining("chỉ hiển thị trong Support Desk"),
      ),
    );
  });

  it("reports when a public reply is saved but the email queue is unavailable", async () => {
    service.reply.mockResolvedValue({ emailSent: false });
    const controller = new AdminSupportController(service);
    await controller.init();
    await controller.open(ticket.id);

    const form = document.getElementById("support-staff-reply");
    form.elements.namedItem("body").value = "Chúng tôi đã tiếp nhận yêu cầu.";
    form.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );

    await vi.waitFor(() =>
      expect(window.toast.error).toHaveBeenCalledWith(
        "Đã lưu nhưng chưa gửi email",
        expect.any(String),
      ),
    );
  });

  it("restores the captured ticket and refreshes it as RESOLVED after API success", async () => {
    const approvedTicket = { ...ticket, status: "APPROVED" };
    const resolvedTicket = { ...ticket, status: "RESOLVED" };
    service.get
      .mockResolvedValueOnce(approvedTicket)
      .mockResolvedValueOnce(resolvedTicket);
    service.list.mockResolvedValue({
      tickets: [resolvedTicket],
      total: 1,
      page: 1,
      limit: 80,
      totalPages: 1,
    });
    window.confirm = vi.fn().mockReturnValue(true);

    const controller = new AdminSupportController(service);
    await controller.open(ticket.id);
    await controller.restore();

    expect(service.restoreAccount).toHaveBeenCalledWith(ticket.id);
    expect(service.list).toHaveBeenCalled();
    expect(service.summary).toHaveBeenCalled();
    expect(service.get).toHaveBeenLastCalledWith(ticket.id);
    expect(document.getElementById("support-ticket-status").value).toBe(
      "RESOLVED",
    );
    expect(window.toast.success).toHaveBeenCalledOnce();
    expect(window.toast.error).not.toHaveBeenCalled();
  });

  it("does not report a false failure after the restore API succeeds", async () => {
    window.confirm = vi.fn().mockReturnValue(true);
    const controller = new AdminSupportController(service);
    controller.selectedId = ticket.id;

    await controller.restore();

    expect(service.restoreAccount).toHaveBeenCalledWith(ticket.id);
    expect(window.toast.success).toHaveBeenCalledOnce();
    expect(window.toast.error).not.toHaveBeenCalled();
  });

  it("reports a real restore API failure without showing success", async () => {
    service.restoreAccount.mockRejectedValue(new Error("Restore rejected"));
    window.confirm = vi.fn().mockReturnValue(true);
    const controller = new AdminSupportController(service);
    controller.selectedId = ticket.id;

    await controller.restore();

    expect(window.toast.error).toHaveBeenCalledOnce();
    expect(window.toast.error.mock.calls[0][1]).toBe("Restore rejected");
    expect(window.toast.success).not.toHaveBeenCalled();
  });
  it.each(["success", "failure"])(
    "ignores a stale list %s while a new search is debouncing",
    async (outcome) => {
      vi.useFakeTimers();
      try {
        const controller = new AdminSupportController(service);
        await controller.init();
        let resolveList;
        let rejectList;
        service.list.mockImplementationOnce(
          () => new Promise((resolve, reject) => {
            resolveList = resolve;
            rejectList = reject;
          }),
        );
        const oldLoad = controller.load();
        const search = document.getElementById("support-search");
        search.value = "new search";
        search.dispatchEvent(new Event("input", { bubbles: true }));
        const board = document.getElementById("support-desk-list");
        const pendingMarkup = board.innerHTML;

        if (outcome === "success") {
          resolveList({ tickets: [{ ...ticket, subject: "Stale result" }], total: 1 });
        } else {
          rejectList(new Error("Stale list failure"));
        }
        await oldLoad;
        expect(board.innerHTML).toBe(pendingMarkup);

        service.list.mockResolvedValueOnce({
          tickets: [{ ...ticket, subject: "New search result" }],
          total: 1,
          totalPages: 1,
        });
        await vi.advanceTimersByTimeAsync(280);
        expect(service.list).toHaveBeenLastCalledWith(
          1, 80, expect.objectContaining({ search: "new search" }),
        );
        expect(board.textContent).toContain("New search result");
      } finally {
        vi.useRealTimers();
      }
    },
  );
});
