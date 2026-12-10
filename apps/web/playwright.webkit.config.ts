// WebKit smoke run (QA-14, QA audit 2026-12-09): iPhones play in WebKit, and CI otherwise runs Chrome only. Only the
// key flows (tests tagged @webkit: join from a link, seat approval, playing a hand with the action panel, the phone
// header), one worker: a full parallel WebKit run starves the CPU (steps took 3-8 s instead of under 1 s, so long tests
// hit the 90 s limit), which is what the audit's two "intermittent" failures were. No retries.
import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

const servers = Array.isArray(base.webServer) ? base.webServer : [];

export default defineConfig({
  ...base,
  grep: /@webkit/,
  workers: 1,
  outputDir: "e2e-results-webkit",
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "e2e-report-webkit" }]] : "list",
  use: { ...base.use, ...devices["Desktop Safari"], channel: undefined, viewport: { width: 1440, height: 900 } },
  // The game server and the development web app only: the smoke tests need neither the production build nor accounts.
  webServer: servers.slice(0, 2),
});
