# ADR 0001: Language for the Rules Engine and Backend

- Status: Proposed
- Date: 2026-11-16
- Decision ID: TD-001, TD-002 (shapes TD-003 and TD-004)
- Related: OQ-21; INV-10; L-04, L-08; NFR-002, NFR-003, NFR-007, NFR-012; ANL-014

> This is an options memo. Nothing here may be implemented until the owner fills in the Decision section and the status becomes `Accepted`.

## Context

Phase 1 builds a pure, deterministic No-Limit Hold'em rules engine. The language chosen for it constrains everything after, because the same engine must be importable by the Room service (live play), the Analysis engine (replay), and the tests (`game-rules.md` §1).

Requirements that bear on the choice:

| Requirement | What it demands of the language |
|---|---|
| INV-10, L-04 | Pure module, no I/O, injected seedable RNG; ideally purity enforced by tooling rather than review |
| NFR-012 | Any historical hand replayable bit-for-bit given its `engineVersion`, so no hidden sources of non-determinism |
| Chips are integers | Exact integer arithmetic with overflow guards |
| NFR-002 | `apply()` p99 ≤ 2 ms per action (easy for every option) |
| NFR-003, ANL-014 | Post-hand equity by Monte Carlo (≥ 20,000 samples) plus exact enumeration when cheap, within a p95 60 s analysis budget. This is the only CPU-heavy path, and it runs asynchronously, off the live path (INV-6) |
| NFR-007 | 500 rooms, 3,000 concurrent WebSocket connections, 50 hands/s (modest for every option) |
| UI-001 | The client renders only server `legalActions`, so the client never *needs* the engine; sharing it helps only for replay and display |
| L-08 | Live → intelligence is one-way via the event log and job queue, so analysis can later run in a different runtime without touching the engine |
| Team | Small team, owner-approved dependencies only, agent-assisted development |

## Options

### A. TypeScript end-to-end

**Pros**

- One language for engine, server, analysis, and client. The engine is a package imported directly by the Room service, analysis workers, and a client-side replay viewer.
- Event and WebSocket schemas are defined once and shared, which simplifies contract tests.
- Mature WebSocket ecosystem and fast iteration; the smallest Phase 0 setup.

**Cons**

- Slowest of the four options for tight numeric loops (equity Monte Carlo, multiway enumeration).
- Numbers are IEEE-754 doubles: integer chips are exact only up to 2^53, and the engine must avoid any fractional arithmetic. The integer-chips convention already requires this.
- No built-in seedable PRNG. Tests need a small in-repo PRNG (a few dozen lines, no dependency); production wraps the platform CSPRNG (`crypto.randomInt` in Node.js draws unbiased integers in a range).
- Static types vanish at runtime, so every boundary still needs schema validation (already required by `security.md` §7).

**Determinism traps:** `Math.random`, `Date`, and floating-point math inside the engine.

**Tooling this implies (for TD-003 / TD-004):** monorepo with pnpm workspaces; Vitest with V8 coverage; fast-check for property tests; ESLint + Prettier (or Biome). Engine purity enforced with ESLint `no-restricted-imports` and `no-restricted-globals` rules scoped to the engine package.

### B. Go backend + TypeScript client

**Pros**

- Excellent concurrency model for many long-lived WebSocket connections and per-room processes.
- Compiled, fast, simple single-binary deploys.
- Native 64-bit integers; seedable PRNGs in the standard library (`math/rand/v2`) and `crypto/rand` for production.

**Cons**

- The engine cannot be shared with the TypeScript client. The replay viewer must consume server-rendered `viewFor` frames (which aligns well with INV-2) or re-implement display logic.
- Event and WebSocket schemas are written twice or generated from a shared schema, which adds tooling.
- Two languages from day one.

**Determinism traps:** Go deliberately randomizes map iteration order, so the engine must never iterate a map where order matters.

**Tooling this implies:** Go modules; `go test` with coverage; `pgregory.net/rapid` for property tests; `gofmt` and golangci-lint, with the `depguard` and `forbidigo` linters enforcing engine purity.

### C. Rust engine and analysis + TypeScript elsewhere

**Pros**

