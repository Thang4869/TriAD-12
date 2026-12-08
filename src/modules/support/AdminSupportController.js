import { AdminSupportService } from "./AdminSupportService.js";
import { authService } from "../auth/AuthService.js";
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const statuses = ["OPEN", "IN_PROGRESS", "WAITING_FOR_USER", "APPROVED", "REJECTED", "RESOLVED", "CLOSED"];
export class AdminSupportController {
  constructor(service = new AdminSupportService()) { this.service = service; this.selectedId = null; }
  async init() {
    document.getElementById("support-agent-management")?.classList.toggle("hidden", authService.getCurrentUser()?.role !== "ADMIN");
    document.getElementById("support-agent-access-form")?.addEventListener("submit", (e) => void this.setAgentAccess(e));
    document.getElementById("support-desk-filter")?.addEventListener("change", () => this.load());
    document.getElementById("support-desk-list")?.addEventListener("click", (e) => { const b=e.target.closest("[data-ticket-id]"); if(b) void this.open(b.dataset.ticketId); });
    document.getElementById("support-desk-detail")?.addEventListener("submit", (e) => { if(e.target.id==="support-staff-reply") void this.reply(e); });
    document.getElementById("support-desk-detail")?.addEventListener("click", (e) => { if(e.target.closest("[data-restore-account]")) void this.restore(); });
    document.getElementById("support-desk-detail")?.addEventListener("change", (e) => { if(e.target.id==="support-ticket-status") void this.changeStatus(e.target.value); });
    await this.load();
  }
  async load() {
    const root=document.getElementById("support-desk-list"); if(!root) return;
    root.textContent="Đang tải phiếu hỗ trợ...";
    try {
      const result=await this.service.list(1,50,document.getElementById("support-desk-filter")?.value || "");
      root.innerHTML=(result.tickets || []).map(t=>`<button type="button" data-ticket-id="${esc(t.id)}" class="w-full rounded-xl border p-4 text-left hover:bg-slate-50"><div class="flex justify-between gap-2"><strong>${esc(t.ticketNumber)}</strong><span class="text-xs">${esc(t.status)}</span></div><p class="mt-1 font-medium">${esc(t.subject)}</p><p class="mt-1 text-xs text-slate-500">${esc(t.requesterName)} · ${esc(t.requesterEmail)}</p></button>`).join("") || "Chưa có phiếu hỗ trợ.";
    } catch(error) { root.textContent=error.message || "Không thể tải danh sách phiếu."; }
  }
  async open(id) {
    this.selectedId=id; const root=document.getElementById("support-desk-detail"); root.textContent="Đang tải chi tiết...";
    try {
      const t=await this.service.get(id); const admin=authService.getCurrentUser()?.role==="ADMIN";
      root.innerHTML=`<div class="flex flex-wrap items-center justify-between gap-3"><div><p class="text-xs text-slate-500">${esc(t.ticketNumber)} · ${esc(t.type)}</p><h2 class="mt-1 text-xl font-bold">${esc(t.subject)}</h2></div><select id="support-ticket-status" class="rounded-lg border p-2">${statuses.map(s=>`<option value="${s}" ${s===t.status?"selected":""}>${s}</option>`).join("")}</select></div><div class="mt-3 text-sm text-slate-600">${esc(t.requesterName)} · ${esc(t.requesterEmail)}<br>Liên quan: ${esc(t.relatedEmail || "—")} · Đơn hàng: ${esc(t.orderNumber || "—")}</div><p class="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">${esc(t.description)}</p><div class="mt-4 space-y-3">${t.messages.map(m=>`<div class="rounded-lg border p-3"><p class="text-xs text-slate-500">${esc(m.authorName)} ${m.isInternal?"· Ghi chú nội bộ":""}</p><p class="mt-1 whitespace-pre-wrap text-sm">${esc(m.body)}</p></div>`).join("")}</div><form id="support-staff-reply" class="mt-5 space-y-3"><textarea name="body" required minlength="2" maxlength="4000" class="w-full rounded-lg border p-3" placeholder="Phản hồi người gửi hoặc ghi chú nội bộ"></textarea><label class="flex items-center gap-2 text-sm"><input type="checkbox" name="isInternal"> Ghi chú nội bộ (người gửi không nhìn thấy)</label><button class="rounded-lg bg-black px-4 py-2 text-white">Gửi phản hồi</button></form>${admin && t.type==="ACCOUNT_RECOVERY" && t.status==="APPROVED" ? '<button data-restore-account class="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-white">Khôi phục tài khoản đã xác minh</button>' : ""}`;
    } catch(error) { root.textContent=error.message || "Không thể tải phiếu."; }
  }
  async reply(event) {
    event.preventDefault(); const form=event.currentTarget; const data=new FormData(form);
    try { await this.service.reply(this.selectedId,data.get("body"),data.get("isInternal")==="on"); await this.open(this.selectedId); window.toast?.success("Đã gửi phản hồi","Phiếu hỗ trợ đã được cập nhật."); }
    catch(error) { window.toast?.error("Không thể gửi phản hồi",error.message || "Vui lòng thử lại."); }
  }
  async changeStatus(status) {
    try { await this.service.updateStatus(this.selectedId,status); await this.load(); await this.open(this.selectedId); }
    catch(error) { window.toast?.error("Không thể cập nhật trạng thái",error.message || "Vui lòng thử lại."); }
  }
  async setAgentAccess(event) {
    event.preventDefault(); const form=event.currentTarget; const data=new FormData(form);
    try { await this.service.setAgentAccess(data.get("email"), data.get("enabled") === "true"); window.toast?.success("Access updated", "Support role has been updated."); form.reset(); }
    catch(error) { window.toast?.error("Access update failed", error.message || "Check the user account."); }
  }
  async restore() {
    if(!window.confirm("Đã xác minh quyền sở hữu tài khoản và muốn khôi phục?")) return;
    try { await this.service.restoreAccount(this.selectedId); window.toast?.success("Đã khôi phục tài khoản","Phiếu hỗ trợ đã hoàn tất."); await this.load(); await this.open(this.selectedId); }
    catch(error) { window.toast?.error("Không thể khôi phục",error.message || "Vui lòng kiểm tra trạng thái phê duyệt."); }
  }
}
