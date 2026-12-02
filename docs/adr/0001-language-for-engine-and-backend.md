# ADR 0001: Language for the Rules Engine and Backend

- Status: Accepted
- Date: 2026-11-16 (context revised 2026-12-02; accepted 2026-12-02)
- Decision ID: TD-001, TD-002 (shapes TD-003, TD-004, TD-008, TD-013)
- Related: INV-6 (pure engine), INV-10 (no single party controls the deck); L-05, L-06, L-10; NFR-002, NFR-004, NFR-010; FAIR-004, STAT-004

> Accepted by the owner on 2026-12-02: **Option A, TypeScript end-to-end.** Follow-up decisions: ADR 0002 (repo structure, runtimes, frameworks, interim storage) and ADR 0003 (test tooling).

## Revision note (2026-12-02)

The product changed from an AI-coach platform to a private home-game platform (old plan: tag `archive/old-plan-v0.1`). Three things changed the trade-offs:

1. **The verifier runs in the browser.** Players must be able to verify every hand without trusting the server (`security.md` §5.6). The verifier needs the exact shuffle, deal order and fairness derivation the server uses. Sharing that code between server and client is now a correctness and trust requirement, not a convenience.
2. **More evaluation work.** Omaha evaluates 60 combinations per player per board; DBO doubles that; the all-in EV stat (post-session) needs equity for Hold'em and Omaha. All of it is off the live path.
3. **No analysis product.** The Python option existed for analysis and strategy baselines. It no longer serves a requirement and is dropped.

## Context

Phase 1 builds a pure, deterministic, variant-pluggable rules engine (NLHE first, designed for PLO4, Pineapple and DBO). The same engine must be importable by the Table Service (live play), replay, the browser verifier and the replayer, and the tests (`game-rules.md` §1).

| Requirement | What it demands of the language |
|---|---|
| INV-6, L-05 | Pure module, no I/O, injected RNG; ideally purity enforced by tooling |
| L-06 | Data-driven variant framework (`game-rules.md` §2) |
| NFR-010 | Any hand replayable bit-for-bit given its `engineVersion`; no hidden non-determinism |
| FAIR-004, INV-10 | The same shuffle, deal order and key derivation in the browser verifier as on the server |
| Integer chips | Exact integer arithmetic with overflow guards |
| NFR-002 | `apply()` p99 ≤ 2 ms (easy in every option) |
| NFR-004 | 100 tables, 900 WebSocket connections (modest in every option) |
| STAT-004 | Post-session equity for all-in EV, including Omaha (CPU-heavy but asynchronous, INV-13) |
| UI-001 | The client never needs the engine for legality; it needs it only for the verifier and replayer |
| Team | Small team, owner-approved dependencies only, agent-assisted development |

## Options

### A. TypeScript end-to-end

**Pros**
- One language for engine, fairness module, server and client. The browser verifier and replayer import the same packages the server runs, so "verified in the browser" means verified with the server's own code.
- Event and WebSocket schemas defined once and shared.
- Mature WebSocket and PWA ecosystem; the smallest Phase 0 setup.
- Native Web Crypto (SHA-256, HMAC) in browsers and the server runtime, matching TD-013's first option.

**Cons**
- Slowest of the three for tight evaluator loops (Omaha all-in EV). Acceptable because it runs post-session.
- Numbers are IEEE-754 doubles: integer chips are exact only up to 2^53, and no fractional arithmetic is allowed (already a convention). `BigInt` or careful byte handling is needed for the keyed generator.
- No built-in seedable PRNG; the test RNG is a small in-repo module.
- Static types vanish at runtime, so every boundary needs schema validation (already required).

**Determinism traps:** `Math.random`, `Date`, floating-point math, object key ordering assumptions.

**Tooling this implies (TD-003 / TD-004):** monorepo with workspaces; a test runner with coverage; a property-testing library; a linter and formatter with import and global restrictions scoped to the engine and fairness packages.

### B. Go backend + TypeScript client

**Pros**
- Excellent concurrency for long-lived WebSocket connections and per-table goroutines.
- Compiled, fast, single-binary deploys; native 64-bit integers; standard-library crypto.

**Cons**
- The browser verifier needs either a second implementation in TypeScript (two implementations that must stay bit-identical, against NFR-010 and the trust goal) or Go compiled to WebAssembly (multi-megabyte bundle on phones).
- Schemas written twice or generated.
- Two languages from day one.

