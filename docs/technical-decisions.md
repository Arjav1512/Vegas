# technical-decisions.md — Vegas

> Decision log. **Stack accepted 2026-12-02:** TypeScript end-to-end; pnpm monorepo; Node.js + `ws`; React + Vite; Vitest + fast-check; in-memory storage for now (ADRs 0001–0003). The owner is the sole approver of every language, framework, database, vendor and dependency.
> Agents: propose options with trade-offs, never choose. When the owner accepts a decision, write an ADR in `docs/adr/`, then update this file, `AGENT.md`, `architecture.md` and `mvp-plan.md` as needed.

## 1. Status Legend

| Status | Meaning | Agent may implement? |
|---|---|---|
| `Locked` | Confirmed product or architecture rule | Yes |
| `Accepted` | Owner approved; ADR exists | Yes |
| `Proposed` | Options written; awaiting the owner | No |
| `Open` | Not yet analyzed | No |
| `Superseded` | Replaced by a later decision | No |

---

## 2. Locked Decisions `[C]`

| ID | Decision | Source |
|---|---|---|
| L-01 | Play money only, permanently; no currency, payments or prizes | Owner brief |
| L-02 | Private tables only; no public lobbies, bots, native apps or AI/analysis product | Owner brief |
| L-03 | Web app, installable as a PWA | Owner brief |
| L-04 | Server authoritative; clients send intents and render only server-provided legal actions | Owner brief |
| L-05 | Rules engine pure and deterministic: no I/O, injected seedable RNG, integer chips, raise-to amounts | Owner brief |
| L-06 | Engine variant-pluggable from day one (hole cards, discards, boards, board structure, betting structure) | Owner brief |
| L-07 | `viewFor` is the only producer of client-visible hand state | Owner brief |
| L-08 | Append-only, versioned event log; history, replays, ledger and stats are derived from it | Owner brief |
| L-09 | Invite tokens ≥ 128-bit, hashed, expiring, revocable | Owner brief |
| L-10 | Provably fair: per-hand server commit, client seed commit-then-reveal, keyed shuffle, session-end reveal to participants | Owner brief, RQ-2–RQ-4 |
| L-11 | No in-hand HUD, equity, odds or opponent stats, and no strength label for anyone else's hand (your own made hand only, amended INV-8); no machine-readable hand log during play | Owner brief, RQ-51 |
| L-12 | Guests and accounts at the same table; account sign-up through a `SignupPolicy` (allowlist now, open later) | Owner brief, RQ-1 |
| L-13 | Transport: HTTPS API + WebSocket | Architecture v1.0 |
| L-14 | One-way flow from event log to projections; live play never waits on them | Architecture v1.0 |
| L-15 | No dependency or infrastructure added without owner approval | Owner brief |

## 3. Conventions `[C]` (apply regardless of stack)

| Topic | Convention |
|---|---|
| Chips | Integers only |
| Cards | `Ah`, `Td` (rank + suit) |
| Bet amounts | Raise-to totals |
| IDs | Opaque, type-prefixed: `usr_`, `gst_`, `tbl_`, `ses_`, `hand_`, `inv_`, `sp_` (session alias), `evt_`, `shr_`, `club_` |
| Time | UTC, ISO-8601 |
| API | `/api/v1`, JSON, cursor pagination, error envelope `{error:{code,message,details}}` |
| Versions | `schemaVersion` (events), `engineVersion`, `fairnessVersion`, `projectionVersion`, `statsVersion` |
| Hash domain labels | `vegas/<purpose>/v<n>` |

---

## 4. Decision Register

