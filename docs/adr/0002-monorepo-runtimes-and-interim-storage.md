# ADR 0002: Monorepo, Runtimes, Frameworks and Interim Storage

- Status: Accepted
- Date: 2026-12-02
- Decision ID: TD-003 (repo structure), TD-008 (client framework), TD-009 (HTTP), TD-010 (realtime); interim answers for TD-005, TD-006, TD-007 (stores)
- Related: ADR 0001 (TypeScript end-to-end); L-05, L-08, L-13, L-15; INV-4, INV-6, INV-13

## Context

ADR 0001 chose TypeScript end-to-end. The owner wants a walking skeleton that runs on localhost with one command, so friends can play No-Limit Hold'em against each other before the full Phase 1 and Phase 3 exit criteria are met (`docs/mvp-plan.md`). The skeleton needs a repository layout, a server runtime, a realtime transport, a client framework, and somewhere to keep state, without committing early to a database.

## Decision (owner, 2026-12-02)

### Repository: pnpm workspaces monorepo

```text
packages/engine     pure rules engine (no I/O, no RNG implementation)
packages/protocol   REST + WebSocket message types and validators (no dependencies)
apps/server         Node.js HTTP API + WebSocket Table Service
apps/web            React + Vite client
tests/              repo-level tooling tests (lint guards)
```

- `packages/protocol` was added at the owner's approval so server and web share message types without importing each other.
- Workspace packages export their TypeScript source directly (`"exports": {".": "./src/index.ts"}`); there is no build step in development. The `exports` map is also a guard: anything not exported (for example `packages/engine/test-support`) cannot be imported through the package name.
- One shared strict `tsconfig.base.json` (ES2023, ESM, `moduleResolution: Bundler`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).

### Runtimes and frameworks

| Concern | Decision |
|---|---|
| Node.js | `>= 22.12` (LTS lines 22, 24, 26 all work); `.nvmrc` says 22 |
| Package manager | pnpm 11.18.0 (`packageManager` field) |
| HTTP API (TD-009) | Node's built-in `node:http`, no framework. Interim; revisit if routing grows |
| Realtime (TD-010) | `ws` (plain WebSocket library) with our own protocol (`docs/PRD.md` §11.3) |
| Dev runner | `tsx` (watch mode) for the server |
| Client (TD-008) | React + Vite. PWA tooling stays open until Phase 4 |
| Lint | ESLint flat config + `typescript-eslint` + `globals` (ADR 0003 explains the guards) |

### Interim storage (TD-005, TD-006, TD-007)

In-memory only. The event log is an in-memory append-only list behind an `EventLog` interface (append with expected sequence number, read by stream), so a durable store can replace it without touching callers. Tables, sessions and guest tokens use in-memory stores behind interfaces too. Restarting the server loses all state; that is accepted for the skeleton. TD-005, TD-006 and TD-007 must be decided for real before anything depends on persistence (recovery in Phase 3 task 3.11 at the latest).

### Dependency policy

1. **Exact versions only.** `package.json` never uses `^` or `~`; `.npmrc` sets `save-exact=true`. `pnpm-lock.yaml` is committed.
2. **Stable, widely used releases.** Pin the newest release that has been public **at least 7 days**, from the most-used major line whose peer dependencies are compatible. pnpm enforces the 7-day rule for the whole tree with `minimumReleaseAge: 10080` in `pnpm-workspace.yaml`.
3. **Security fixes win.** A patched version may bypass the age rule only through an entry in `overrides` plus `minimumReleaseAgeExclude`, with a comment naming the advisory. `pnpm audit` must report no known vulnerabilities.
4. **No install scripts by default.** `allowBuilds` denies dependency lifecycle scripts unless explicitly allowed (esbuild's is denied; its binary arrives as a platform package).
5. **New dependencies need the owner's approval** (L-15).

Pinned at acceptance:

| Package | Version | Where |
|---|---|---|
| typescript | 5.9.3 | root (TypeScript 6.1+ / 7 not yet supported by typescript-eslint) |
| vitest, @vitest/coverage-v8 | 4.1.12 | root |
| fast-check | 4.11.0 | root |
| eslint | 10.15.0 | root |
| @eslint/js | 10.0.1 | root |
| typescript-eslint | 8.74.0 | root |
| globals | 17.14.0 | root |
| @types/node | 22.20.7 | root |
| ws | 8.23.0 | apps/server |
| @types/ws | 8.18.2 | apps/server |
| tsx | 4.23.15 | apps/server |
| react, react-dom | 19.3.1 | apps/web |
| @types/react | 19.3.3 | apps/web |
| @types/react-dom | 19.3.0 | apps/web |
| vite | 8.3.8 | apps/web |
| @vitejs/plugin-react | 6.3.0 | apps/web |
| cross-spawn (override) | 7.1.2 | transitive via eslint; GHSA-ghv9-86vm-4v8m |

## Options considered

- **Monorepo vs separate repos:** separate repos would let the engine copy used by the browser verifier drift from the server's (against NFR-010). Monorepo chosen.
- **HTTP framework vs `node:http`:** the skeleton has a handful of routes; a framework adds a dependency for little gain now.
- **Realtime library with rooms vs plain `ws`:** plain `ws` keeps per-recipient redaction, `seq` and `intentId` handling fully under our control (INV-3).
- **Database now vs in-memory:** in-memory keeps the skeleton dependency-free; interfaces keep the swap cheap.

## Consequences

- One command (`pnpm dev`) runs server and web in parallel; Vite proxies `/api` and `/ws` to the server so one origin works on localhost and on the LAN.
- State is lost on restart until TD-005/006/007 are decided.
- `packages/engine` stays importable by the browser (no Node types in its `tsconfig`), which the Phase 4 verifier needs.

## Invariant check

- [x] INV-1…INV-13 unaffected or strengthened. INV-4 is preserved by the append-only `EventLog` interface even in memory.
