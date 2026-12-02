import { defineConfig } from "vitest/config";

// One Vitest run covers every workspace project plus repo-level tooling tests (ADR 0003).
export default defineConfig({
  test: {
    projects: [
      { test: { name: "engine", root: "packages/engine", include: ["test/**/*.test.ts"], environment: "node" } },
      { test: { name: "protocol", root: "packages/protocol", include: ["test/**/*.test.ts"], environment: "node" } },
      { test: { name: "server", root: "apps/server", include: ["test/**/*.test.ts"], environment: "node" } },
      { test: { name: "web", root: "apps/web", include: ["test/**/*.test.{ts,tsx}"], environment: "node" } },
      { test: { name: "repo", root: ".", include: ["tests/**/*.test.ts"], environment: "node" } },
    ],
    coverage: {
      provider: "v8",
      include: ["packages/engine/src/**/*.ts"],
      reporter: ["text-summary", "text"],
    },
  },
});
