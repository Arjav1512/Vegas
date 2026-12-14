// The bundle budget (scripts/bundle-budget.mjs): counts only what index.html loads as "initial", all JS and all CSS,
// gzip-compressed.
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs script without types
import { BUDGET, measure } from "../scripts/bundle-budget.mjs";

describe("bundle budget", () => {
  it("measures initial JS from index.html, all JS and CSS, gzip", () => {
    const dist = mkdtempSync(join(tmpdir(), "budget-"));
    mkdirSync(join(dist, "assets"));
    const entry = "console.log('entry');".repeat(200);
    const lazy = "console.log('lazy');".repeat(300);
    const css = "a{color:red}".repeat(100);
    writeFileSync(join(dist, "assets", "index-a.js"), entry);
    writeFileSync(join(dist, "assets", "lazy-b.js"), lazy);
    writeFileSync(join(dist, "assets", "index-c.css"), css);
    writeFileSync(join(dist, "index.html"), '<script type="module" src="/assets/index-a.js"></script><link rel="stylesheet" href="/assets/index-c.css">');
    const kib = (s: string) => gzipSync(Buffer.from(s)).length / 1024;
    const m = measure(dist) as { initialJs: number; allJs: number; css: number };
    expect(m.initialJs).toBeCloseTo(kib(entry), 5);
    expect(m.allJs).toBeCloseTo(kib(entry) + kib(lazy), 5);
    expect(m.css).toBeCloseTo(kib(css), 5);
  });

  it("budgets stay ahead of today's sizes (183 / 245 / 23 KiB on 2026-12-14)", () => {
    expect(BUDGET).toEqual({ initialJs: 200, allJs: 270, css: 26 });
  });
});
