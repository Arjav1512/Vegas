// P5 · the sign-up journey against the REAL local Supabase stack (owner, 2026-12-12: build and test against
// `supabase start` with its test inbox, never production). Run by hand before merging, not in CI:
//   1. start the stack (docs/accounts.md §5 "Testing locally"): Postgres, Auth (GoTrue, production's version), Mailpit;
//   2. LOCAL_SUPABASE_PUBLISHABLE_KEY=<from `supabase status`> pnpm --filter @vegas/web exec playwright test -c playwright.local-supabase.config.ts
// Turnstile runs for real with Cloudflare's always-pass test site key; the local Auth has the matching test secret.
import { defineConfig, devices } from "@playwright/test";

const SERVER_PORT = 8807;
const WEB_PORT = 5195;
export const LOCAL_SUPABASE = "http://127.0.0.1:54321";
export const MAILPIT = "http://127.0.0.1:54324";
const KEY = process.env.LOCAL_SUPABASE_PUBLISHABLE_KEY ?? "";
if (!KEY.startsWith("sb_publishable_")) throw new Error("Set LOCAL_SUPABASE_PUBLISHABLE_KEY to the local stack's publishable key (supabase status).");

export default defineConfig({
  testDir: "e2e",
  testMatch: /.*\.local\.ts$/,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  outputDir: "e2e-results-local",
  use: { ...devices["Desktop Chrome"], channel: "chrome", baseURL: `http://localhost:${WEB_PORT}`, viewport: { width: 1440, height: 900 }, trace: "retain-on-failure" },
  webServer: [
    {
      command: `pnpm --filter @vegas/server start`,
      env: { PORT: String(SERVER_PORT), VEGAS_E2E_RATE_LIMIT: "500", SUPABASE_URL: LOCAL_SUPABASE, DATABASE_URL: "" },
      url: `http://127.0.0.1:${SERVER_PORT}/api/health`,
      reuseExistingServer: false,
      cwd: "../..",
      timeout: 60_000,
    },
    {
      command: `pnpm exec vite --port ${WEB_PORT} --strictPort`,
      env: { VEGAS_SERVER: `http://127.0.0.1:${SERVER_PORT}`, VITE_SUPABASE_URL: LOCAL_SUPABASE, VITE_SUPABASE_PUBLISHABLE_KEY: KEY, VITE_TURNSTILE_SITE_KEY: "1x00000000000000000000AA" },
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