**Determinism traps:** randomized map iteration order.

**Tooling this implies:** Go modules; `go test`; a property-testing library; `gofmt` and a linter with import restrictions for the engine.

### C. Rust engine and fairness + TypeScript elsewhere

**Pros**
- Fastest evaluator and equity code, with checked integer arithmetic.
- The engine crate can be `no_std` (with `alloc`), so file, network and clock APIs are unavailable at compile time: the strongest purity enforcement.
- Compiles to WebAssembly, so the browser verifier and replayer run the exact engine; a TypeScript server can call it too.

**Cons**
- Steepest learning curve and slowest iteration.
- Two languages plus a WebAssembly boundary to build, test and debug.
- Opens a follow-up decision: is the Table Service Rust, or TypeScript calling into Rust?

**Determinism traps:** randomized `HashMap` iteration; use ordered collections in the engine.

**Tooling this implies:** Cargo workspace; `cargo test`; a property-testing crate; `clippy`, `rustfmt`; coverage tooling; a WASM build tool.

## Comparison

| Criterion | A: TypeScript | B: Go + TS | C: Rust + TS |
|---|---|---|---|
| Languages to maintain | 1 | 2 | 2 + WASM boundary |
| Same engine in browser verifier | Yes, natively | Second implementation or large WASM | Yes (WASM) |
| Evaluator / equity speed | Adequate (post-session) | Good | Best |
| Many WebSocket connections | Good | Excellent | Excellent |
| Purity enforcement | Lint rules | Lint rules | Compile time (`no_std`) |
| Phase 0 setup effort | Lowest | Medium | Highest |

## Recommendation (Non-Binding)

**Option A, TypeScript end-to-end**, with the hand evaluator and equity estimator behind narrow interfaces (`evaluate(hole, board, handUse) → value` and `estimateEquity(spot, rng, samples) → {equity, ci}`). If profiling shows the post-session stats budget is at risk, those two functions can be replaced by a Rust/WASM implementation without touching the rest.

Reasoning:
- The browser verifier is the deciding requirement, and A gives it the server's own code with no extra boundary.
- Live-path performance needs are modest at v1 scale (NFR-002, NFR-004).
- The only heavy computation (equity) is post-session and asynchronous.

**Prefer C** if the owner is comfortable with Rust and wants compile-time purity and the fastest evaluator from day one.
**Prefer B** if the owner already works in Go and accepts a separate verifier implementation with cross-implementation test vectors.

### Questions for the Owner
1. Which languages are you, and likely contributors, fluent in?
2. How much do you value compile-time purity enforcement over setup speed?
3. Do you plan future variants with heavy evaluation (for example Stud hi-lo, 5- or 6-card Omaha)?

## Decision

**Option A — TypeScript end-to-end** (owner, 2026-12-02).

- The engine, the protocol types, the server and the web client are all TypeScript in one pnpm workspace (ADR 0002).
- The evaluator and the equity estimator stay behind narrow interfaces so they can be swapped for a faster implementation later without touching callers.
- The engine contains no RNG implementation: it defines the `Rng` interface and the unbiased `uniformInt` and Fisher–Yates logic only. The production CSPRNG implementation lives in `apps/server`; the seeded test RNG lives in test-only code that is not exported (ADR 0003).

## Consequences

Once accepted:
- Write ADRs for repo structure (TD-003) and test tooling (TD-004) using the tooling under the chosen option.
- Add formatter, linter, test runner, coverage and CI, including automated engine and fairness purity checks and a check that the test RNG is unreachable in production builds.
- Add language-specific entries to `.gitignore` and the real commands to `CONTRIBUTING.md`.
- Update the register in `technical-decisions.md`, the Tech stack line in `AGENT.md`, and `mvp-plan.md` Phase 0.

## Invariant Check

- [x] Every option can satisfy INV-1…INV-13.
- [x] INV-6 enforcement differs: lint rules (A, B) versus compile time (C). Whichever is chosen, CI must fail on purity violations.
- [x] INV-10 and FAIR-004: A and C share one implementation with the browser; B needs cross-implementation test vectors.
- [x] NFR-010 requires avoiding the listed determinism traps and pinning `engineVersion` and `fairnessVersion` on every hand.
