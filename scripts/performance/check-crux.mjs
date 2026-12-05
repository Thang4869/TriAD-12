import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULT_URL = "https://thang4869.github.io/TriAD-12/";
export const METRICS = {
  largest_contentful_paint: {
    label: "LCP",
    unit: "ms",
    good: 2500,
    needsImprovement: 4000,
  },
  interaction_to_next_paint: {
    label: "INP",
    unit: "ms",
    good: 200,
    needsImprovement: 500,
  },
  cumulative_layout_shift: {
    label: "CLS",
    unit: "",
    good: 0.1,
    needsImprovement: 0.25,
  },
  first_contentful_paint: {
    label: "FCP",
    unit: "ms",
    good: 1800,
    needsImprovement: 3000,
  },
  experimental_time_to_first_byte: {
    label: "TTFB",
    unit: "ms",
    good: 800,
    needsImprovement: 1800,
  },
};

export function classifyMetric(metricName, value) {
  const threshold = METRICS[metricName];
  const numericValue = typeof value === "number" ? value : Number(value);
  if (
    !threshold ||
    value === null ||
    value === undefined ||
    value === "" ||
    !Number.isFinite(numericValue)
  )
    return "unavailable";
  if (numericValue <= threshold.good) return "good";
  if (numericValue <= threshold.needsImprovement) return "needs-improvement";
  return "poor";
}

export function extractMetrics(record) {
  return Object.entries(METRICS).map(([name, config]) => {
    const metric = record?.metrics?.[name];
    const value = metric?.percentiles?.p75;
    return {
      name,
      label: config.label,
      value:
        value === null ||
        value === undefined ||
        value === "" ||
        !Number.isFinite(Number(value))
          ? null
          : Number(value),
      unit: config.unit,
      category: classifyMetric(name, value),
      distributions:
        metric?.histogram?.map((bucket) => ({
          start: bucket.start,
          end: bucket.end,
          proportion: bucket.density,
        })) ?? [],
    };
  });
}

export async function queryCrux({
  apiKey,
  url,
  formFactor,
  fetchImpl = fetch,
}) {
  const endpoint = new URL(
    "https://chromeuxreport.googleapis.com/v1/records:queryRecord",
  );
  endpoint.searchParams.set("key", apiKey);
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url, formFactor, metrics: Object.keys(METRICS) }),
  });
  if (response.status === 404) return { status: "no-data", formFactor, url };
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(
      `CrUX API returned HTTP ${response.status}: ${detail.slice(0, 300)}`,
    );
  }
  const payload = await response.json();
  return {
    status: "available",
    formFactor,
    url,
    collectionPeriod: payload.record?.collectionPeriod ?? null,
    metrics: extractMetrics(payload.record),
  };
}

async function main() {
  const apiKey = process.env.CRUX_API_KEY;
  if (!apiKey) {
    console.error(
      "CRUX_API_KEY is required. Configure it as a GitHub Actions secret; never commit it.",
    );
    process.exitCode = 2;
    return;
  }
  const url = process.env.CRUX_URL || DEFAULT_URL;
  try {
    new URL(url);
  } catch {
    console.error(`CRUX_URL must be an absolute URL: ${url}`);
    process.exitCode = 2;
    return;
  }

  const results = [];
  for (const formFactor of ["PHONE", "DESKTOP"]) {
    results.push(await queryCrux({ apiKey, url, formFactor }));
  }
  const report = {
    checkedAt: new Date().toISOString(),
    source: "Chrome UX Report API",
    url,
    results,
  };
  const outputDirectory = resolve(
    process.env.CRUX_OUTPUT_DIR || "artifacts/performance",
  );
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(
    resolve(outputDirectory, "crux-field-vitals.json"),
    JSON.stringify(report, null, 2),
  );

  const lines = [
    "## Chrome UX Report — field Core Web Vitals",
    "",
    `- URL: ${url}`,
    `- Checked: ${report.checkedAt}`,
    "- Dataset: rolling 28-day Chrome UX Report; values are p75.",
    "",
  ];
  for (const result of results) {
    lines.push(`### ${result.formFactor}`, "");
    if (result.status === "no-data") {
      lines.push(
        "No eligible CrUX record is available for this URL and device class.",
        "",
      );
      continue;
    }
    if (result.collectionPeriod) {
      const formatDate = ({ year, month, day }) =>
        `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      lines.push(
        `Collection period: ${formatDate(result.collectionPeriod.firstDate)} to ${formatDate(result.collectionPeriod.lastDate)}`,
        "",
      );
    }
    lines.push("| Metric | p75 | Assessment |", "|---|---:|---|");
    for (const metric of result.metrics) {
      lines.push(
        `|${metric.label}|${metric.value ?? "Unavailable"} ${metric.unit}|${metric.category}|`,
      );
    }
    lines.push("");
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    await writeFile(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n", {
      flag: "a",
    });
  }
  console.log(lines.join("\n"));
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
