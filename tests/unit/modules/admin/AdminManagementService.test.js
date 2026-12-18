import { describe, expect, it, vi } from "vitest";
import { AdminManagementService } from "../../../../src/modules/admin/AdminManagementService.js";

describe("AdminManagementService", () => {
  const createService = () => {
    const api = {
      get: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
      post: vi.fn(),
    };
    return { service: new AdminManagementService(api), api };
  };

  it("loads paginated admin orders", () => {
    const { service, api } = createService();
    service.getOrders(2, 25);
    expect(api.get).toHaveBeenCalledWith("/orders/admin/all", {
      page: 2,
      limit: 25,
    });
  });

  it("updates an order through the protected admin endpoint", () => {
    const { service, api } = createService();
    service.updateOrderStatus("order-1", "PROCESSING");
    expect(api.patch).toHaveBeenCalledWith("/orders/admin/order-1/status", {
      status: "PROCESSING",
    });
  });

  it("loads paginated admin reviews and deletes a selected review", () => {
    const { service, api } = createService();
    service.getReviews(3, 15);
    const prismaReviewId = "cmj5h5b0s0000v7s0m4c0d0e1";
    service.deleteReview(prismaReviewId);
    expect(api.get).toHaveBeenCalledWith("/reviews/admin/all", {
      page: 3,
      limit: 15,
    });
    expect(api.delete).toHaveBeenCalledWith(`/reviews/${prismaReviewId}`);
  });

  it("loads, filters and manages user accounts through admin endpoints", () => {
    const { service, api } = createService();
    service.getUsers(2, 10, "member@example.com", "ACTIVE");
    service.getUser("user-1");
    service.setUserLocked("user-1", true);
    service.deleteUser("user-1");
    service.restoreUser("user-1");
    service.revokeUserSessions("user-1");

    expect(api.get).toHaveBeenCalledWith("/admin/users", {
      page: 2,
      limit: 10,
      search: "member@example.com",
      status: "ACTIVE",
    });
    expect(api.get).toHaveBeenCalledWith("/admin/users/user-1");
    expect(api.patch).toHaveBeenCalledWith("/admin/users/user-1/status", {
      locked: true,
    });
    expect(api.post).toHaveBeenNthCalledWith(
      1,
      "/admin/users/user-1/delete",
      {},
    );
    expect(api.post).toHaveBeenNthCalledWith(
      2,
      "/admin/users/user-1/restore",
      {},
    );
    expect(api.post).toHaveBeenNthCalledWith(
      3,
      "/admin/users/user-1/revoke-sessions",
      {},
    );
  });

  it("loads audit records with a bounded page size", () => {
    const { service, api } = createService();
    service.getAuditLogs(1, 50);
    expect(api.get).toHaveBeenCalledWith("/admin/audit-logs", {
      page: 1,
      limit: 50,
    });
  });
});
