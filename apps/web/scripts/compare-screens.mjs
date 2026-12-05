// Dev tool (Step 3 of the Counter build): render screen fixtures at the reference frame size and compose
// ours | reference | difference side by side, with ffmpeg's PSNR as a rough similarity score.
//   node scripts/compare-screens.mjs <outDir> S6PreActions:desktop S6PreActions:phone ...
// Needs the dev server on :5173 (pnpm dev) and ffmpeg on the PATH. Not part of the build or the test run.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
/* global document */
import { chromium } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const refDir = join(here, "../../../docs/design-system/reference");
const [outDir, ...targets] = process.argv.slice(2);
if (!outDir || targets.length === 0) {
  console.error("usage: node scripts/compare-screens.mjs <outDir> Screen:desktop|phone ...");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const SIZES = { desktop: [1440, 900], phone: [390, 844] };
const browser = await chromium.launch({ channel: "chrome" });
for (const t of targets) {
  const [screen, frame = "desktop"] = t.split(":");
  const [w, h] = SIZES[frame];
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:5173/dev/screen/${screen}?frame=${frame}`);
  await page.waitForSelector('[data-testid="table"], .t-create, .t-notice-page, .t-ended');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const ours = join(outDir, `${screen}-${frame}-ours.png`);
  await page.screenshot({ path: ours });
  await page.close();
  const ref = join(refDir, `${screen}${frame === "desktop" ? "Desktop" : "Phone"}.png`);
  const side = join(outDir, `${screen}-${frame}.png`);
  // ours | reference | |ours - reference| x4 (bright = different)
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", ours, "-i", ref, "-filter_complex", "[0][1]blend=all_mode=difference,lutrgb=r='min(val*4,255)':g='min(val*4,255)':b='min(val*4,255)'[d];[0][1][d]hstack=3", side]);
  const r = spawnSync("ffmpeg", ["-v", "info", "-i", ours, "-i", ref, "-lavfi", "psnr", "-f", "null", "-"], { encoding: "utf8" });
  const psnr = / average:([\d.inf]+)/.exec(r.stderr ?? "")?.[1] ?? "?";
  console.log(`${screen} ${frame}: PSNR ${psnr} dB  ${side}${errors.length ? `  ERRORS: ${errors.join("; ")}` : ""}`);
}
await browser.close();
