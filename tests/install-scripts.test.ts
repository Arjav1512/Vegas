// Contributor builds must never run outside code with access to secrets (owner, 2026-12-28). The production builds
// (Render, Vercel) run `pnpm install --frozen-lockfile` while holding the deploy secrets. pnpm's allowBuilds blocks a
// *dependency's* install scripts, but NOT the project's own package.json install/prepare scripts, nor a repo
// `.pnpmfile.cjs` — both of which pnpm runs during that install. A pull request that added either would run its code
// in the secret-holding build the moment it merged. This guard fails CI (which itself has no secrets) if a PR
// introduces any of them, so a reviewer sees it before it can ever reach a build. A real need is handled by the owner
// updating this guard deliberately, with the change reviewed.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// npm/pnpm script names that run automatically during install, pack or publish — i.e. without an explicit
// `pnpm run <name>`. "build", "start", "dev", "test", "lint" and the like are NOT here: they run only when invoked.
const LIFECYCLE = new Set(["preinstall", "install", "postinstall", "preprepare", "prepare", "postprepare", "prepublish", "prepublishOnly", "prepack", "postpack", "dependencies"]);

const tracked = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n").filter(Boolean);

describe("contributor builds never run outside code with access to secrets", () => {
  it("no package.json declares an install/prepare/publish lifecycle script", () => {
    const offenders: string[] = [];
    for (const path of tracked) {
      if (!/(^|\/)package\.json$/.test(path)) continue;
      const scripts = (JSON.parse(readFileSync(path, "utf8")) as { scripts?: Record<string, string> }).scripts ?? {};
      for (const name of Object.keys(scripts)) if (LIFECYCLE.has(name)) offenders.push(`${path}: "${name}"`);
    }
    expect(offenders, "a lifecycle script runs in the deploy build, which holds secrets").toEqual([]);
  });

  it("there is no .pnpmfile.cjs (it runs during install, in the secret-holding build)", () => {
    expect(tracked.filter((p) => /(^|\/)\.pnpmfile\.cjs$/.test(p))).toEqual([]);
  });

  it("no dependency is allowed to run its own install scripts (pnpm-workspace allowBuilds)", () => {
    const yaml = readFileSync("pnpm-workspace.yaml", "utf8");
    // The allowBuilds block lists packages whose install scripts may run; every entry must be false.
    const lines = yaml.split(/\r?\n/);
    const start = lines.findIndex((l) => /^allowBuilds\s*:/.test(l));
    const enabled: string[] = [];
    if (start !== -1) {
      for (let i = start + 1; i < lines.length; i++) {
        const l = lines[i]!;
        if (/^\S/.test(l)) break; // left the allowBuilds block (next top-level key)
        const m = /^\s+([\w@/.-]+)\s*:\s*(\S+)/.exec(l.replace(/\s+#.*$/, ""));
        if (m && m[2] !== "false") enabled.push(`${m[1]}: ${m[2]}`);
      }
    }
    expect(enabled, "a dependency's install script would run in the deploy build, which holds secrets").toEqual([]);
  });
});
