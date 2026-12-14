#!/usr/bin/env node
// Bundle size budget (QA brief, 2026-12-14): fails CI when the web app's built JavaScript or CSS grows past its
// budget, so a heavy import (a whole library pulled into the first load) can't slip in unnoticed. Sizes are gzip, as
// a browser downloads them. "Initial" is what index.html loads before anything is lazy-loaded.
// Usage: node scripts/bundle-budget.mjs <dist dir>   (CI: after the production build in the e2e job)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

/** KiB, gzip. Measured 2026-12-14: initial JS 183, all JS 245, CSS 23. About 10% headroom. */
export const BUDGET = { initialJs: 200, allJs: 270, css: 26 };

export function measure(dist) {
  const assets = join(dist, "assets");
  const gz = (f) => gzipSync(readFileSync(join(assets, f))).length / 1024;
  const files = readdirSync(assets).filter((f) => statSync(join(assets, f)).isFile());
  const html = readFileSync(join(dist, "index.html"), "utf8");
  const initial = new Set([...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map((m) => m[1]));
  const sum = (list) => list.reduce((n, f) => n + gz(f), 0);
  return {
    initialJs: sum([...initial]),
    allJs: sum(files.filter((f) => f.endsWith(".js"))),
    css: sum(files.filter((f) => f.endsWith(".css"))),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dist = process.argv[2];
  if (!dist) {
    console.error("usage: node scripts/bundle-budget.mjs <dist dir>");
    process.exit(2);
  }
  const m = measure(dist);
  let over = false;
  for (const k of Object.keys(BUDGET)) {
    const ok = m[k] <= BUDGET[k];
    over ||= !ok;
    console.log(`${ok ? "ok  " : "OVER"} ${k.padEnd(9)} ${m[k].toFixed(1).padStart(6)} KiB gzip (budget ${BUDGET[k]})`);
  }
  if (over) {
    console.error("bundle-budget: over budget. Split the new code (a lazy import) or, if the growth is wanted, raise the budget in scripts/bundle-budget.mjs with the reason.");
    process.exit(1);
  }
}
