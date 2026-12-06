// ESLint flat config for the Vegas monorepo (ADR 0002, ADR 0003).
//
// Two project-specific guards live here and are proven by tests/lint-rules.test.ts:
//   1. Engine purity (INV-6): packages/engine/src may import only its own files (relative paths)
//      and may not touch clocks, timers, I/O, the network, the process, the console or randomness.
//   2. Test-only code isolation: production code in apps/* and packages/* may not import any
//      `test-support` module (for example the engine's seeded test RNG).
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

/** Globals the pure engine must never use (clock, timers, I/O, network, process, randomness). */
const ENGINE_FORBIDDEN_GLOBALS = [
  "Date",
  "performance",
  "setTimeout",
  "setInterval",
  "setImmediate",
  "clearTimeout",
  "clearInterval",
  "clearImmediate",
  "queueMicrotask",
  "requestAnimationFrame",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "process",
  "require",
  "module",
  "Buffer",
  "crypto",
  "console",
  "globalThis",
  "global",
  "window",
  "self",
  "navigator",
  "document",
].map((name) => ({
  name,
  message: `The engine is pure (INV-6): '${name}' is a clock, timer, I/O, process, console or randomness source. Inject it instead.`,
}));

const TEST_SUPPORT_IMPORT_BAN = {
  patterns: [
    {
      group: ["**/test-support", "**/test-support/**", "@vegas/*/test-support", "@vegas/*/test-support/**"],
      message:
        "test-support code (for example the seeded test RNG) must never reach production code (security.md §5.9). Import it only from tests.",
    },
  ],
};

const TEST_FILES = ["**/*.test.ts", "**/*.test.tsx", "**/test/**", "**/test-support/**", "tests/**", "**/e2e/**"];

export default tseslint.config(
  {
    ignores: ["**/node_modules/**", "**/dist/**", "**/coverage/**", "**/.vite/**", "**/e2e-results/**", "**/e2e-report/**", "**/e2e-dist/**", ".claude/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
    },
    rules: {
      eqeqeq: ["error", "always"],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },

  // Node-side code: server, protocol, repo tooling and tests.
  {
    files: ["apps/server/**/*.ts", "packages/protocol/**/*.ts", "tests/**/*.ts", "scripts/**/*.mjs", "apps/web/scripts/**/*.mjs", "*.js", "*.ts", "apps/web/e2e/**/*.ts", "apps/web/playwright.config.ts"],
    languageOptions: { globals: { ...globals.node } },
  },

  // Browser code.
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
  },

  // Guard 2: production code never imports test-support modules.
  {
    files: ["apps/**/*.{ts,tsx}", "packages/**/*.{ts,tsx}"],
    ignores: TEST_FILES,
    rules: {
      "no-restricted-imports": ["error", TEST_SUPPORT_IMPORT_BAN],
    },
  },

  // Guard 1: engine purity. Applies to the engine's production source only.
  {
    files: ["packages/engine/src/**/*.ts"],
    ignores: TEST_FILES,
    languageOptions: { globals: {} },
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(?!\\.{1,2}/)",
              message:
                "The engine is pure (INV-6): it may import only its own files via relative paths. No Node built-ins, no packages, no I/O.",
            },
            ...TEST_SUPPORT_IMPORT_BAN.patterns,
          ],
        },
      ],
      "no-restricted-globals": ["error", ...ENGINE_FORBIDDEN_GLOBALS],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "The engine is pure (INV-6): use the injected Rng." },
      ],
      "no-restricted-syntax": [
        "error",
        { selector: "ImportExpression", message: "The engine is pure (INV-6): no dynamic imports." },
      ],
    },
  },
);
