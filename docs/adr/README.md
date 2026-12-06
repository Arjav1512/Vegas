# Architecture Decision Records

Each significant technical decision for Vegas is recorded here as one Markdown file. The register of all decisions and their statuses lives in [`../technical-decisions.md`](../technical-decisions.md) §4.

## Rules

- Agents and contributors **propose**. Only the owner **decides**.
- Only decisions with status `Locked` or `Accepted` may be implemented.
- An ADR may be opened as `Proposed` to hold the options memo. It becomes `Accepted` when the owner fills in the Decision section and the register is updated.
- ADRs are never rewritten after acceptance. To change a decision, write a new ADR and mark the old one `Superseded by ADR NNNN`. A `Proposed` ADR may be revised (with a revision note) while it awaits a decision.
- When an ADR is accepted, update the register, `AGENT.md`, `docs/architecture.md` (if architectural), and `docs/mvp-plan.md` (if scope changes).

## Naming

`NNNN-short-kebab-title.md`, numbered in order of creation, starting from `0001`. Copy [`0000-template.md`](0000-template.md) to start a new one.

## Index

| ADR | Title | Decision IDs | Status |
|---|---|---|---|
| [0001](0001-language-for-engine-and-backend.md) | Language for the rules engine and backend: TypeScript end-to-end | TD-001, TD-002 | Accepted 2026-12-02 |
| [0002](0002-monorepo-runtimes-and-interim-storage.md) | Monorepo, runtimes, frameworks, interim in-memory storage, dependency policy | TD-003, TD-008, TD-009, TD-010 (interim TD-005–007) | Accepted 2026-12-02 |
| [0003](0003-test-tooling-and-purity-guards.md) | Vitest, fast-check, coverage, engine purity and test-only isolation guards | TD-004 | Accepted 2026-12-02 |

Expected next: durable stores (`TD-005`–`TD-007`) before Phase 3 recovery work; fairness crypto (`TD-013`) and restricted-field encryption (`TD-014`) for Phase 2.
| [0004](0004-gsap-for-table-motion.md) | GSAP for table motion | TD-021 | Accepted |
| [0005](0005-hosting-database-auth-email.md) | Hosting, database, authentication and email for the pilot | TD-005, TD-006, TD-007, TD-011, TD-012, TD-014, TD-022–TD-024 | Accepted |
