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
| [0001](0001-language-for-engine-and-backend.md) | Language for the rules engine and backend | TD-001, TD-002 | Proposed (context revised 2026-12-02) |

Expected next, once ADR 0001 is decided: repo structure and build tooling (`TD-003`), and test framework plus property-testing library (`TD-004`). Both block Phases 0–1. `TD-007`, `TD-013` and `TD-014` block Phase 2.
