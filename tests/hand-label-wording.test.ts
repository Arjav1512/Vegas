/**
 * RQ-65: your own hand label uses made-hand names only ("Pair of kings"), never board-relative terms such as
 * "Top pair" (INV-8). The engine test covers what the server sends; this guard covers every hard-coded label in the
 * code, including the dev fixtures that the visual baselines are drawn from.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOTS = ["apps/web/src", "apps/server/src", "packages/engine/src", "packages/protocol/src"];
const RELATIVE = /\b(top|second|middle|bottom|over|under)[ -]?(pair|two|set)\b/i;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

describe("hand label wording (RQ-65)", () => {
  it("no source file or fixture names a hand by a board-relative term", () => {
    const hits = ROOTS.flatMap(files).flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .map((line, i) => ({ f, i: i + 1, line }))
        .filter(({ line }) => RELATIVE.test(line)),
    );
    expect(hits.map(({ f, i, line }) => `${f}:${i}: ${line.trim()}`)).toEqual([]);
  });
});
