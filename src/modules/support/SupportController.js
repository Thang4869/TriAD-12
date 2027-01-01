import { SupportService } from "./SupportService.js";

const LABELS = {
  ACCOUNT_RECOVERY: "Khôi phục tài khoản",
  ORDER_REFUND: "Hoàn tiền",
  RETURN: "Trả hàng / đổi hàng",
  VOUCHER: "Voucher và ưu đãi",
  OTHER: "Yêu cầu khác",
};
const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
const parseCopiedCredentials = (value) => {
  const text = String(value ?? "");
  const ticketNumber = text.match(/SUP-\d{4}-[A-Z0-9]{8}/i)?.[0]?.toUpperCase();
  const accessToken =
    text.match(
      /(?:mã\s*truy\s*cập(?:\s*bí\s*mật)?|access\s*token)\s*[:：]\s*([A-Za-z0-9_-]{32,128})/i,
    )?.[1] || text.match(/\b[A-Za-z0-9_-]{43}\b/)?.[0];
  return ticketNumber && accessToken ? { ticketNumber, accessToken } : null;
};

export class SupportController {
  constructor(service = new SupportService()) {
    this.service = service;
    this.lookupRequestSequence = 0;
    this.isCreatingTicket = false;
  }

  init() {
    document
      .getElementById("support-create-form")
      ?.addEventListener("submit", (event) => this.submit(event));
    document
      .getElementById("support-lookup-form")
      ?.addEventListener("submit", (event) => this.lookup(event));
    document
      .getElementById("support-lookup-form")
      ?.addEventListener("paste", (event) => this.handleCredentialPaste(event));
    document
      .getElementById("support-reply-form")
      ?.addEventListener("submit", (event) => this.reply(event));
  }

