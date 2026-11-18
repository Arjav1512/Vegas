# Architecture Decision Records

Each significant technical decision for Vegas is recorded here as one Markdown file. The register of all decisions and their statuses lives in [`../technical-decisions.md`](../technical-decisions.md) §4.

## Rules

- Agents and contributors **propose**. Only the owner **decides**.
- Only decisions with status `Locked` or `Accepted` may be implemented.
- An ADR may be opened as `Proposed` to hold the options memo. It becomes `Accepted` when the owner fills in the Decision section and the register is updated.
- ADRs are never rewritten after acceptance. To change a decision, write a new ADR and mark the old one `Superseded by ADR NNNN`.
- When an ADR is accepted, update the register, `AGENT.md`, the architecture diagram and `docs/architecture.svg` (if architectural), and `docs/mvp-plan.md` (if scope changes).

## Naming

`NNNN-short-kebab-title.md`, numbered in order of creation, starting from `0001`. Copy [`0000-template.md`](0000-template.md) to start a new one.

## Index

| ADR | Title | Decision IDs | Status |
|---|---|---|---|
| [0001](0001-language-for-engine-and-backend.md) | Language for the rules engine and backend | TD-001, TD-002 | Proposed |

Expected next, once ADR 0001 is decided: repo structure and build tooling (`TD-003`), and test framework plus property-testing library (`TD-004`). Both are Phase 0/1 blockers and depend on the language choice.
