import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminManagementController } from "../../../../src/modules/admin/AdminManagementController.js";
import { authService } from "../../../../src/modules/auth/AuthService.js";

vi.mock("../../../../src/modules/auth/AuthService.js", () => ({
  authService: {
    getCurrentUser: vi.fn(),
  },
}));

const createUser = (overrides = {}) => ({
  id: "user-1",
  firstName: "Test",
  lastName: "User",
  email: "test@example.com",
  phone: null,
  role: "USER",
  isVerified: true,
  is2FAEnabled: false,
  isSuspended: false,
  deletedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  _count: { orders: 2, reviews: 1 },
  ...overrides,
});

const renderDom = () => {
  document.body.innerHTML = `
    <div id="admin-management-content">
      <div id="admin-users-table"></div>
      <div id="admin-user-detail-modal" class="hidden">
        <div id="admin-user-detail-content"></div>
        <button type="button" data-close-user-detail>Đóng</button>
      </div>
    </div>
  `;
};

describe("AdminManagementController user details", () => {
  let controller;
  let service;

  beforeEach(() => {
    vi.clearAllMocks();
    renderDom();
    authService.getCurrentUser.mockReturnValue({
      id: "admin-1",
      role: "ADMIN",
    });

    service = {
      getUser: vi.fn().mockResolvedValue(createUser()),
      getUsers: vi.fn().mockResolvedValue({ users: [], total: 0 }),
      deleteUser: vi.fn().mockResolvedValue(undefined),
      restoreUser: vi.fn().mockResolvedValue(undefined),
    };
    window.toast = { success: vi.fn(), error: vi.fn() };

    controller = new AdminManagementController(service);
    controller._bindEvents();
  });

  it("shows an in-detail soft-delete action and requires explicit confirmation", async () => {
    await controller.showUserDetails("user-1");

    const detail = document.getElementById("admin-user-detail-content");
    expect(detail.textContent).toContain("Trạng thái tài khoản");
    expect(detail.querySelector("[data-open-delete-confirm]")).not.toBeNull();

    detail.querySelector("[data-open-delete-confirm]").click();
    const confirmation = detail.querySelector("#admin-user-delete-confirm");
    expect(confirmation.classList.contains("hidden")).toBe(false);
    expect(service.deleteUser).not.toHaveBeenCalled();

    confirmation.querySelector("[data-cancel-delete-confirm]").click();
    expect(confirmation.classList.contains("hidden")).toBe(true);
    expect(service.deleteUser).not.toHaveBeenCalled();

    detail.querySelector("[data-open-delete-confirm]").click();
    detail.querySelector("[data-confirm-delete-user]").click();

    await vi.waitFor(() => {
      expect(service.deleteUser).toHaveBeenCalledWith("user-1");
      expect(
        document
          .getElementById("admin-user-detail-modal")
          .classList.contains("hidden"),
      ).toBe(true);
    });
    expect(window.toast.success).toHaveBeenCalledOnce();
  });

  it("shows restore instead of delete for a soft-deleted account", async () => {
    service.getUser.mockResolvedValue(
      createUser({ deletedAt: "2026-02-01T00:00:00.000Z" }),
    );

    await controller.showUserDetails("user-1");

    const detail = document.getElementById("admin-user-detail-content");
    expect(detail.querySelector('[data-user-action="restore"]')).not.toBeNull();
    expect(detail.querySelector("[data-open-delete-confirm]")).toBeNull();
    expect(detail.querySelector("#admin-user-delete-confirm")).toBeNull();
  });

  it("does not expose account deletion for administrator or the current account", async () => {
    service.getUser.mockResolvedValue(createUser({ role: "ADMIN" }));
    await controller.showUserDetails("user-1");
    expect(
      document
        .getElementById("admin-user-detail-content")
        .querySelector("[data-open-delete-confirm]"),
    ).toBeNull();

    service.getUser.mockResolvedValue(createUser({ id: "admin-1" }));
    await controller.showUserDetails("admin-1");
    expect(
      document
        .getElementById("admin-user-detail-content")
        .querySelector("[data-open-delete-confirm]"),
    ).toBeNull();
  });
});
