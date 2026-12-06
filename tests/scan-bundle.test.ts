/**
 * The built web app never carries secrets (scripts/scan-bundle.mjs, run by Vercel's build and CI). Proves each rule
 * fires on a planted secret, a clean bundle passes, and the report names the rule without printing the value.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error: plain ES module tooling script without type declarations.
import { RULES, scan } from "../scripts/scan-bundle.mjs";

type Found = { file: string; rule: string };
const scanDir = scan as (dir: string) => Found[];
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function bundle(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "vegas-scan-"));
  dirs.push(dir);
  mkdirSync(join(dir, "assets"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

const CLEAN = 'const u="https://vegas-server.onrender.com";fetch(u+"/api/health");document.title="Vegas";';
// Assembled at run time so this test file itself never holds a secret-looking literal.
const jwt = ["eyJhbGciOiJIUzI1NiJ9", "eyJyb2xlIjoic2VydmljZSJ9", "c2lnbmF0dXJlLXZhbHVl"].join(".");
const PLANTED: Record<string, string> = {
  "Postgres connection string": `x="postgresql://vegas_server.ref:pw@pooler.example:5432/postgres"`,
  "Supabase service role": 'role:"service' + '_role"',
  "Supabase secret key": `k="sb_${"secret"}_abcdefghijklmnop"`,
  "server-only variable name": `process.env.${"EVENT"}_KEY`,
  "age secret key": `"AGE-SECRET-KEY-${"PQ-1"}QQQQ"`,
  "private key block": `"-----BEGIN ${"PRIVATE"} KEY-----"`,
  "JSON Web Token": `t="${jwt}"`,
};

describe("bundle secret scan", () => {
  it("a normal bundle is clean", () => {
    expect(scanDir(bundle({ "index.html": "<!doctype html><title>Vegas</title>", "assets/index-abc.js": CLEAN }))).toEqual([]);
  });

  it("every rule fires on its planted secret, naming the file and the rule only", () => {
    expect(Object.keys(PLANTED).sort()).toEqual((RULES as { name: string }[]).map((r) => r.name).sort());
    for (const [rule, text] of Object.entries(PLANTED)) {
      const found = scanDir(bundle({ "assets/index-abc.js": CLEAN + text }));
      expect(found, rule).toEqual([{ file: join("assets", "index-abc.js"), rule }]);
    }
  });
});