| ID | Decision | Status | Blocking | ADR |
|---|---|---|---|---|
| TD-001 | Backend language(s): **TypeScript (Node.js)** | Accepted | Phase 0 | [0001](adr/0001-language-for-engine-and-backend.md) |
| TD-002 | Engine language and sharing with the client: **TypeScript, shared package** | Accepted | Phase 1 | [0001](adr/0001-language-for-engine-and-backend.md) |
| TD-003 | Repo structure: **pnpm workspaces monorepo** (`packages/engine`, `packages/protocol`, `apps/server`, `apps/web`) + dependency policy | Accepted | Phase 0 | [0002](adr/0002-monorepo-runtimes-and-interim-storage.md) |
| TD-004 | Tests: **Vitest + fast-check + @vitest/coverage-v8**; ESLint purity guards | Accepted | Phase 1 | [0003](adr/0003-test-tooling-and-purity-guards.md) |
| TD-005 | Relational Domain Store: **Supabase Postgres** (project "Vegas", Singapore), private `vegas` schema, RLS on every table, migrations in `supabase/migrations/` | Accepted | — | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-006 | Live State + Cache: **in-process state + between-hands snapshots** in Postgres; a hand in progress at a restart is voided | Accepted | — | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-007 | Durable Event Log: **append-only `vegas.events` table** (unique stream + seq; no UPDATE/DELETE by grant and trigger); chip-moving events stored before they are announced, in-hand events queued | Accepted | — | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-008 | Client framework: **React + Vite**; PWA tooling Open | Accepted (framework) | Phase 3 | [0002](adr/0002-monorepo-runtimes-and-interim-storage.md) |
| TD-009 | HTTP API: **Node built-in `node:http`, no framework** (interim) | Accepted | Phase 3 | [0002](adr/0002-monorepo-runtimes-and-interim-storage.md) |
| TD-010 | Realtime: **`ws` with our own protocol** | Accepted | Phase 3 | [0002](adr/0002-monorepo-runtimes-and-interim-storage.md) |
| TD-011 | Hosting: **Vercel** (web) + **Render** free web service, Singapore (game server) | Accepted | — | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-012 | Sign-in: **Supabase Auth**, email + password. Pilot: confirmation off, sign-up closed, owner-created accounts. Amended 2026-12-12 (P5): open sign-up with a 6-digit email code (OTP, 10 minutes), then a password; Forgot password by the same code; email through Supabase custom SMTP with a dedicated Gmail account and an App Password (no domain, ₹0 rule; replaces Resend) | Accepted | — | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-013 | Crypto primitives for the fairness protocol: **SHA-256 commitments, HMAC-SHA-256 deck key, HMAC-SHA-256 counter-mode generator, length-prefixed domain-separated inputs** (node:crypto in the server, Web Crypto in the browser; no package). Specified in `docs/verifiable-shuffle.md` §2 | Accepted (owner, 2026-12-15) | Phase 2 | — |
| TD-014 | Encryption of restricted event fields: **AES-256-GCM in the game server**, key in Render's environment and backed up by the owner outside the repo | Accepted | — | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-015 | Observability (traces, metrics, logs) | Open | Phase 3 | — |
| TD-016 | Equity calculation for the all-in EV stat | Open | Phase 8 | — |
| TD-017 | Fonts, asset pipeline and licensing | Open | Phase 4 | — |
| TD-018 | Hand-history export formats (PokerStars text, Vegas JSON schema) | Open | Phase 8 | — |
| TD-019 | Projection worker / job runner | Open | Phase 3 | — |
| TD-020 | Browser end-to-end tests: **@playwright/test 1.65.1**, using the installed Google Chrome (`channel: "chrome"`), no browser download. Amended 2026-12-09: a WebKit smoke job on pull requests downloads the WebKit build matching 1.65.1 (`playwright install --with-deps webkit`) for four key flows (`apps/web/playwright.webkit.config.ts`) | Accepted | Table experience | — |
| TD-021 | Table motion: **GSAP 3.15.1** (core + CustomEase), web client only, through `lib/motion.ts`, motion tokens only; each animation approved by number | Accepted | Polish | [0004](adr/0004-gsap-for-table-motion.md) |
| TD-022 | Postgres driver (game server): **postgres 4.1.1** (porsager/postgres; released 2026-11-11; no dependencies) | Accepted | — | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-023 | JWT verification (game server, Supabase JWKS): **jose 6.2.18** (released 2026-11-18); installed in P3 (`apps/server/src/auth.ts`, no dependencies) | Accepted | — | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-024 | Sign-in client (web app only, sign-in only): **@supabase/supabase-js 2.119.2** (released 2026-11-19); installed in P3 (`apps/web/src/account/auth.ts`, loaded lazily in its own chunk). Pulls in, all pinned by the lockfile and older than 7 days: @supabase/auth-js, functions-js, postgrest-js, realtime-js, storage-js 2.119.2 (2026-11-19), @supabase/phoenix 0.4.5, iceberg-js 0.8.1, tslib 2.8.1 | Accepted | — | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-025 | Container runtime for database tests (development and CI only): **Docker**. Locally Docker Desktop (Engine 29.10.1, built 2026-11-24) runs the throwaway test database `vegas-pg` from `postgres:17-alpine` (17.12, built 2026-11-18); in CI the same image runs as a GitHub Actions service container, pinned by digest. Never used in production; not a package dependency | Accepted | P1 | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-026 | **Supabase CLI 2.106.0** (released 2026-06-11; Homebrew), development only: before a migration is merged, apply it to Supabase's own Postgres image (`supabase/postgres` 17.6.1.134, where `postgres` is not a superuser) to prove it runs there. Not a package dependency and not used in CI; production migrations are applied by the Supabase GitHub integration on push to `main`. Amended 2026-12-12 (P5): `supabase start` runs the local stack for Auth tests, limited to Postgres, Auth (GoTrue, pinned to production's version) and the Mailpit test inbox; the other services are excluded. Development only, never production | Accepted | P1 | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-029 | CAPTCHA: **Cloudflare Turnstile** (free plan, no card), through Supabase Auth's built-in CAPTCHA support on sign-up, password reset and sign-in. The web app loads Cloudflare's script from `challenges.cloudflare.com` only in the sign-in dialogs; no package. Tests use Cloudflare's published test keys | Accepted | P5 | [0005](adr/0005-hosting-database-auth-email.md) |
| TD-028 | Accessibility scan in the end-to-end tests (development and CI only): **@axe-core/playwright 4.14.1** (released 2026-11-24), which pulls in **axe-core 4.14.1** (released 2026-11-16, MPL-2.0); both meet the 7-day rule and are pinned by the lockfile. `apps/web/e2e/a11y.spec.ts` scans the key screens for WCAG 2.1 A and AA violations. Not part of the web bundle | Accepted | — | — |
| TD-027 | Backup tooling (GitHub runner only, `backup.yml`): **age v1.3.2** (released 2026-08-29, meets the 7-day rule; encrypts each dump to the owner's public key), downloaded from the official GitHub release `FiloSottile/age` and checked against its pinned SHA-256 (`age-v1.3.2-linux-amd64.tar.gz`: `cbe24006683f8eb669266162894b9a522a1af52f2665fbc63a4bb032ed26ac10`, matching GitHub's recorded asset digest) before use. age v1.3.0+ supports post-quantum recipients (`age1pq1…`, ML-KEM-768 + X25519) natively; Ubuntu's apt package is older and does not. v1.4.0 (2026-12-01) becomes eligible on 2026-12-08; files from v1.3.2 decrypt with v1.4.0. And **pg_dump 17** (PostgreSQL client from the official PGDG apt repository, signed), installed fresh on each run; an OS package, so not pinned like npm packages; it must be the server's major version (17) or newer | Accepted | P1 | [0005](adr/0005-hosting-database-auth-email.md) |

