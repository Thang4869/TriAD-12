import { SupportService } from "./SupportService.js";
const LABELS = { ACCOUNT_RECOVERY: "Khôi phục tài khoản", ORDER_REFUND: "Hoàn tiền", RETURN: "Trả hàng / đổi hàng", VOUCHER: "Voucher và ưu đãi", OTHER: "Yêu cầu khác" };
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export class SupportController {
  constructor(service = new SupportService()) { this.service = service; }
  init() {
    document.getElementById("support-create-form")?.addEventListener("submit", (e) => this.submit(e));
    document.getElementById("support-lookup-form")?.addEventListener("submit", (e) => this.lookup(e));
    document.getElementById("support-reply-form")?.addEventListener("submit", (e) => this.reply(e));
  }
  async submit(event) {
    event.preventDefault(); const form = event.currentTarget; const button = form.querySelector("button[type=submit]"); button.disabled = true;
    try {
      const result = await this.service.create(Object.fromEntries(new FormData(form)));
      document.getElementById("support-create-result").innerHTML = `<div class="rounded-xl border border-emerald-200 bg-emerald-50 p-5"><h3 class="font-semibold">Đã tạo phiếu hỗ trợ</h3><p class="mt-2 text-sm">Mã phiếu: <strong>${escapeHtml(result.ticketNumber)}</strong></p><p class="mt-1 text-sm">Mã truy cập bí mật (chỉ hiển thị lần này):</p><code class="mt-2 block break-all rounded bg-white p-3">${escapeHtml(result.accessToken)}</code><p class="mt-2 text-xs">Hãy lưu cả hai mã. Không chia sẻ mã truy cập.</p></div>`;
      form.reset();
    } catch (error) { window.toast?.error("Không thể gửi yêu cầu", error.message || "Vui lòng thử lại."); }
    finally { button.disabled = false; }
  }
  async lookup(event) {
    event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const ticket = await this.service.lookup(data.ticketNumber, data.accessToken);
      document.getElementById("support-ticket-result").innerHTML = `<div class="rounded-xl border p-5"><div class="flex justify-between gap-2"><strong>${escapeHtml(ticket.ticketNumber)}</strong><span class="text-sm">${escapeHtml(ticket.status)}</span></div><h3 class="mt-2 font-semibold">${escapeHtml(ticket.subject)}</h3><p class="mt-1 text-sm text-slate-500">${escapeHtml(LABELS[ticket.type] || ticket.type)}</p><div class="mt-4 space-y-3">${ticket.messages.map(m => `<div class="rounded-lg bg-slate-50 p-3"><p class="text-xs text-slate-500">${escapeHtml(m.authorName)}</p><p class="mt-1 whitespace-pre-wrap text-sm">${escapeHtml(m.body)}</p></div>`).join("")}</div><form id="support-reply-form" class="mt-4 space-y-2"><input type="hidden" name="ticketNumber" value="${escapeHtml(ticket.ticketNumber)}"><input type="hidden" name="accessToken" value="${escapeHtml(data.accessToken)}"><textarea name="body" required minlength="2" maxlength="4000" class="w-full rounded-lg border p-3" placeholder="Gửi thêm thông tin..."></textarea><button class="rounded-lg bg-black px-4 py-2 text-white">Gửi phản hồi</button></form></div>`;
      document.getElementById("support-reply-form")?.addEventListener("submit", (e) => this.reply(e));
    } catch { document.getElementById("support-ticket-result").textContent = "Không tìm thấy phiếu hoặc mã truy cập không chính xác."; }
  }
  async reply(event) {
    event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget));
    try { await this.service.reply(data.ticketNumber, data.accessToken, data.body); window.toast?.success("Đã gửi phản hồi", "Nội dung đã được bổ sung vào phiếu hỗ trợ."); document.getElementById("support-lookup-form")?.requestSubmit(); }
    catch (error) { window.toast?.error("Không thể gửi phản hồi", error.message || "Vui lòng thử lại."); }
  }
}
