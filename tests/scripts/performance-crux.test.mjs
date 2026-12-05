import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyMetric,
  extractMetrics,
  queryCrux,
} from "../../scripts/performance/check-crux.mjs";

test("classifies LCP at Google's good and poor boundaries", () => {
  assert.equal(classifyMetric("largest_contentful_paint", 2500), "good");
  assert.equal(
    classifyMetric("largest_contentful_paint", 2501),
    "needs-improvement",
  );
  assert.equal(classifyMetric("largest_contentful_paint", 4001), "poor");
});

test("classifies CLS using unitless thresholds", () => {
  assert.equal(classifyMetric("cumulative_layout_shift", 0.1), "good");
  assert.equal(
    classifyMetric("cumulative_layout_shift", 0.2),
    "needs-improvement",
  );
  assert.equal(classifyMetric("cumulative_layout_shift", 0.3), "poor");
});

test("marks absent and invalid measurements unavailable", () => {
  assert.equal(
    classifyMetric("interaction_to_next_paint", null),
    "unavailable",
  );
  assert.equal(classifyMetric("unknown_metric", 12), "unavailable");
});

test("extracts numeric and string p75 values without inventing missing metrics", () => {
  const metrics = extractMetrics({
    metrics: {
      largest_contentful_paint: { percentiles: { p75: 2200 } },
      cumulative_layout_shift: { percentiles: { p75: "0.04" } },
    },
  });
  assert.equal(metrics.find((item) => item.label === "LCP").value, 2200);
  assert.equal(metrics.find((item) => item.label === "CLS").category, "good");
  assert.equal(metrics.find((item) => item.label === "INP").value, null);
});

test("sends the requested URL and device class to CrUX", async () => {
  let request;
  const result = await queryCrux({
    apiKey: "test-key",
    url: "https://example.com/",
    formFactor: "PHONE",
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: false, status: 404, text: async () => "not found" };
    },
  });
  assert.equal(new URL(request.url).searchParams.get("key"), "test-key");
  assert.equal(JSON.parse(request.options.body).formFactor, "PHONE");
  assert.equal(result.status, "no-data");
});
