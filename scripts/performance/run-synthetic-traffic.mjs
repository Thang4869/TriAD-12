import { mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import process from "node:process";
import { chromium } from "@playwright/test";

const DEFAULTS = { users: 5, iterations: 2, waitMs: 1000, catalogSize: 100 };
const MAX_USERS = 10;
const MAX_ITERATIONS = 5;
const MAX_CATALOG_SIZE = 500;

export function assertLoopbackUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Target must be an absolute HTTP(S) URL.");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only HTTP(S) targets are supported.");
  }
  if (url.username || url.password) {
    throw new Error("Target URLs must not contain credentials.");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error(
      "Synthetic traffic is restricted to localhost/loopback. Public targets are blocked.",
    );
  }
  return url;
}

export function parseArgs(args) {
  const options = { ...DEFAULTS, url: null, output: null };
  for (let index = 0; index < args.length; index += 1) {
    const [key, inlineValue] = args[index].split("=", 2);
    if (key === "--help") return { ...options, help: true };
    if (
      ![
        "--url",
        "--users",
        "--iterations",
        "--wait-ms",
        "--catalog-size",
        "--output",
      ].includes(key)
    ) {
      throw new Error(`Unknown option: ${key}`);
    }
    const value = inlineValue ?? args[++index];
    if (!value) throw new Error(`Missing value for ${key}`);
    if (key === "--url") options.url = value;
    if (key === "--output") options.output = value;
    if (key === "--users") options.users = Number(value);
    if (key === "--iterations") options.iterations = Number(value);
    if (key === "--wait-ms") options.waitMs = Number(value);
    if (key === "--catalog-size") options.catalogSize = Number(value);
  }
  if (!options.url) throw new Error("Missing required --url.");
  assertLoopbackUrl(options.url);
  if (
    !Number.isInteger(options.users) ||
    options.users < 1 ||
    options.users > MAX_USERS
  ) {
    throw new Error(`--users must be an integer from 1 to ${MAX_USERS}.`);
  }
  if (
    !Number.isInteger(options.iterations) ||
    options.iterations < 1 ||
    options.iterations > MAX_ITERATIONS
  ) {
    throw new Error(
      `--iterations must be an integer from 1 to ${MAX_ITERATIONS}.`,
    );
  }
  if (
    !Number.isInteger(options.waitMs) ||
    options.waitMs < 0 ||
    options.waitMs > 10000
  ) {
    throw new Error("--wait-ms must be an integer from 0 to 10000.");
  }
  if (
    !Number.isInteger(options.catalogSize) ||
    options.catalogSize < 1 ||
    options.catalogSize > MAX_CATALOG_SIZE
  ) {
    throw new Error(
      `--catalog-size must be an integer from 1 to ${MAX_CATALOG_SIZE}.`,
    );
  }
  return options;
}

export function calculateClsSessionWindow(entries) {
  let sessionStart = 0;
  let lastShiftTime = 0;
  let sessionValue = 0;
  let maxSessionValue = 0;

  for (const entry of entries) {
    if (entry.hadRecentInput || !Number.isFinite(entry.value)) continue;
    const startsNewSession =
      entry.startTime - lastShiftTime >= 1000 ||
      entry.startTime - sessionStart >= 5000;

    if (startsNewSession) {
      sessionStart = entry.startTime;
      sessionValue = entry.value;
    } else {
      sessionValue += entry.value;
    }

    lastShiftTime = entry.startTime;
    maxSessionValue = Math.max(maxSessionValue, sessionValue);
  }

  return Number(maxSessionValue.toFixed(4));
}

export function calculateSyntheticInp(entries) {
  const interactionDurations = new Map();
  for (const entry of entries) {
    if (
      !Number.isInteger(entry.interactionId) ||
      entry.interactionId <= 0 ||
      !Number.isFinite(entry.duration)
    ) {
      continue;
    }
    interactionDurations.set(
      entry.interactionId,
      Math.max(
        interactionDurations.get(entry.interactionId) ?? 0,
        entry.duration,
      ),
    );
  }
  const durations = [...interactionDurations.values()].sort((a, b) => a - b);
  if (durations.length === 0) return null;
  const index = Math.ceil(durations.length * 0.98) - 1;
  return Number(durations[index].toFixed(2));
}
export function percentile(values, fraction, precision = 2) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const index = Math.ceil(fraction * sorted.length) - 1;
  return Number(sorted[Math.max(0, index)].toFixed(precision));
}