Product rule decisions that were open in v0.1 are now resolved (`PRD.md` §16). Remaining product questions: `PRD.md` §17.

---

## 5. Candidate Options (not approved; for owner review)

Options are inputs to the owner's decision. Agents MUST NOT implement any of them until `Accepted`.

### TD-001 / TD-002 Language
Full memo: [ADR 0001](adr/0001-language-for-engine-and-backend.md) (`Accepted` 2026-12-02).

| Option | Pros | Cons |
|---|---|---|
| TypeScript end-to-end | One language; the engine and fairness code run in the browser verifier and replayer unchanged; shared schemas | Slower for evaluator-heavy work (all-in EV, Omaha); IEEE-754 numbers need care |
| Go backend + TS client | Strong concurrency for WebSocket tables; simple deploys | Verifier needs a second implementation or Go→WASM (large bundle); duplicated schemas |
| Rust engine + TS elsewhere | Fastest evaluator; compile-time purity; WASM verifier shares the exact engine | Steepest curve; two languages plus a WASM boundary |

### TD-003 Repo structure
| Option | Pros | Cons |
|---|---|---|
| Monorepo with packages (`engine`, `fairness`, `server`, `client`) | Shared code and schemas; one CI; atomic changes | Tooling setup |
| Separate repos | Independent releases | Version skew between engine copies, against NFR-010 |

