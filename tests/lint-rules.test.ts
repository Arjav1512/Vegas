/**
 * Proves the two project-specific lint guards in eslint.config.js actually fire (ADR 0003):
 *   1. Engine purity (INV-6): no I/O, clocks, timers, process, console, crypto or randomness in packages/engine/src.
 *   2. Test-only isolation (security.md §5.9): production code cannot import test-support modules.
 * Each probe lints a code string as if it lived at the given path.
 */
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({ cwd: process.cwd() });

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  if (!result) throw new Error("no lint result");
  return result.messages.map((m) => m.ruleId ?? `fatal:${m.message}`);
}

const ENGINE_FILE = "packages/engine/src/__probe__.ts";
const SERVER_FILE = "apps/server/src/__probe__.ts";
const SERVER_TEST_FILE = "apps/server/test/__probe__.test.ts";

describe("engine purity rule (INV-6)", () => {
  const forbidden: Array<[string, string, string]> = [
    ["Node built-in with node: prefix", `import { readFileSync } from "node:fs"; export const x = readFileSync;`, "no-restricted-imports"],
    ["Node built-in without prefix", `import { createHash } from "crypto"; export const x = createHash;`, "no-restricted-imports"],
    ["another workspace package", `import { PROTOCOL_VERSION } from "@vegas/protocol"; export const x = PROTOCOL_VERSION;`, "no-restricted-imports"],
    ["a third-party package", `import WebSocket from "ws"; export const x = WebSocket;`, "no-restricted-imports"],
    ["test-support via relative path", `import { seededRng } from "../test-support/seeded-rng"; export const x = seededRng;`, "no-restricted-imports"],
    ["Math.random", `export const x = Math.random();`, "no-restricted-properties"],
    ["Date (clock)", `export const x = Date.now();`, "no-restricted-globals"],
    ["performance (clock)", `export const x = performance.now();`, "no-restricted-globals"],
    ["setTimeout (timer)", `setTimeout(() => {}, 1);`, "no-restricted-globals"],
    ["fetch (network)", `export const x = fetch;`, "no-restricted-globals"],
    ["process", `export const x = process.env;`, "no-restricted-globals"],
    ["console (logging)", `console.log("hi");`, "no-restricted-globals"],
    ["crypto global", `export const x = crypto.getRandomValues(new Uint32Array(1));`, "no-restricted-globals"],
    ["globalThis escape hatch", `export const x = globalThis.crypto;`, "no-restricted-globals"],
    ["dynamic import", `export const load = () => import("./other");`, "no-restricted-syntax"],
  ];

  for (const [label, code, rule] of forbidden) {
    it(`rejects ${label}`, async () => {
      expect(await ruleIds(code, ENGINE_FILE)).toContain(rule);
    });
  }

  it("allows relative imports of the engine's own files", async () => {
    const ids = await ruleIds(`import type { Card } from "./cards"; export type X = Card;`, ENGINE_FILE);
    expect(ids).toEqual([]);
  });

  it("does not apply purity rules to server code", async () => {
    const ids = await ruleIds(`import { randomBytes } from "node:crypto"; export const x = randomBytes(16); console.log(Date.now());`, SERVER_FILE);
    expect(ids).toEqual([]);
  });
});

describe("test-support isolation rule (security.md §5.9)", () => {
  it("rejects the engine's test RNG imported by package path from server production code", async () => {
    const ids = await ruleIds(`import { seededRng } from "@vegas/engine/test-support/seeded-rng"; export const x = seededRng;`, SERVER_FILE);
    expect(ids).toContain("no-restricted-imports");
  });

  it("rejects the engine's test RNG imported by relative path from server production code", async () => {
    const ids = await ruleIds(
      `import { seededRng } from "../../../packages/engine/test-support/seeded-rng"; export const x = seededRng;`,
      SERVER_FILE,
    );
    expect(ids).toContain("no-restricted-imports");
  });

  it("rejects test-support imports from web production code", async () => {
    const ids = await ruleIds(`import { seededRng } from "@vegas/engine/test-support"; export const x = seededRng;`, "apps/web/src/__probe__.ts");
    expect(ids).toContain("no-restricted-imports");
  });

  it("allows test-support imports from test files", async () => {
    const ids = await ruleIds(
      `import { seededRng } from "../../../packages/engine/test-support/seeded-rng"; export const x = seededRng;`,
      SERVER_TEST_FILE,
    );
    expect(ids).not.toContain("no-restricted-imports");
  });
});
