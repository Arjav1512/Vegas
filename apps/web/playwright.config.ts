// Playwright end-to-end tests (TD-020). They use the Google Chrome already installed on the machine and on
// GitHub's Ubuntu runners (channel "chrome"), so no browser is downloaded. Each run starts its own game server
// and web app on separate ports, so it never touches a running `pnpm dev`.
import { defineConfig, devices } from "@playwright/test";

const SERVER_PORT = 8797;
const WEB_PORT = 5183;
/** A production build (vite build + vite preview), for tests that must hold outside the development setup. */
export const PROD_WEB_PORT = 5184;
/** Accounts on (P3, e2e/accounts.spec.ts): a fake Supabase Auth, a game server checking its tokens (dealing with the
 * verifiable shuffle on: e2e/verify-shuffle.spec.ts; and without WebSocket compression, as behind Render's edge, so the
 * browser unpacks D7's compressed frames), and a web app signing in against it. The other servers keep accounts off,
 * whatever the local .env says. */
export const FAKE_SUPABASE_PORT = 54399;
export const ACCOUNTS_SERVER_PORT = 8798;
export const ACCOUNTS_WEB_PORT = 5185;
const NO_ACCOUNTS = { VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" };

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  // No retries, in CI either: a flaky test is fixed at its cause (owner, 2026-12-08), and a retry only hides it.
  retries: 0,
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
      // The whole suite shares this server and leaves its tables open, so production's cap (20) would refuse the last
      // specs. The cap itself is tested in apps/server/test (accounts.test.ts, config.test.ts).
      env: { PORT: String(SERVER_PORT), WEB_PORT: String(WEB_PORT), MAX_OPEN_TABLES: "500", VEGAS_E2E_RATE_LIMIT: "500", VEGAS_E2E_BETWEEN_HANDS_SEC: "9", SUPABASE_URL: "", DATABASE_URL: "" },
      url: `http://127.0.0.1:${SERVER_PORT}/api/health`,
      reuseExistingServer: false,
      cwd: "../..",
      timeout: 60_000,
    },
    {
      command: `pnpm exec vite --port ${WEB_PORT} --strictPort`,
      env: { VEGAS_SERVER: `http://127.0.0.1:${SERVER_PORT}`, ...NO_ACCOUNTS },
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `pnpm exec vite build --outDir e2e-dist --emptyOutDir && pnpm exec vite preview --outDir e2e-dist --port ${PROD_WEB_PORT} --strictPort`,
      env: { VEGAS_SERVER: `http://127.0.0.1:${SERVER_PORT}`, VITE_SERVER_URL: "", ...NO_ACCOUNTS },
      url: `http://localhost:${PROD_WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
      {
      command: `pnpm --filter @vegas/server exec tsx test/fake-supabase-main.ts`,
      env: { FAKE_SUPABASE_PORT: String(FAKE_SUPABASE_PORT) },
      url: `http://127.0.0.1:${FAKE_SUPABASE_PORT}/auth/v1/.well-known/jwks.json`,
      reuseExistingServer: false,
      cwd: "../..",
      timeout: 60_000,
    },
    {
      command: `pnpm --filter @vegas/server start`,
      env: { PORT: String(ACCOUNTS_SERVER_PORT), VEGAS_E2E_RATE_LIMIT: "500", SUPABASE_URL: `http://127.0.0.1:${FAKE_SUPABASE_PORT}`, DATABASE_URL: "", FAIRNESS: "on", VEGAS_E2E_NO_WS_DEFLATE: "1" },
      url: `http://127.0.0.1:${ACCOUNTS_SERVER_PORT}/api/health`,
      reuseExistingServer: false,
      cwd: "../..",
      timeout: 60_000,
    },
    {
      command: `pnpm exec vite --port ${ACCOUNTS_WEB_PORT} --strictPort`,
      env: { VEGAS_SERVER: `http://127.0.0.1:${ACCOUNTS_SERVER_PORT}`, VITE_SUPABASE_URL: `http://127.0.0.1:${FAKE_SUPABASE_PORT}`, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e_fake_key" },
      url: `http://localhost:${ACCOUNTS_WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
