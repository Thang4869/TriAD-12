// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getProducts: vi.fn(),
  deleteProduct: vi.fn(),
  restoreProduct: vi.fn(),
  isAuthenticated: true,
  getCurrentUser: vi.fn(() => ({ role: "ADMIN" })),
}));

vi.mock("../../../../src/modules/admin/AdminService.js", () => ({
  AdminService: class {
    getProducts = mocks.getProducts;
    deleteProduct = mocks.deleteProduct;
    restoreProduct = mocks.restoreProduct;
  },
}));

vi.mock("../../../../src/modules/auth/AuthService.js", () => ({
  authService: {
    get isAuthenticated() {
      return mocks.isAuthenticated;
    },
    getCurrentUser: mocks.getCurrentUser,
  },
}));

import { AdminProductController } from "../../../../src/modules/admin/AdminProductController.js";

describe("AdminProductController", () => {
  let controller;

  beforeEach(() => {
    document.body.innerHTML =
      '<input id="admin-products-search"><div id="admin-products-board"></div>';
    mocks.getProducts.mockReset();
    mocks.deleteProduct.mockReset();
    mocks.restoreProduct.mockReset();
    mocks.getProducts.mockResolvedValue({ products: [] });
    mocks.isAuthenticated = true;
    mocks.getCurrentUser.mockReturnValue({ role: "ADMIN" });
    controller = new AdminProductController();
  });

  it("escapes untrusted product text and attributes", () => {
    controller.products = [
      {
        id: 'p-1" onmouseover="alert(1)',
        name: "<img src=x onerror=alert(1)>",
        slug: '"><script>alert(1)</script>',
        category: "<svg onload=alert(1)>",
        price: 120000,
        stock: 3,
        isActive: true,
        images: ["https://cdn.example.test/product.png"],
      },
    ];

    controller.renderBoard();

    const tbody = document.getElementById("admin-products-board");
    expect(tbody.querySelector("script")).toBeNull();
    expect(tbody.querySelector("svg")).toBeNull();
    expect(tbody.querySelector("img[onerror]")).toBeNull();
    expect(tbody.querySelector("[onmouseover]")).toBeNull();
    expect(tbody.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(tbody.textContent).toContain("<svg onload=alert(1)>");
    expect(tbody.querySelector('[data-action="edit"]').dataset.id).toBe(
      'p-1" onmouseover="alert(1)',
    );
  });

  it("rejects dangerous image URL schemes", () => {
    controller.products = [
      {
        id: "p-2",
        name: "Product",
        slug: "product",
        category: "Kitchen",
        price: 10,
        stock: 1,
        isActive: true,
        images: ["javascript:alert(1)"],
      },
    ];

    controller.renderBoard();

    expect(
      document.querySelector("#admin-products-board img").getAttribute("src"),
    ).toBe("https://via.placeholder.com/40");
  });

  it("keeps valid HTTPS image URLs and product actions", () => {
    controller.products = [
      {
        id: "p-3",
        name: "Pan",
        slug: "pan",
        category: "Kitchen",
        price: 250000,
        stock: 5,
        isActive: false,
        images: ["https://cdn.example.test/pan.png"],
      },
    ];

    controller.renderBoard();

    const image = document.querySelector("#admin-products-board img");
    expect(image.getAttribute("src")).toBe("https://cdn.example.test/pan.png");
    expect(document.querySelector('[data-action="restore"]').dataset.id).toBe(
      "p-3",
    );
  });

  it("renders API errors as text instead of HTML", async () => {
    mocks.getProducts.mockRejectedValue(
      new Error('<img src=x onerror="alert(1)">'),
    );
    await controller.loadProducts();
    const board = document.getElementById("admin-products-board");
    expect(board.querySelector("img")).toBeNull();
    expect(board.textContent).toContain('<img src=x onerror="alert(1)">');
  });
  it("renders products as searchable cards grouped by active state", () => {
    controller.products = [
      {
        id: "p-active",
        name: "Pan",
        slug: "pan",
        category: "Kitchen",
        price: 250000,
        stock: 2,
        isActive: true,
        images: ["https://cdn.example.test/pan.png"],
      },
      {
        id: "p-hidden",
        name: "Cup",
        slug: "cup",
        category: "Dining",
        price: 50000,
        stock: 8,
        isActive: false,
        images: [],
      },
    ];
    controller.renderBoard();

    expect(
      document.querySelector(
        '[data-product-lane="active"] [data-product-id="p-active"]',
      ),
    ).not.toBeNull();
    expect(
      document.querySelector(
        '[data-product-lane="hidden"] [data-product-id="p-hidden"]',
      ),
    ).not.toBeNull();
    expect(document.querySelector(".is-low-stock").textContent).toContain(
      "Sắp hết hàng",
    );

    document.getElementById("admin-products-search").value = "cup";
    document
      .getElementById("admin-products-search")
      .dispatchEvent(new Event("input", { bubbles: true }));
    expect(document.querySelector('[data-product-id="p-active"]')).toBeNull();
    expect(
      document.querySelector('[data-product-id="p-hidden"]'),
    ).not.toBeNull();
  });

  it("loads product data into the Kanban board", async () => {
    mocks.getProducts.mockResolvedValue({
      products: [
        {
          id: "p-4",
          name: "Bottle",
          slug: "bottle",
          category: "Drinkware",
          price: 90000,
          stock: 12,
          isActive: true,
          images: [],
        },
      ],
    });
    await controller.loadProducts();
    expect(document.querySelector('[data-product-id="p-4"]')).not.toBeNull();
  });

  it("shows API errors as text in the product board", async () => {
    mocks.getProducts.mockRejectedValue(
      new Error('<img src=x onerror="alert(1)">'),
    );
    await controller.loadProducts();
    const board = document.getElementById("admin-products-board");
    expect(board.querySelector("img")).toBeNull();
    expect(board.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it("hides a product when its card is dropped into the hidden lane", async () => {
    controller.products = [
      {
        id: "p-5",
        name: "Plate",
        slug: "plate",
        category: "Dining",
        price: 10000,
        stock: 4,
        isActive: true,
        images: [],
      },
    ];
    controller.renderBoard();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const board = document.getElementById("admin-products-board");
    const card = board.querySelector('[data-product-id="p-5"]');
    const lane = board.querySelector('[data-product-lane="hidden"]');
    const transfer = { getData: vi.fn(() => "p-5") };
    const event = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: transfer });
    lane.dispatchEvent(event);
    await vi.waitFor(() =>
      expect(mocks.deleteProduct).toHaveBeenCalledWith("p-5"),
    );
    expect(card).not.toBeNull();
  });
  it("continues rendering an empty product state", () => {
    controller.products = [];
    controller.renderBoard();

    expect(
      document.querySelector("#admin-products-board").textContent,
    ).toContain("Không tìm thấy sản phẩm phù hợp");
  });
});
