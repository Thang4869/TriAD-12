import { test, expect } from "@playwright/test";

const products = [
  {
    id: "product-1",
    name: "Ceramic Pan",
    slug: "ceramic-pan",
    category: "Kitchen",
    price: 250000,
    stock: 3,
    isActive: true,
    images: ["https://cdn.example.test/pan.png"],
  },
  {
    id: "product-2",
    name: "Glass Cup",
    slug: "glass-cup",
    category: "Dining",
    price: 80000,
    stock: 24,
    isActive: false,
    images: [],
  },
];

test("Admin product board groups cards and supports drag-to-hide", async ({
  page,
}) => {
  let deleteRequested = false;

  await page.addInitScript(() => {
    sessionStorage.setItem(
      "triad_current_user",
      JSON.stringify({
        id: "admin-e2e",
        email: "admin@example.test",
        role: "ADMIN",
      }),
    );
  });

  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/auth/csrf")) {
      return route.fulfill({ json: { data: { csrfToken: "e2e-csrf" } } });
    }
    if (url.pathname.endsWith("/products/admin/all")) {
      return route.fulfill({
        json: { data: { products, total: products.length } },
      });
    }
    if (
      url.pathname.endsWith("/products/admin/product-1") &&
      route.request().method() === "DELETE"
    ) {
      deleteRequested = true;
      return route.fulfill({ json: { data: { id: "product-1" } } });
    }
    return route.fulfill({
      json: { data: { products: [], tickets: [], total: 0, totalPages: 0 } },
    });
  });

  page.on("dialog", (dialog) => dialog.accept());
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/pages/admin-products.html", {
    waitUntil: "domcontentloaded",
  });

  await expect(page.locator('[data-product-lane="active"]')).toContainText(
    "Ceramic Pan",
  );
  await expect(page.locator('[data-product-lane="hidden"]')).toContainText(
    "Glass Cup",
  );
  await expect(page.locator(".is-low-stock")).toBeVisible();

  await page
    .locator('[data-product-id="product-1"]')
    .dragTo(page.locator('[data-product-lane="hidden"]'));
  await expect.poll(() => deleteRequested).toBe(true);
});