### TD-005 Relational Domain Store
| Option | Pros | Cons |
|---|---|---|
| PostgreSQL | ACID, JSON columns, mature, can host the event log too | Ops if self-hosted |
| SQLite (dev / single-node) | Zero setup | Not for multi-instance production |
| MySQL | Mature, widely hosted | Weaker JSON features for this use |

### TD-006 Live State + Cache
| Option | Pros | Cons |
|---|---|---|
| Redis-compatible store | TTL, pub/sub, fast | Extra service; persistence config |
| In-process state + snapshots to the relational store | Simplest for 100 tables (NFR-004) | One instance per table; scaling needs table affinity |

### TD-007 Durable Event Log
| Option | Pros | Cons |
|---|---|---|
| Append-only table in the relational store | One fewer system; transactions; unique `(streamId, seq)` | Enforce no UPDATE/DELETE via permissions |
| Dedicated event store | Built for streams | New infrastructure |
| Log platform (Kafka-class) | Throughput, fan-out | Heavy for v1 scale |

### TD-008 Client framework + PWA
| Option | Pros | Cons |
|---|---|---|
| Component framework with a canvas or SVG table layer | Rich UI ecosystem; table rendering optimized separately | Two rendering models to keep consistent |
| DOM/CSS-only table | Simplest accessibility; easy theming with CSS variables | Harder to reach realistic lighting and 60 fps animation on low-end phones |
| Game-rendering library (WebGL) for the table | Best visuals and animation | Accessibility layer must be built in parallel; larger bundle |

### TD-010 Realtime
| Option | Pros | Cons |
|---|---|---|
| Raw WebSocket server with our own protocol (`PRD.md` §11.3) | Full control of `seq`, de-dup, redaction | Reconnect and backpressure handled by us |
| Realtime library with rooms and reconnect | Faster to build | Must not leak frames across recipients; library protocol adds surface |
| Managed realtime service | No ops | Per-recipient redaction must still happen server-side; vendor lock-in |

### TD-011 Hosting
| Option | Pros | Cons |
|---|---|---|
| Single region PaaS with managed database | Simple; fits v1 scale | Long-lived WebSocket support and sticky routing vary by provider |
| Containers on a VM / managed container service | Control over sockets and affinity | More ops |
| Serverless + managed realtime | Scales to zero | Stateful tables fit poorly |

### TD-012 Sign-in (`OQ-1`)
| Option | Pros | Cons |
|---|---|---|
| Email magic link | No passwords; allowlist by email is natural | Needs an email provider; deliverability |
| OAuth (e.g. Google, Apple) | Familiar; no email sending | Provider accounts required; allowlist by provider email |
| Passkeys | Phishing-resistant | Recovery flow needed; newer for some users |

### TD-013 Fairness crypto primitives
| Option | Pros | Cons |
|---|---|---|
| SHA-256 commitments + HMAC-SHA-256 key derivation + HMAC-SHA-256 counter-mode generator | Available in every platform and browser natively; easy to re-implement in an independent verifier | Slower than a stream cipher (irrelevant: ~51 draws per hand) |
| SHA-256 + HKDF + ChaCha20 keystream | Standard KDF; fast generator | ChaCha20 not in every browser's native crypto API (needs a small vetted implementation) |
| BLAKE3 for hashing and XOF | Fast, single primitive | Not native in browsers; less familiar to verifier authors |

Any option must: be domain-separated, produce unbiased integers via rejection sampling, and come with published test vectors.

### TD-014 Restricted field encryption
| Option | Pros | Cons |
|---|---|---|
| Application-level envelope encryption with a per-session data key | Fine-grained; supports session purge by key deletion | Key management |
| Database-level column encryption + strict roles | Simpler | Coarser control |

