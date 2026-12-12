// Every page the web app routes must load when opened directly or reloaded on Vercel, which serves only files and
// the rewrites in vercel.json. /ledger was missing (404 on reload, found 2026-12-12); this keeps routes and rewrites
// in step.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const router = readFileSync(join(root, "apps/web/src/lib/router.ts"), "utf8");
const rewrites = (JSON.parse(readFileSync(join(root, "vercel.json"), "utf8")) as { rewrites: { source: string; destination: string }[] }).rewrites;

describe("vercel.json rewrites", () => {
  it("every fixed path the router knows is rewritten to the app", () => {
    const paths = [...router.matchAll(/path === "(\/[a-z-]+)"/g)].map((m) => m[1]!);
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) expect(rewrites, p).toContainEqual({ source: p, destination: "/index.html" });
  });

  it("the parameterised routes are rewritten too", () => {
    for (const p of ["/join/:token", "/t/:tableId"]) expect(rewrites).toContainEqual({ source: p, destination: "/index.html" });
  });
});