- Fastest evaluator and equity estimator, with strong correctness guarantees and explicit, checked integer arithmetic.
- The engine crate can be `no_std` (with `alloc`), so the standard library's file, network, and clock APIs are unavailable to it at compile time. Combined with the owner-approved dependency rule, this is the strongest purity enforcement of any option.
- Compiles to WebAssembly, so the same engine can run in the client and inside a TypeScript Room service.

**Cons**

- Steepest learning curve and slowest iteration speed.
- Two languages plus a WebAssembly or native-binding boundary to build, test, and debug.
- Opens an extra decision: whether the Room service is Rust or TypeScript calling into Rust.

**Determinism traps:** the default `HashMap` iteration order is randomized; use `BTreeMap` or `Vec` in the engine.

**Tooling this implies:** Cargo workspace; `cargo test`; `proptest` for property tests; `clippy` and `rustfmt`; `cargo-llvm-cov` for coverage; `wasm-pack` for client builds.

### D. Python analysis + another language for live play

**Pros**

- The richest numeric and machine-learning ecosystem, useful for strategy baselines or a trained model (`OQ-5`, Phase 5+).

**Cons**

- Does not answer the Phase 1 question by itself. Analysis must replay hands with the same engine, so either the engine is implemented twice (two implementations that must stay bit-identical, against NFR-012) or analysis calls across a language boundary.
- Two runtimes from day one.
- Slow for the hand evaluator without native extensions.

**Determinism traps:** iteration order of sets of strings depends on hash randomization; floating-point math.

**Note:** because of L-08, a Python analysis worker can be added later at TD-016 / TD-017 time without changing the engine language. This option does not need to be decided now.

## Comparison

| Criterion | A: TypeScript | B: Go + TS | C: Rust + TS | D: Python + other |
|---|---|---|---|---|
| Languages to maintain | 1 | 2 | 2 + WASM boundary | 2+ |
| Engine shared with analysis | Yes | Yes | Yes | No, or cross-language |
| Engine shared with client | Yes | No | Yes (WASM) | Depends |
| Evaluator / equity speed | Adequate (post-hand, async) | Good | Best | Poor without native code |
| Many WebSocket connections | Good | Excellent | Excellent | Depends on live language |
| Engine purity enforcement | Lint rules | Lint rules | Compile time (`no_std`) | Lint rules |
| Phase 0 setup effort | Lowest | Medium | Highest | Medium |

## Recommendation (Non-Binding)

**Option A, TypeScript end-to-end**, with the hand evaluator and equity estimator behind a narrow interface (for example `evaluate(cards) → rank` and `estimateEquity(spot, rng, samples) → { equity, ci }`). If Phase 5 profiling shows the NFR-003 budget is at risk, those two functions can be replaced with a Rust/WebAssembly implementation without touching the rest of the system.

Reasoning:

- Phase 1 is pure rules logic, where language speed does not matter and NFR-002 is easy in any option.
- The only expensive path, equity, is post-hand and asynchronous (INV-6), so its speed never affects live play.
- One language keeps Phase 0 small and lets event schemas be shared between server and client.

**Prefer C instead** if solver integration and heavy multiway analysis are expected to be central to the product and the owner is comfortable with Rust.
**Prefer B instead** if the owner already works in Go and wants the live server optimized first, accepting duplicated schemas.

### Questions for the Owner

1. Which languages are you, and likely contributors, already fluent in?
2. Do you want a client-side replay viewer that runs the engine, or are server-rendered views enough?
3. How central do you expect solver-grade analysis (Phase 9) to be?

## Decision

_Pending. To be filled in by the owner: the chosen option and any modifications._

## Consequences

Once accepted:

- Write ADR 0002 for repo structure and build tooling (`TD-003`) and ADR 0003 for the test framework and property-testing library (`TD-004`), using the tooling listed under the chosen option.
- Add the formatter, linter, test runner, coverage, and CI, including an automated engine-purity check.
- Add language-specific entries to `.gitignore` and the real commands to `CONTRIBUTING.md`.
- Update the register in `technical-decisions.md`, the Tech stack line in `AGENT.md`, and `docs/mvp-plan.md` Phase 0.

## Invariant Check

- [x] Every option can satisfy INV-1…INV-10.
- [x] INV-10 enforcement differs: lint rules (A, B, D) versus compile-time guarantees (C). Whichever option is chosen, CI must fail on engine purity violations.
- [x] NFR-012 requires avoiding the determinism traps listed for the chosen option and pinning `engineVersion` on every hand.
