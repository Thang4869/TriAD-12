import { test, expect } from "@playwright/test";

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

const viewports = [
  { width: 320, height: 800 },
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
];

async function mockSupportApi(page) {
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith("/admin/support/summary")) {
      return route.fulfill({
        json: {
          data: {
            total: 8,
            byStatus: { OPEN: 3, IN_PROGRESS: 2, WAITING_FOR_USER: 1 },
            byType: {
              ACCOUNT_RECOVERY: 4,
              ORDER_REFUND: 2,
              RETURN: 1,
              OTHER: 1,
            },
          },
        },
      });
    }
    if (path.endsWith("/admin/support/ticket-1")) {
      return route.fulfill({ json: { data: ticket } });
    }
    if (path.endsWith("/admin/support") && route.request().method() === "GET") {
      return route.fulfill({
        json: {
          data: {
            tickets: [ticket],
            total: 1,
            page: 1,
            limit: 20,
            totalPages: 1,
          },
        },
      });
    }
    return route.fulfill({
      json: {
        data: {
          products: [],
          tickets: [],
          total: 0,
          page: 1,
          limit: 20,
          totalPages: 0,
        },
      },
    });
  });
}

test("Support Desk dashboard remains usable without horizontal overflow", async ({
  page,
}) => {
  await mockSupportApi(page);

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.goto("/pages/admin-support.html", {
      waitUntil: "domcontentloaded",
    });

    await expect(page.locator("#support-kpi-total")).toHaveText("8");
    await expect(page.locator("#support-kpi-open")).toHaveText("3");
    await expect(page.locator("#support-type-filters")).toBeVisible();
    await expect(page.locator("#support-search")).toBeVisible();
    await expect(page.locator("#support-desk-list")).toContainText(
      "SUP-2026-ABCD1234",
    );

    const documentWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(
      documentWidth,
      `Support Desk overflow at ${viewport.width}px`,
    ).toBeLessThanOrEqual(viewport.width);
  }
});

test("Support Desk filters ticket categories and opens the correct recovery context", async ({
  page,
}) => {
  await mockSupportApi(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/pages/admin-support.html", {
    waitUntil: "domcontentloaded",
  });

  await page
    .locator('[data-support-type="ACCOUNT_RECOVERY"]')
    .evaluate((button) => button.click());
  await expect(
    page.locator('[data-support-type="ACCOUNT_RECOVERY"]'),
  ).toHaveAttribute("aria-pressed", "true");

  await page.locator('[data-ticket-id="ticket-1"]').click();
  await expect(page.locator("#support-desk-detail")).toContainText(
    "account@example.com",
  );
  await expect(page.locator("#support-desk-detail")).toContainText(
    "0900000000",
  );
  await expect(page.locator("#support-desk-detail")).toContainText(
    "Không yêu cầu hoặc lưu mật khẩu",
  );
});
