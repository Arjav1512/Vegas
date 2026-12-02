# ADR 0003: Test Tooling and Purity Guards

- Status: Accepted
- Date: 2026-12-02
- Decision ID: TD-004
- Related: ADR 0001, ADR 0002; INV-6 (pure engine), INV-11 (chip conservation); `docs/game-rules.md` §19; `docs/security.md` §5.9

## Context

`docs/game-rules.md` §19 requires named unit tests, property tests over ≥ 100,000 seeded hands for chip conservation, determinism and replay, and ≥ 95% branch coverage for the engine. INV-6 requires the engine to be pure, and `security.md` §5.9 requires the seeded test RNG to be unreachable from production code. These need to be enforced by tools, not only by review.

## Decision (owner, 2026-12-02)

### Test stack
- **Vitest** for unit and integration tests, one root `vitest.config.ts` with a project per workspace package plus a `repo` project for tooling tests (`pnpm test`).
- **fast-check** for property tests. Property tests use explicit seeds and a fixed number of runs so failures are reproducible.
- **@vitest/coverage-v8** for coverage (`pnpm test:coverage`), scoped to `packages/engine/src`, with a 95% branch threshold once the engine lands.

### RNG placement (owner's change)
- `packages/engine` defines only the `Rng` interface and the unbiased `uniformInt` (rejection sampling) and Fisher–Yates logic built on it. It contains **no RNG implementation**, so the purity rule bans `crypto` with no exceptions.
- The production CSPRNG implementation lives in `apps/server`.
- The seeded test RNG lives in `packages/engine/test-support/`, which is **not** exported from `@vegas/engine`.

### Guards (all run by `pnpm lint` and proven by `pnpm test`)

| Guard | Mechanism | Proof |
|---|---|---|
| Engine purity | ESLint on `packages/engine/src`: only relative imports (no Node built-ins, packages or other workspaces); bans `Date`, `performance`, timers, `fetch`, `WebSocket`, storage, `process`, `require`, `Buffer`, `crypto`, `console`, `globalThis`/`window`/`self`; bans `Math.random`; bans dynamic `import()` | `tests/lint-rules.test.ts` lints probe snippets and asserts each one is rejected, and that legitimate relative imports and server code are not |
| Test-only isolation | ESLint `no-restricted-imports` bans any `test-support` path from production files in `apps/*` and `packages/*` | `tests/lint-rules.test.ts` (package path and relative path, server and web) |
| Exports boundary | `@vegas/engine` exports only `.`; Node refuses `@vegas/engine/test-support/*` with `ERR_PACKAGE_PATH_NOT_EXPORTED` | `apps/server/test/test-support-isolation.test.ts` resolves from `apps/server` and scans its production sources |

Checkpoint gate for every change: `pnpm lint && pnpm typecheck && pnpm test` (`pnpm check`).

## Options considered

- Jest vs Vitest: Vitest shares Vite's TypeScript handling (no separate transform setup) and supports workspace projects natively.
- Hand-rolled random testing vs fast-check: fast-check gives shrinking and reproducible seeds.
- Review-only purity vs lint: the docs require automated enforcement.

## Consequences

- CI (Phase 0, still to set up) runs `pnpm check`; until then it is run locally at each checkpoint.
- Adding a global or import to the engine that the rule rejects requires changing this ADR, not adding an eslint-disable comment. `eslint-disable` in `packages/engine/src` is a review blocker.

## Invariant check

- [x] INV-6 is enforced by tooling; INV-11 and determinism by property tests.