  async submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit]");
    if (this.isCreatingTicket) return;
    this.isCreatingTicket = true;
    if (button) button.disabled = true;
    try {
      const payload = Object.fromEntries(new FormData(form));
      const result = await this.service.create(payload);
      this.showCreatedDialog(result, payload.email);
      form.reset();
    } catch (error) {
      window.toast?.error(
        "Không thể gửi yêu cầu",
        error.message || "Vui lòng thử lại.",
      );
    } finally {
      this.isCreatingTicket = false;
      if (button) button.disabled = false;
    }
  }

  showCreatedDialog(result, email) {
    const dialog = document.getElementById("support-created-dialog");
    if (!dialog) return;
    const ticketNumber = String(result.ticketNumber ?? "");
    const accessToken = String(result.accessToken ?? "");
    document.getElementById("support-created-ticket-number").textContent =
      ticketNumber;
    document.getElementById("support-created-access-token").textContent =
      accessToken;

    const emailStatus = document.getElementById("support-created-email-status");
    emailStatus.textContent = result.emailSent
      ? `✓ Đã gửi email xác nhận tạo phiếu đến ${email}.`
      : `! Phiếu đã được tạo nhưng email xác nhận chưa gửi được đến ${email}. Vui lòng lưu mã bên dưới.`;
    emailStatus.style.cssText = result.emailSent
      ? "margin-top:16px;padding:12px;border:1px solid #a7f3d0;border-radius:10px;background:#ecfdf5;color:#065f46"
      : "margin-top:16px;padding:12px;border:1px solid #fcd34d;border-radius:10px;background:#fffbeb;color:#92400e";

    dialog.hidden = false;
    dialog.style.display = "flex";
    const close = () => {
      dialog.hidden = true;
      dialog.style.display = "none";
      document.getElementById("support-created-ticket-number").textContent = "";
      document.getElementById("support-created-access-token").textContent = "";
      document.getElementById("support-created-email-status").textContent = "";
      copyButton.onclick = null;
      dialog.onkeydown = null;
      document
        .getElementById("support-create-form")
        ?.querySelector('button[type="submit"]')
        ?.focus();
    };
    const closeButton = dialog.querySelector("[data-support-dialog-close]");
    closeButton.onclick = close;
    dialog.onkeydown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      const buttons = [...dialog.querySelectorAll("button:not([disabled])")];
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (!first) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const copyButton = dialog.querySelector("[data-support-copy-credentials]");
    copyButton.textContent = "Sao chép cả hai mã";
    copyButton.onclick = async () => {
      try {
        await navigator.clipboard.writeText(
          `Mã phiếu: ${ticketNumber}\nMã truy cập bí mật: ${accessToken}`,
        );
        copyButton.textContent = "Đã sao chép cả hai mã";
        window.toast?.success(
          "Đã sao chép",
          "Dán vào một trong hai ô tra cứu để tự điền cả hai mã.",
        );
      } catch {
        window.toast?.error(
          "Không thể sao chép",
          "Trình duyệt chưa cấp quyền truy cập clipboard.",
        );
      }
    };
    closeButton.focus();
  }

  handleCredentialPaste(event) {
    const credentials = parseCopiedCredentials(
      event.clipboardData?.getData("text"),
    );
    if (!credentials) return;
    event.preventDefault();
    const form = event.currentTarget;
    form.elements.namedItem("ticketNumber").value = credentials.ticketNumber;
    form.elements.namedItem("accessToken").value = credentials.accessToken;
    window.toast?.success(
      "Đã điền thông tin tra cứu",
      "Mã phiếu và mã truy cập đã được điền tự động.",
    );
  }

  async lookup(event) {
    event.preventDefault();
    const requestSequence = ++this.lookupRequestSequence;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const ticket = await this.service.lookup(
        data.ticketNumber,
        data.accessToken,
      );
      if (requestSequence !== this.lookupRequestSequence) return;

      document.getElementById("support-ticket-result").innerHTML =
        `<div class="rounded-xl border p-5"><div class="flex justify-between gap-2"><strong>${escapeHtml(ticket.ticketNumber)}</strong><span class="text-sm">${escapeHtml(ticket.status)}</span></div><h3 class="mt-2 font-semibold">${escapeHtml(ticket.subject)}</h3><p class="mt-1 text-sm text-slate-500">${escapeHtml(LABELS[ticket.type] || ticket.type)}</p><div class="mt-4 space-y-3">${ticket.messages.map((message) => `<div class="rounded-lg bg-slate-50 p-3"><p class="text-xs text-slate-500">${escapeHtml(message.authorName)}</p><p class="mt-1 whitespace-pre-wrap text-sm">${escapeHtml(message.body)}</p></div>`).join("")}</div><form id="support-reply-form" class="mt-4 space-y-2"><input type="hidden" name="ticketNumber" value="${escapeHtml(ticket.ticketNumber)}"><input type="hidden" name="accessToken" value="${escapeHtml(data.accessToken)}"><textarea name="body" required minlength="2" maxlength="4000" class="w-full rounded-lg border p-3" placeholder="Gửi thêm thông tin..."></textarea><button type="submit" class="rounded-lg bg-black px-4 py-2 text-white">Gửi phản hồi</button></form></div>`;
      document
        .getElementById("support-reply-form")
        ?.addEventListener("submit", (replyEvent) => this.reply(replyEvent));
    } catch (error) {
      if (requestSequence !== this.lookupRequestSequence) return;
      const message = error?.status === 429
        ? "Bạn đã thử tra cứu quá nhiều lần. Vui lòng chờ rồi thử lại."
        : error?.status === 0 || error?.status >= 500
          ? "Không thể kết nối hoặc máy chủ đang gặp sự cố. Vui lòng thử lại."
          : "Không tìm thấy phiếu hoặc mã truy cập không chính xác.";
      document.getElementById("support-ticket-result").textContent = message;
    }
  }

  async reply(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    if (button?.disabled) return;
    const lookupSequence = this.lookupRequestSequence;

    if (button) button.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(form));
      await this.service.reply(data.ticketNumber, data.accessToken, data.body);
      window.toast?.success(
        "Đã gửi phản hồi",
        "Nội dung đã được bổ sung vào phiếu hỗ trợ.",
      );
      if (lookupSequence === this.lookupRequestSequence && document.getElementById("support-reply-form") === form) {
        document.getElementById("support-lookup-form")?.requestSubmit();
      }
    } catch (error) {
      window.toast?.error(
        "Không thể gửi phản hồi",
        error.message || "Vui lòng thử lại.",
      );
    } finally {
      if (button) button.disabled = false;
    }
  }
}
