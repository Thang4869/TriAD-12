import { test, expect } from "@playwright/test";

test("should submit a review", async ({ page }) => {
  await page.route("**/api/products**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          products: [],
          total: 0,
          page: 1,
          limit: 12,
          totalPages: 1,
        },
      }),
    }),
  );

  await page.goto("/pages/reviews.html");

  await page.fill("#review-name", "Alice");
  await page.fill("#review-email", "alice@example.com");
  await page.fill("#review-content", "Great product!");

  const fifthStar = page.locator(".star-rating").nth(4);
  await fifthStar.scrollIntoViewIfNeeded();
  await fifthStar.click();

  await page.click('#review-form button[type="submit"]');

  await expect(page.locator(".toast-success")).toBeVisible();
  await expect(page.locator("#reviews-grid")).toContainText("Alice");
  await expect(page.locator("#reviews-grid")).toContainText("Great product!");
});