export function summarizeActions(actions) {
  return {
    total: actions.length,
    passed: actions.filter((action) => action.status === "passed").length,
    failed: actions.filter((action) => action.status === "failed").length,
    skipped: actions.filter((action) => action.status === "skipped").length,
  };
}

export function summarizeBreakdowns(results) {
  return Object.fromEntries(
    ["home", "products"].map((page) => [
      page,
      Object.fromEntries(
        ["mobile", "desktop"].map((viewport) => [
          viewport,
          summarize(
            results.filter(
              (result) => result.page === page && result.viewport === viewport,
            ),
          ),
        ]),
      ),
    ]),
  );
}

export function summarize(results) {
  const metrics = [
    "ttfbMs",
    "fcpMs",
    "lcpMs",
    "cls",
    "syntheticInpMs",
    "domContentLoadedMs",
    "loadEventMs",
    "transferKiB",
  ];
  return Object.fromEntries(
    metrics.map((metric) => {
      const values = results
        .map((result) => result[metric])
        .filter(Number.isFinite);
      return [
        metric,
        {
          samples: values.length,
          median: percentile(values, 0.5, metric === "cls" ? 4 : 2),
          p75: percentile(values, 0.75, metric === "cls" ? 4 : 2),
          min: values.length
            ? Number(Math.min(...values).toFixed(metric === "cls" ? 4 : 2))
            : null,
          max: values.length
            ? Number(Math.max(...values).toFixed(metric === "cls" ? 4 : 2))
            : null,
        },
      ];
    }),
  );
}

export function createSyntheticCsrfToken(userId) {
  return `csrf-synthetic-${userId}`;
}