### TD-016 Equity (all-in EV)
| Option | Pros | Cons |
|---|---|---|
| Exact enumeration when cheap + seeded Monte Carlo otherwise | Deterministic, simple | Multiway Omaha preflop needs sampling |
| Precomputed preflop tables + enumeration postflop | Fast | Table generation and storage per variant |

### TD-019 Projection runner
| Option | Pros | Cons |
|---|---|---|
| Workers tailing the event log table | No new infrastructure | Throughput ceiling (fine for v1) |
| Queue-based workers | Durable, scalable | Extra service |

---

## 6. Decision Process

1. Agent drafts ≥ 2 options with trade-offs (here or as an ADR with status `Proposed`).
2. Owner selects → agent writes or completes the ADR → status `Accepted`.
3. Agent updates this register, `AGENT.md`, `architecture.md` (if architectural) and `mvp-plan.md` (if scope).
4. Reversing a decision → new ADR; old one `Superseded`.

ADR template: [`docs/adr/0000-template.md`](adr/0000-template.md).

---

## 7. Change Log

| Date | Change | By |
|---|---|---|
| 2026-10-23 | Initial register (AI-coach plan v0.1) | Owner |
| 2026-11-16 | TD-001/TD-002 → `Proposed` (ADR 0001) | Owner |
| 2026-12-02 | Owner accepted ADR 0001 (TypeScript end-to-end), ADR 0002 (pnpm monorepo; Node.js + `ws`; React + Vite; interim in-memory stores; exact pins with a 7-day release-age rule) and ADR 0003 (Vitest, fast-check, purity guards). TD-001–004, TD-008–010 Accepted; TD-005–007 Accepted as interim in-memory | Owner |
| 2026-12-12 | P5 (open sign-up): TD-012 and TD-026 amended, TD-029 (Cloudflare Turnstile) Accepted, ADR 0005 amended. ₹0 rule: Gmail SMTP instead of Resend | Owner |
| 2026-12-09 | TD-028 Accepted: the owner allowed an axe-core accessibility scan in the Playwright runs (QA audit 2026-12-09 fixes). TD-020 amended: a small WebKit smoke job on every pull request (owner's brief, same day) | Owner |
| 2026-12-03 | TD-020 Accepted: owner approved `@playwright/test` 1.65.1 (released 2026-11-13, meets the 7-day rule) for 2- and 3-browser end-to-end tests. Tests run against the Google Chrome already installed locally and on GitHub's Ubuntu runners, so no browser binary is downloaded | Owner |
| 2026-12-06 | ADR 0005 Accepted: Vercel + Render (Singapore) + Supabase (Postgres + Auth, Singapore), Resend later. TD-005, TD-006, TD-007, TD-011, TD-012 and TD-014 Accepted; TD-022 (postgres 4.1.1), TD-023 (jose 6.2.18) and TD-024 (@supabase/supabase-js 2.119.2) approved, each released at least 7 days before adoption. Decisions in `persistence-audit.md` §4 | Owner |
| 2026-12-06 | TD-027 amended: age moved from Ubuntu's apt package (too old for the owner's post-quantum `age1pq1…` key) to the official v1.3.2 release, pinned by version and SHA-256 | Owner |
| 2026-12-06 | TD-025 (Docker), TD-026 (Supabase CLI 2.106.0) and TD-027 (age and pg_dump 17 for backups) recorded at the owner's request: development, CI and backup tooling only, none of it a package dependency or part of production | Owner |
| 2026-12-06 | TD-021 Accepted (ADR 0004): owner approved GSAP 3.15.1 (released 2026-11-04, meets the 7-day rule; no dependencies) for selective table motion, under Webflow's Standard No-Charge License (recorded in `asset-licenses.md`). Animations are written only after the owner approves them by number | Owner |
| 2026-12-02 | Rescope to home-game platform: locked decisions rewritten; register renumbered (TD-008 client, TD-012 sign-in, TD-013 fairness crypto, TD-017 assets, TD-018 export, TD-019 projections); analysis, coach and knowledge decisions removed. Old register archived at tag `archive/old-plan-v0.1` | Owner + agent |
