/**
 * Second layer behind the lint rule: even if a production file tried, Node's resolver cannot reach
 * the engine's test-support folder through the package, because package.json "exports" exposes only ".".
 * Also scans server production sources so a bypass (e.g. a string built at runtime) would still be noticed.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function resolveFromServer(specifier: string): string {
  try {
    return execFileSync(process.execPath, ["--input-type=module", "-e", `console.log(import.meta.resolve(${JSON.stringify(specifier)}))`], {
      cwd: serverRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (err) {
    const stderr = (err as { stderr?: string }).stderr ?? "";
    return `ERROR ${stderr}`;
  }
}

function productionFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return productionFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("server production code cannot reach engine test-support", () => {
  it("resolves the engine's public entry point", () => {
    expect(resolveFromServer("@vegas/engine")).toMatch(/packages\/engine\/src\/index\.ts$/);
  });

  it("refuses @vegas/engine/test-support/* (not in the exports map)", () => {
    const out = resolveFromServer("@vegas/engine/test-support/seeded-rng.ts");
    expect(out).toContain("ERR_PACKAGE_PATH_NOT_EXPORTED");
  });

  it("has no test-support reference anywhere in apps/server/src", () => {
    const offenders = productionFiles(join(serverRoot, "src")).filter((f) => readFileSync(f, "utf8").includes("test-support"));
    expect(offenders).toEqual([]);
  });
});