export function createSyntheticProducts(catalogSize) {
  return Array.from({ length: catalogSize }, (_, index) => {
    const id = index + 1;
    return {
      id: `synthetic-product-${id}`,
      name: `TriAD Synthetic Test Product ${id}`,
      description: "Local-only synthetic fixture; no real order or payment.",
      price: 250000 + (index % 20) * 10000,
      stock: 10,
      category: "Lunch Box",
      images: ["/images/Logo.png"],
      slug: `triad-synthetic-test-product-${id}`,
      isActive: true,
      avgRating: 0,
      reviewCount: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
  });
}

async function installApiFixtures(context, catalogSize, apiCalls, userId) {
  const products = createSyntheticProducts(catalogSize);
  let cartItems = [];
  await context.route("**/api/**", async (route) => {
    const request = route.request();
    const requestUrl = new URL(request.url());
    const method = request.method();
    const startedAt = Date.now();
    let fixture = "fallback";
    let payload = { data: {} };

    if (requestUrl.pathname.endsWith("/auth/csrf") && method === "GET") {
      fixture = "synthetic-csrf";
      payload = { data: { csrfToken: createSyntheticCsrfToken(userId) } };
    } else if (requestUrl.pathname.endsWith("/products") && method === "GET") {
      fixture = "products";
      const page = Math.max(
        1,
        Number(requestUrl.searchParams.get("page")) || 1,
      );
      const limit = Math.min(
        50,
        Math.max(1, Number(requestUrl.searchParams.get("limit")) || 12),
      );
      const start = (page - 1) * limit;
      payload = {
        products: products.slice(start, start + limit),
        total: products.length,
        page,
        limit,
        totalPages: Math.ceil(products.length / limit),
      };
    } else if (
      requestUrl.pathname.endsWith("/auth/login") &&
      method === "POST"
    ) {
      fixture = "synthetic-login";
      payload = {
        data: {
          csrfToken: `csrf-synthetic-${userId}`,
          user: {
            id: `synthetic-user-${userId}`,
            email: `synthetic-user-${userId}@example.test`,
            firstName: "Synthetic",
          },
        },
      };
    } else if (requestUrl.pathname.endsWith("/cart") && method === "GET") {
      fixture = "cart-read";
      payload = {
        data: {
          items: cartItems.map((item) => ({
            id: `cart-${item.productId}`,
            productId: item.productId,
            quantity: item.quantity,
            product:
              products.find((product) => product.id === item.productId) ??
              products[0],
          })),
        },
      };
    } else if (
      requestUrl.pathname.endsWith("/cart/items") &&
      method === "POST"
    ) {
      fixture = "cart-add";
      const body = request.postDataJSON();
      cartItems = [{ productId: body.productId, quantity: body.quantity }];
    } else if (requestUrl.pathname.endsWith("/cart") && method === "DELETE") {
      fixture = "cart-clear";
      cartItems = [];
    } else if (
      requestUrl.pathname.endsWith("/checkout/quote") &&
      method === "GET"
    ) {
      fixture = "checkout-quote";
      const discountAmount =
        requestUrl.searchParams.get("discountCode") === "SAVE5" ? 5000 : 0;
      payload = {
        data: {
          subtotal: 100000,
          tax: 11000,
          shippingFee: 0,
          discountAmount,
          total: 111000 - discountAmount,
        },
      };
    } else if (requestUrl.pathname.endsWith("/checkout") && method === "POST") {
      fixture = "synthetic-cod-checkout";
      const body = request.postDataJSON();
      payload = {
        data: {
          order: {
            id: `synthetic-order-${userId}`,
            orderNumber: `SYNTHETIC-${userId}`,
            subtotal: 100000,
            tax: 11000,
            shippingFee: 0,
            discountAmount: 111000 - Number(body.expectedTotal || 111000),
            discountCode: body.discountCode ?? null,
            total: Number(body.expectedTotal || 111000),
          },
        },
      };
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
    apiCalls.push({
      userId,
      method,
      path: requestUrl.pathname,
      fixture,
      status: 200,
      elapsedMs: Date.now() - startedAt,
    });
  });
}
async function loadFullCatalog(page, expectedCount) {
  const startedAt = Date.now();
  const cards = page.locator("#product-grid .product-card");
  let renderedCount = await cards.count();
  let pagesLoaded = renderedCount > 0 ? 1 : 0;
  let error = null;
  const maxAttempts = Math.ceil(expectedCount / 12) + 1;

  for (
    let attempt = 0;
    renderedCount < expectedCount && attempt < maxAttempts;
    attempt += 1
  ) {
    const previousCount = renderedCount;
    const loadMoreButton = page.locator("#load-more-btn");
    try {
      await loadMoreButton.waitFor({ state: "visible", timeout: 5000 });
      await loadMoreButton.evaluate((button) => button.click());
      await page.waitForFunction(
        (count) =>
          document.querySelectorAll("#product-grid .product-card").length >
          count,
        previousCount,
        { timeout: 10000 },
      );
      renderedCount = await cards.count();
      if (renderedCount <= previousCount) break;
      pagesLoaded += 1;
    } catch (loadError) {
      error = loadError.message;
      break;
    }
  }

  await page.waitForTimeout(100);
  return {
    expectedProducts: expectedCount,
    renderedProducts: renderedCount,
    pagesLoaded,
    elapsedMs: Date.now() - startedAt,
    status: renderedCount === expectedCount ? "complete" : "incomplete",
    ...(error ? { error } : {}),
  };
}

async function collectPage(
  page,
  url,
  waitMs,
  userId,
  iteration,
  pageName,
  catalogSize = null,
) {
  const pageErrors = [];
  const serverErrors = [];
  const failedRequests = [];
  const onPageError = (error) => pageErrors.push(error.message);
  const onRequestFailed = (request) =>
    failedRequests.push({
      url: request.url(),
      error: request.failure()?.errorText ?? "request failed",
    });
  const onResponse = (response) => {
    if (response.status() >= 500)
      serverErrors.push({
        status: response.status(),
        url: response.url(),
      });
  };
  page.on("pageerror", onPageError);
  page.on("requestfailed", onRequestFailed);
  page.on("response", onResponse);

  const startedAt = Date.now();
  const response = await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForTimeout(waitMs);
  const catalogExpansion =
    pageName === "products" && catalogSize
      ? await loadFullCatalog(page, catalogSize)
      : null;
  const browserMetrics = await page.evaluate(() => {
    const navigation = performance.getEntriesByType("navigation")[0];
    const paints = performance.getEntriesByType("paint");
    const lcpEntries = performance.getEntriesByType("largest-contentful-paint");
    const observedVitals = window.__triadSyntheticVitals;
    const resources = performance.getEntriesByType("resource");
    return {
      ttfbMs: navigation
        ? navigation.responseStart - navigation.requestStart
        : null,
      fcpMs:
        paints.find((entry) => entry.name === "first-contentful-paint")
          ?.startTime ?? null,
      lcpMs: observedVitals?.lcpMs ?? lcpEntries.at(-1)?.startTime ?? null,
      layoutShifts: observedVitals?.layoutShifts ?? null,
      layoutShiftSupported: observedVitals?.layoutShiftSupported ?? false,
      clsLargestShift: observedVitals?.largestShift ?? null,
      domContentLoadedMs: navigation?.domContentLoadedEventEnd ?? null,
      loadEventMs: navigation?.loadEventEnd ?? null,
      transferKiB:
        resources.reduce(
          (total, entry) => total + (entry.transferSize || 0),
          0,
        ) / 1024,
      resourceCount: resources.length,
    };
  });
  const cls =
    browserMetrics.layoutShiftSupported &&
    Array.isArray(browserMetrics.layoutShifts)
      ? calculateClsSessionWindow(browserMetrics.layoutShifts)
      : null;
  delete browserMetrics.layoutShifts;
  delete browserMetrics.layoutShiftSupported;

  page.off("pageerror", onPageError);
  page.off("requestfailed", onRequestFailed);
  page.off("response", onResponse);
  return {
    userId,
    iteration,
    page: pageName,
    viewport: userId % 2 === 0 ? "mobile" : "desktop",
    status: response?.status() ?? null,
    elapsedMs: Date.now() - startedAt,
    ...browserMetrics,
    cls,
    ...(catalogExpansion ? { catalogExpansion } : {}),
    pageErrors,
    serverErrors,
    failedRequests,
  };
}

async function recordAction(actions, userId, iteration, action, callback) {
  const startedAt = Date.now();
  try {
    await callback();
    actions.push({
      userId,
      iteration,
      action,
      status: "passed",
      elapsedMs: Date.now() - startedAt,
    });
    return true;
  } catch (error) {
    actions.push({
      userId,
      iteration,
      action,
      status: "failed",
      elapsedMs: Date.now() - startedAt,
      error: error.message,
    });
    return false;
  }
}

async function runUser(browser, baseUrl, userId, options) {
  const context = await browser.newContext({
    viewport:
      userId % 2 === 0
        ? { width: 390, height: 844 }
        : { width: 1365, height: 900 },
    deviceScaleFactor: userId % 2 === 0 ? 1.75 : 1,
  });
  const apiCalls = [];
  await installApiFixtures(context, options.catalogSize, apiCalls, userId);
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__triadSyntheticVitals = {
      lcpMs: null,
      layoutShifts: [],
      layoutShiftSupported: false,
      largestShift: null,
      interactions: [],
      interactionSupported: false,
    };
    if (!("PerformanceObserver" in window)) return;
    try {
      if (
        PerformanceObserver.supportedEntryTypes.includes(
          "largest-contentful-paint",
        )
      ) {
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const latest = entries.at(-1);
          if (latest) window.__triadSyntheticVitals.lcpMs = latest.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
      }
      if (PerformanceObserver.supportedEntryTypes.includes("layout-shift")) {
        window.__triadSyntheticVitals.layoutShiftSupported = true;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            window.__triadSyntheticVitals.layoutShifts.push({
              value: entry.value,
              startTime: entry.startTime,
              hadRecentInput: entry.hadRecentInput,
            });
            if (entry.hadRecentInput) continue;
            if (
              !window.__triadSyntheticVitals.largestShift ||
              entry.value > window.__triadSyntheticVitals.largestShift.value
            ) {
              window.__triadSyntheticVitals.largestShift = {
                value: entry.value,
                sources: (entry.sources ?? []).map((source) => {
                  const node = source.node;
                  const selector = node
                    ? node.id
                      ? `#${node.id}`
                      : node.className && typeof node.className === "string"
                        ? `${node.tagName.toLowerCase()}.${node.className.trim().split(/\\s+/).join(".")}`
                        : (node.tagName?.toLowerCase() ?? "unknown")
                    : "unknown";
                  return {
                    selector,
                    previousRect: source.previousRect,
                    currentRect: source.currentRect,
                  };
                }),
              };
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
      }
      if (PerformanceObserver.supportedEntryTypes.includes("event")) {
        window.__triadSyntheticVitals.interactionSupported = true;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.interactionId > 0) {
              window.__triadSyntheticVitals.interactions.push({
                interactionId: entry.interactionId,
                duration: entry.duration,
              });
            }
          }
        }).observe({
          type: "event",
          buffered: true,
          durationThreshold: 16,
        });
      }
    } catch {
      // Unsupported browser entries remain unavailable rather than being inferred.
    }
  });

  const results = [];
  const actions = [];
  const homeUrl = new URL(baseUrl.pathname, baseUrl.origin).toString();
  const productsUrl = new URL(
    "pages/products.html",
    baseUrl.href.endsWith("/") ? baseUrl : new URL(`${baseUrl.href}/`),
  ).toString();

  try {
    for (let iteration = 1; iteration <= options.iterations; iteration += 1) {
      results.push(
        await collectPage(
          page,
          homeUrl,
          options.waitMs,
          userId,
          iteration,
          "home",
        ),
      );
      results.push(
        await collectPage(
          page,
          productsUrl,
          options.waitMs,
          userId,
          iteration,
          "products",
          options.catalogSize,
        ),
      );

      const actionPageErrors = [];
      const actionServerErrors = [];
      const actionFailedRequests = [];
      const onPageError = (error) => actionPageErrors.push(error.message);
      const onRequestFailed = (request) =>
        actionFailedRequests.push({
          url: request.url(),
          error: request.failure()?.errorText ?? "request failed",
        });
      const onResponse = (response) => {
        if (response.status() >= 500) {
          actionServerErrors.push({
            status: response.status(),
            url: response.url(),
          });
        }
      };
      page.on("pageerror", onPageError);
      page.on("requestfailed", onRequestFailed);
      page.on("response", onResponse);

      const steps = [
        [
          "open-and-dismiss-product-modal",
          async () => {
            const openModal = page
              .locator('.product-card [data-action="open-modal"]')
              .first();
            await openModal.waitFor({ state: "visible", timeout: 5000 });
            await openModal.click();
            await page.locator("#product-modal-overlay").waitFor({
              state: "visible",
              timeout: 5000,
            });
            await page.keyboard.press("Escape");
            await page.locator("#product-modal-overlay").waitFor({
              state: "hidden",
              timeout: 5000,
            });
          },
        ],
        [
          "authenticate-synthetic-user",
          async () => {
            const accountButton = page.locator(
              userId % 2 === 0 ? "#mobile-account-btn" : "#account-btn",
            );
            await accountButton.click();
            const authModal = page.locator("#auth-modal");
            if (await authModal.isVisible().catch(() => false)) {
              await page.fill(
                "#auth-email",
                `synthetic-${userId}@example.test`,
              );
              await page.fill(
                "#auth-password",
                "SyntheticOnly-NotARealAccount",
              );
              await page.locator("#auth-form button[type=submit]").click();
              await authModal.waitFor({
                state: "hidden",
                timeout: 5000,
              });
              return;
            }

            // Later iterations reuse the authenticated session in this browser
            // context. The mobile account control bubbles to the desktop button,
            // so the outside-click handler may close its menu immediately.
            await page.waitForFunction(
              () =>
                document
                  .querySelector("#account-btn-label")
                  ?.textContent.includes("Synthetic"),
              null,
              { timeout: 5000 },
            );
          },
        ],
        [
          "add-product-to-cart",
          async () => {
            await page
              .locator(".product-card")
              .first()
              .locator(".add-to-cart-btn")
              .click();
            await page.waitForFunction(
              () =>
                document.querySelector("#cart-badge")?.textContent.trim() ===
                "1",
              null,
              { timeout: 5000 },
            );
          },
        ],
        [
          "open-cart-drawer",
          async () => {
            const cartButton = page.locator(
              userId % 2 === 0 ? "#mobile-cart-btn" : "#cart-icon-btn",
            );
            await cartButton.click();
            await page.locator("#cart-drawer").waitFor({
              state: "visible",
              timeout: 5000,
            });
            await page.waitForFunction(
              () =>
                !document
                  .querySelector("#cart-drawer")
                  ?.classList.contains("translate-x-full"),
              null,
              { timeout: 5000 },
            );
          },
        ],
        [
          "open-checkout-and-load-quote",
          async () => {
            await page.locator("#checkout-btn").click();
            await page.locator("#checkout-modal").waitFor({
              state: "visible",
              timeout: 5000,
            });
            await page.waitForFunction(
              () => {
                const submit = document.querySelector(
                  '#checkout-form button[type="submit"]',
                );
                return submit && !submit.disabled;
              },
              null,
              { timeout: 10000 },
            );
          },
        ],
        [
          "apply-synthetic-discount",
          async () => {
            await page.fill("#phone", "0123456789");
            await page.fill("#address", "123 Synthetic Test Street");
            await page.fill("#notes", "Synthetic checkout fixture only");
            await page.fill("#discount-code", "SAVE5");
            await page.locator("#apply-discount-btn").click();
            await page.waitForFunction(
              () =>
                document
                  .querySelector("#checkout-total")
                  ?.textContent.includes("106.000"),
              null,
              { timeout: 10000 },
            );
          },
        ],
        [
          "submit-mocked-cod-checkout",
          async () => {
            await page.locator('#checkout-form button[type="submit"]').click();
            await page.locator("#success-modal").waitFor({
              state: "visible",
              timeout: 10000,
            });
            await page.waitForFunction(
              (orderNumber) =>
                document.querySelector("#success-order-id")?.textContent ===
                orderNumber,
              `SYNTHETIC-${userId}`,
              { timeout: 5000 },
            );
            await page.waitForFunction(
              () =>
                document.querySelector("#cart-badge")?.textContent.trim() ===
                "0",
              null,
              { timeout: 5000 },
            );
          },
        ],
      ];

      let scenarioReady = true;
      for (const [action, callback] of steps) {
        if (!scenarioReady) {
          actions.push({
            userId,
            iteration,
            action,
            status: "skipped",
            reason: "A previous journey step failed.",
          });
          continue;
        }
        scenarioReady = await recordAction(
          actions,
          userId,
          iteration,
          action,
          callback,
        );
      }

      const interactionData = await page.evaluate(() => ({
        entries: window.__triadSyntheticVitals?.interactions ?? [],
        supported: window.__triadSyntheticVitals?.interactionSupported ?? false,
      }));
      const productResult = [...results]
        .reverse()
        .find(
          (result) =>
            result.iteration === iteration && result.page === "products",
        );
      if (productResult) {
        productResult.syntheticInpMs = calculateSyntheticInp(
          interactionData.entries,
        );
        productResult.syntheticInteractionCount = new Set(
          interactionData.entries
            .filter(
              (entry) =>
                Number.isInteger(entry.interactionId) &&
                entry.interactionId > 0,
            )
            .map((entry) => entry.interactionId),
        ).size;
        productResult.syntheticInpSupported = interactionData.supported;
        productResult.pageErrors.push(...actionPageErrors);
        productResult.serverErrors.push(...actionServerErrors);
        productResult.failedRequests.push(...actionFailedRequests);
      }

      page.off("pageerror", onPageError);
      page.off("requestfailed", onRequestFailed);
      page.off("response", onResponse);
    }
  } finally {
    await context.close();
  }
  return { results, actions, apiCalls };
}
export async function runSynthetic(options) {
  const target = assertLoopbackUrl(options.url);
  const browser = await chromium.launch({ headless: true });
  const startedAt = new Date();
  let results = [];
  let actions = [];
  let apiCalls = [];
  try {
    const users = await Promise.all(
      Array.from({ length: options.users }, (_, index) =>
        runUser(browser, target, index + 1, options),
      ),
    );
    results = users.flatMap((user) => user.results);
    actions = users.flatMap((user) => user.actions);
    apiCalls = users.flatMap((user) => user.apiCalls);
  } finally {
    await browser.close();
  }

  let commit = "unavailable";
  try {
    commit = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    // The benchmark remains useful outside a Git checkout.
  }
  let workingTreeDirty = null;
  try {
    workingTreeDirty =
      execFileSync("git", ["status", "--porcelain"], {
        encoding: "utf8",
      }).trim().length > 0;
  } catch {
    // A missing Git checkout leaves the working-tree state unavailable.
  }
  const report = {
    schemaVersion: 1,
    classification: "synthetic",
    warning:
      "Simulated browser sessions with local API fixtures only. Not real users, RUM, analytics, backend load, or CrUX field data.",
    generatedAt: startedAt.toISOString(),
    target: target.origin,
    commit,
    workingTreeDirty,
    environment: {
      node: process.version,
      platform: process.platform,
      release: process.release.name,
      arch: process.arch,
      browser: "Playwright Chromium",
    },
    configuration: {
      users: options.users,
      iterationsPerUser: options.iterations,
      concurrentUsers: options.users,
      waitMsPerPage: options.waitMs,
      syntheticCatalogSize: options.catalogSize,
      checkoutScenario:
        "mocked COD checkout; no real account, order, or payment",
      pageViewsPlanned: options.users * options.iterations * 2,
    },
    summary: summarize(results),
    breakdowns: summarizeBreakdowns(results),
    actionSummary: summarizeActions(actions),
    apiCallSummary: {
      total: apiCalls.length,
      unhandledFixtureCount: apiCalls.filter(
        (call) => call.fixture === "fallback",
      ).length,
    },
    apiCalls,
    actions,
    results,
  };

  const outputPath = resolve(
    options.output ||
      `artifacts/performance/synthetic-traffic/synthetic-${startedAt.toISOString().replace(/[:.]/g, "-")}.json`,
  );
  await mkdir(resolve(outputPath, ".."), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Synthetic report: ${outputPath}`);
  console.log(
    `Sessions: ${options.users}; page views: ${results.length}; commit: ${commit}; working tree dirty: ${workingTreeDirty}`,
  );
  console.log(JSON.stringify(report.summary, null, 2));
  console.log(`Journey actions: ${JSON.stringify(report.actionSummary)}`);
  console.log(`Mock API calls: ${JSON.stringify(report.apiCallSummary)}`);

  const fatalErrors = results.filter(
    (result) =>
      result.pageErrors.length > 0 ||
      result.serverErrors.length > 0 ||
      (result.status !== null && result.status >= 500),
  );
  const incompleteCatalogs = results.filter(
    (result) => result.catalogExpansion?.status === "incomplete",
  );
  const failedActions = actions.filter((action) => action.status === "failed");
  const unhandledApiCalls = apiCalls.filter(
    (call) => call.fixture === "fallback",
  );
  if (
    fatalErrors.length ||
    incompleteCatalogs.length ||
    failedActions.length ||
    unhandledApiCalls.length
  ) {
    console.error(
      `Synthetic run detected ${fatalErrors.length} page error(s), ${incompleteCatalogs.length} incomplete catalog expansion(s), ${failedActions.length} failed journey action(s), and ${unhandledApiCalls.length} unhandled API fixture(s).`,
    );
    process.exitCode = 1;
  }
  return report;
}

async function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      console.log(
        "Usage: npm run performance:synthetic -- --url http://127.0.0.1:4173 [--users 5] [--iterations 2] [--wait-ms 1000] [--catalog-size 100] [--output path]",
      );
      return;
    }
    await runSynthetic(options);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  await main();
}
