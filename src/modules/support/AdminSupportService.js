import { apiService } from "../../shared/services/api.service.js";

export class AdminSupportService {
  constructor(api = apiService) {
    this.api = api;
  }

  list(page = 1, limit = 20, filters = {}) {
    const params = { page, limit };
    if (filters.status) params.status = filters.status;
    if (filters.type) params.type = filters.type;
    if (filters.search) params.search = filters.search;
    if (filters.archived) params.archived = "true";
    return this.api.get("/admin/support", params);
  }

  summary() {
    return this.api.get("/admin/support/summary");
  }

  get(id) {
    return this.api.get(`/admin/support/${id}`);
  }

  reply(id, body, isInternal = false) {
    return this.api.post(`/admin/support/${id}/messages`, {
      body,
      isInternal,
    });
  }

  updateStatus(id, status, assignedToId) {
    return this.api.patch(`/admin/support/${id}/status`, {
      status,
      ...(assignedToId ? { assignedToId } : {}),
    });
  }

  archive(id) {
    return this.api.patch(`/admin/support/${id}/archive`, {});
  }

  archiveCompleted() {
    return this.api.patch("/admin/support/archive-completed", {});
  }

  restoreArchived(id) {
    return this.api.patch(`/admin/support/${id}/restore-archive`, {});
  }

  restoreAccount(id) {
    return this.api.post(`/admin/support/${id}/restore-account`, {});
  }

  setAgentAccess(email, enabled) {
    return this.api.put("/admin/support/agents", { email, enabled });
  }
}
