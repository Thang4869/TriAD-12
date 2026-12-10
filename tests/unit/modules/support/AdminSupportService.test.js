import { describe, expect, it, vi } from "vitest";
import { AdminSupportService } from "../../../../src/modules/support/AdminSupportService.js";

describe("AdminSupportService", () => {
  it("omits empty filters so the API receives only supported query values", () => {
    const api = { get: vi.fn().mockResolvedValue({ tickets: [] }) };
    const service = new AdminSupportService(api);

    service.list(1, 20, { status: "", type: "", search: "" });

    expect(api.get).toHaveBeenCalledWith("/admin/support", {
      page: 1,
      limit: 20,
    });
  });

  it("passes category, status, and requester search filters to the API", () => {
    const api = { get: vi.fn().mockResolvedValue({ tickets: [] }) };
    const service = new AdminSupportService(api);

    service.list(2, 20, {
      status: "OPEN",
      type: "ACCOUNT_RECOVERY",
      search: "contact@example.com",
    });

    expect(api.get).toHaveBeenCalledWith("/admin/support", {
      page: 2,
      limit: 20,
      status: "OPEN",
      type: "ACCOUNT_RECOVERY",
      search: "contact@example.com",
    });
  });

  it("loads the aggregate dashboard summary from its dedicated endpoint", () => {
    const api = { get: vi.fn().mockResolvedValue({ total: 0 }) };
    const service = new AdminSupportService(api);

    service.summary();

    expect(api.get).toHaveBeenCalledWith("/admin/support/summary");
  });
});
