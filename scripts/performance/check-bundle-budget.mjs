import { readdir, readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { resolve, relative } from "node:path";

const outputDirectory = resolve(process.argv[2] || "dist");
const limits = {
  initialJavaScriptGzipKiB: 48,
  largestJavaScriptGzipKiB: 32,
  initialCssGzipKiB: 18,
  adminSupportJavaScriptGzipKiB: 16,
  adminSupportCssGzipKiB: 4,
  adminProductsJavaScriptGzipKiB: 8,
  adminProductsCssGzipKiB: 4,
};

async function collectAssets(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = resolve(directory, entry.name);
      return entry.isDirectory() ? collectAssets(path) : [path];
    }),
  );
  return files.flat();
}

const files = await collectAssets(resolve(outputDirectory, "assets"));
const assets = await Promise.all(
  files
    .filter((file) => /\.(?:js|css)$/i.test(file))
    .map(async (file) => {
      const content = await readFile(file);
      return {
        file: relative(outputDirectory, file).replaceAll("\\", "/"),
        type: file.endsWith(".css") ? "css" : "js",
        rawKiB: content.length / 1024,
        gzipKiB: gzipSync(content, { level: 9 }).length / 1024,
      };
    }),
);

if (assets.length === 0) {
  console.error(
    `No JavaScript or CSS assets found in ${outputDirectory}/assets.`,
  );
  process.exit(1);
}

const javascript = assets.filter(({ type }) => type === "js");
const stylesheets = assets.filter(({ type }) => type === "css");
const adminSupportJavaScript = javascript.filter(({ file }) =>
  /(?:^|\/)admin-support-[^/]+\.js$/i.test(file),
);
const adminSupportCss = stylesheets.filter(({ file }) =>
  /(?:^|\/)admin-support-[^/]+\.css$/i.test(file),
);
const adminProductsJavaScript = javascript.filter(({ file }) =>
  /(?:^|\/)admin-products-[^/]+\.js$/i.test(file),
);
const adminProductsCss = stylesheets.filter(({ file }) =>
  /(?:^|\/)admin-products-[^/]+\.css$/i.test(file),
);
const initialJavaScript = javascript.filter(
  (asset) =>
    !adminSupportJavaScript.includes(asset) &&
    !adminProductsJavaScript.includes(asset),
);
const initialCss = stylesheets.filter(
  (asset) =>
    !adminSupportCss.includes(asset) && !adminProductsCss.includes(asset),
);
const sum = (items) => items.reduce((total, item) => total + item.gzipKiB, 0);
const totalJavaScript = sum(initialJavaScript);
const totalCss = sum(initialCss);
const supportJavaScript = sum(adminSupportJavaScript);
const supportCss = sum(adminSupportCss);
const productsJavaScript = sum(adminProductsJavaScript);
const productsCss = sum(adminProductsCss);
const largestJavaScript = Math.max(
  0,
  ...javascript.map(({ gzipKiB }) => gzipKiB),
);

console.log("Production asset sizes (gzip, KiB):");
for (const asset of assets.sort((a, b) => b.gzipKiB - a.gzipKiB)) {
  console.log(
    `  ${asset.gzipKiB.toFixed(2).padStart(7)} KiB  ${asset.file} (${asset.rawKiB.toFixed(2)} KiB raw)`,
  );
}
console.log(
  `Initial JavaScript: ${totalJavaScript.toFixed(2)} / ${limits.initialJavaScriptGzipKiB} KiB`,
);
console.log(
  `Largest JavaScript chunk: ${largestJavaScript.toFixed(2)} / ${limits.largestJavaScriptGzipKiB} KiB`,
);
console.log(
  `Initial CSS: ${totalCss.toFixed(2)} / ${limits.initialCssGzipKiB} KiB`,
);
console.log(
  `Admin Support lazy JavaScript: ${supportJavaScript.toFixed(2)} / ${limits.adminSupportJavaScriptGzipKiB} KiB`,
);
console.log(
  `Admin Support lazy CSS: ${supportCss.toFixed(2)} / ${limits.adminSupportCssGzipKiB} KiB`,
);

console.log(
  "Admin Products lazy JavaScript: " +
    productsJavaScript.toFixed(2) +
    " / " +
    limits.adminProductsJavaScriptGzipKiB +
    " KiB",
);
console.log(
  "Admin Products lazy CSS: " +
    productsCss.toFixed(2) +
    " / " +
    limits.adminProductsCssGzipKiB +
    " KiB",
);

const violations = [];
if (totalJavaScript > limits.initialJavaScriptGzipKiB)
  violations.push("initial JavaScript gzip budget exceeded");
if (largestJavaScript > limits.largestJavaScriptGzipKiB)
  violations.push("largest JavaScript chunk gzip budget exceeded");
if (totalCss > limits.initialCssGzipKiB)
  violations.push("initial CSS gzip budget exceeded");
if (supportJavaScript > limits.adminSupportJavaScriptGzipKiB)
  violations.push("Admin Support lazy JavaScript gzip budget exceeded");
if (supportCss > limits.adminSupportCssGzipKiB)
  violations.push("Admin Support lazy CSS gzip budget exceeded");
if (productsJavaScript > limits.adminProductsJavaScriptGzipKiB)
  violations.push("Admin Products lazy JavaScript gzip budget exceeded");
if (productsCss > limits.adminProductsCssGzipKiB)
  violations.push("Admin Products lazy CSS gzip budget exceeded");
if (violations.length) {
  for (const violation of violations) console.error(`::error::${violation}`);
  process.exit(1);
}
console.log("Production bundle budgets: PASS");
