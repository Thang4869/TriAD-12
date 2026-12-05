import test from "node:test";
import assert from "node:assert/strict";
import {
  assertLoopbackUrl,
  calculateClsSessionWindow,
  calculateSyntheticInp,
  createSyntheticCsrfToken,
  createSyntheticProducts,
  parseArgs,
  percentile,
  summarize,
  summarizeActions,
  summarizeBreakdowns,
} from "../../scripts/performance/run-synthetic-traffic.mjs";

test("allows only local HTTP targets", () => {
  assert.equal(
    assertLoopbackUrl("http://127.0.0.1:4173").hostname,
    "127.0.0.1",
  );
  assert.equal(
    assertLoopbackUrl("http://localhost:4173").hostname,
    "localhost",
  );
  assert.throws(
    () => assertLoopbackUrl("https://thang4869.github.io"),
    /restricted to localhost/,
  );
  assert.throws(
    () => assertLoopbackUrl("http://user:pass@127.0.0.1"),
    /credentials/,
  );
  assert.throws(() => assertLoopbackUrl("file:///tmp/site"), /HTTP/);
});

test("parses bounded synthetic traffic configuration", () => {
  assert.deepEqual(
    (({ users, iterations, waitMs, catalogSize }) => ({
      users,
      iterations,
      waitMs,
      catalogSize,
    }))(
      parseArgs([
        "--url",
        "http://127.0.0.1:4173",
        "--users",
        "4",
        "--iterations",
        "3",
        "--wait-ms",
        "250",
        "--catalog-size",
        "240",
      ]),
    ),
    { users: 4, iterations: 3, waitMs: 250, catalogSize: 240 },
  );
  assert.throws(
    () => parseArgs(["--url", "https://example.com"]),
    /restricted to localhost/,
  );
  assert.throws(
    () => parseArgs(["--url", "http://localhost", "--users", "11"]),
    /from 1 to 10/,
  );
  assert.throws(
    () => parseArgs(["--url", "http://localhost", "--iterations", "0"]),
    /from 1 to 5/,
  );
  assert.throws(
    () => parseArgs(["--url", "http://localhost", "--catalog-size", "501"]),
    /from 1 to 500/,
  );
});

test("creates an isolated CSRF fixture token for each synthetic user", () => {
  assert.equal(createSyntheticCsrfToken(1), "csrf-synthetic-1");
  assert.equal(createSyntheticCsrfToken(5), "csrf-synthetic-5");
  assert.notEqual(createSyntheticCsrfToken(1), createSyntheticCsrfToken(2));
});

test("creates a deterministic paginated catalog fixture with unique products", () => {
  const products = createSyntheticProducts(25);
  assert.equal(products.length, 25);
  assert.equal(products[0].id, "synthetic-product-1");
  assert.equal(products[24].id, "synthetic-product-25");
  assert.equal(new Set(products.map((product) => product.id)).size, 25);
  assert.ok(products.every((product) => product.images.length === 1));
});

test("calculates nearest-rank percentiles and ignores missing samples", () => {
  assert.equal(percentile([10, 20, 30, 40], 0.5), 20);
  assert.equal(percentile([10, 20, 30, 40], 0.75), 30);
  assert.equal(percentile([0.0012, 0.0036, 0.0078], 0.75, 4), 0.0078);
  assert.equal(percentile([null, Number.NaN], 0.75), null);
});

test("summarizes benchmark metrics without inventing missing values", () => {
  const summary = summarize([
    {
      ttfbMs: 10,
      fcpMs: 20,
      lcpMs: 40,
      cls: 0.1,
      domContentLoadedMs: 50,
      loadEventMs: 60,
      transferKiB: 2,
    },
    {
      ttfbMs: 30,
      fcpMs: 40,
      lcpMs: 60,
      cls: 0.2,
      domContentLoadedMs: 70,
      loadEventMs: 80,
      transferKiB: 4,
    },
  ]);
  assert.equal(summary.lcpMs.median, 40);
  assert.equal(summary.lcpMs.p75, 60);
  assert.equal(summary.cls.samples, 2);
  assert.equal(summary.ttfbMs.min, 10);

  const preciseCls = summarize([{ cls: 0.0012 }, { cls: 0.0036 }]).cls;
  assert.equal(preciseCls.median, 0.0012);
  assert.equal(preciseCls.p75, 0.0036);
});

test("summarizes journey actions and keeps skipped actions distinct from failures", () => {
  assert.deepEqual(
    summarizeActions([
      { status: "passed" },
      { status: "passed" },
      { status: "failed" },
      { status: "skipped" },
    ]),
    { total: 4, passed: 2, failed: 1, skipped: 1 },
  );
});

test("keeps page and viewport benchmark distributions separate", () => {
  const results = [
    { page: "home", viewport: "mobile", lcpMs: 100 },
    { page: "home", viewport: "desktop", lcpMs: 200 },
    { page: "products", viewport: "mobile", lcpMs: 300 },
  ];
  const breakdowns = summarizeBreakdowns(results);
  assert.equal(breakdowns.home.mobile.lcpMs.median, 100);
  assert.equal(breakdowns.home.desktop.lcpMs.median, 200);
  assert.equal(breakdowns.products.mobile.lcpMs.median, 300);
  assert.equal(breakdowns.products.desktop.lcpMs.samples, 0);
});

test("calculates synthetic INP from grouped Event Timing interactions", () => {
  assert.equal(
    calculateSyntheticInp([
      { interactionId: 1, duration: 30 },
      { interactionId: 1, duration: 74 },
      { interactionId: 2, duration: 52 },
      { interactionId: 0, duration: 200 },
      { interactionId: 3, duration: Number.NaN },
    ]),
    74,
  );
  assert.equal(calculateSyntheticInp([]), null);
});
test("calculates CLS using the largest session window, not the sum of every shift", () => {
  assert.equal(
    calculateClsSessionWindow([
      { value: 0.1, startTime: 100, hadRecentInput: false },
      { value: 0.2, startTime: 600, hadRecentInput: false },
      { value: 0.9, startTime: 700, hadRecentInput: true },
      { value: 0.3, startTime: 1700, hadRecentInput: false },
      { value: 0.4, startTime: 2100, hadRecentInput: false },
    ]),
    0.7,
  );
});
