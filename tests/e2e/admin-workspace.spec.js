import { test, expect } from "@playwright/test";

const viewports = [
  { width: 320, height: 800 },
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
];

test("admin Support Desk preserves the shared storefront header and fits common viewports", async ({
  page,
}) => {
  await page.route("**/api/**", async (route) => {
    await route.fulfill({
      json: {
        data: {
          tickets: [],
          total: 0,
          page: 1,
          limit: 50,
          totalPages: 0,
          products: [],
        },
      },
    });
  });

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.goto("/pages/admin-support.html");

    await expect(page.locator("body")).toHaveClass(/admin-route/);
    await expect(page.locator("#main-header")).toBeVisible();
    if (viewport.width >= 1024) {
      await expect(page.locator("#main-header nav")).toBeVisible();
    } else {
      await expect(page.locator("#main-header nav")).toBeHidden();
    }
    if (viewport.width >= 1024) {
      await expect(page.locator("#account-btn")).toBeVisible();
    } else {
      await expect(page.locator("#mobile-account-btn")).toBeVisible();
    }
    await expect(page.locator(".admin-sidebar")).toBeVisible();

    const diagnostics = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      overflowingElements: [document.body, ...document.body.querySelectorAll("*")]
        .filter((element) => !element.closest('[aria-hidden="true"]'))
        .map((element) => ({
          tag: element.tagName,
          id: element.id,
          className:
            typeof element.className === "string" ? element.className : "",
          right: Number(element.getBoundingClientRect().right.toFixed(1)),
          width: Number(element.getBoundingClientRect().width.toFixed(1)),
        }))
        .filter((element) => element.right > window.innerWidth)
        .slice(0, 12),
    }));

    expect(
      diagnostics.documentWidth,
      `Unexpected horizontal overflow at ${viewport.width}px: ${JSON.stringify(diagnostics)}`,
    ).toBeLessThanOrEqual(viewport.width);
  }
});
