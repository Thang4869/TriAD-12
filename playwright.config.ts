import { defineConfig } from "@playwright/test";
import { parsePort } from "./scripts/config/parse-port.mjs";

const e2ePort = parsePort(process.env.E2E_PORT, "E2E_PORT");

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: process.env.E2E_BASE_URL || `http://localhost:${e2ePort}`,
    trace: "on-first-retry",
  },
  webServer: {
    command: `npm run dev -- --port ${e2ePort}`,
    port: e2ePort,
    reuseExistingServer: false,
  },
});
