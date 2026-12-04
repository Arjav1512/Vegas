// Playwright end-to-end tests (TD-020). They use the Google Chrome already installed on the machine and on
// GitHub's Ubuntu runners (channel "chrome"), so no browser is downloaded. Each run starts its own game server
// and web app on separate ports, so it never touches a running `pnpm dev`.
import { defineConfig, devices } from "@playwright/test";

const SERVER_PORT = 8797;
const WEB_PORT = 5183;
/** A production build (vite build + vite preview), for tests that must hold outside the development setup. */
export const PROD_WEB_PORT = 5184;

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "e2e-report" }]] : "list",
  outputDir: "e2e-results",
  // Visual baselines live in one folder, named by screen and frame; only Linux (CI) runs them (e2e/visual.spec.ts).
  snapshotPathTemplate: "{testDir}/__screenshots__/{arg}{ext}",
  use: {
    ...devices["Desktop Chrome"],
    channel: "chrome",
    baseURL: `http://localhost:${WEB_PORT}`,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: `pnpm --filter @vegas/server start`,
      env: { PORT: String(SERVER_PORT), WEB_PORT: String(WEB_PORT), VEGAS_E2E_RATE_LIMIT: "500", VEGAS_E2E_BETWEEN_HANDS_SEC: "9" },
      url: `http://127.0.0.1:${SERVER_PORT}/api/health`,
      reuseExistingServer: false,
      cwd: "../..",
      timeout: 60_000,
    },
    {
      command: `pnpm exec vite --port ${WEB_PORT} --strictPort`,
      env: { VEGAS_SERVER: `http://127.0.0.1:${SERVER_PORT}` },
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `pnpm exec vite build --outDir e2e-dist --emptyOutDir && pnpm exec vite preview --outDir e2e-dist --port ${PROD_WEB_PORT} --strictPort`,
      env: { VEGAS_SERVER: `http://127.0.0.1:${SERVER_PORT}` },
      url: `http://localhost:${PROD_WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
