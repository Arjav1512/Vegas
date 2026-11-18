<!--
Read CONTRIBUTING.md before opening a pull request.
One task per pull request. Documentation-only PRs can mark checklist items that don't apply as N/A.
Never paste real hole cards, seeds, tokens, or user data here.
-->

## Summary

<!-- What does this change do, and why is it needed? -->

## Scope

- **Phase:** <!-- e.g. 1 -->
- **Task:** <!-- e.g. 1.2 Hand evaluator (docs/mvp-plan.md) -->
- **Requirements:** <!-- e.g. ENG-012, ENG-013 -->
- **Decisions relied on:** <!-- TD-xxx / ADR NNNN — must be Locked or Accepted -->
- **Closes:** <!-- #issue -->

## Open Questions and Assumptions

- **Open questions touched (`OQ-n`) and how they stay configurable:**
- **Assumptions implemented (`[A]` items):**

## Testing

<!--
Which tests were added or changed?
For engine changes, list the docs/game-rules.md §14 matrix items covered.
-->

## Definition of Done

- [ ] Tests cover new or changed behaviour, and the suite is green
- [ ] No invariant (`INV-1` … `INV-10`) is weakened
- [ ] No unapproved dependency or infrastructure
- [ ] Schema changes are versioned, with an upcaster and fixture
- [ ] Docs updated if an architecture decision changed (`AGENT.md`, diagram + `docs/architecture.svg`, `docs/PRD.md`)
- [ ] No secrets, tokens, or real user data
- [ ] Commit messages explain why

## Security Checklist (`docs/security.md` §11)

- [ ] No client-trusted state, cards, or legality
- [ ] All client-facing game state goes through `viewFor`
- [ ] No hole cards, seeds, deck order, tokens, or secrets in logs, errors, or traces
- [ ] Every new endpoint or WebSocket message has schema validation, a rate limit, and an authorization test
- [ ] Analysis and report paths return 409 for live hands
- [ ] The engine is still pure (no I/O, no global RNG)
- [ ] The event log is still append-only; schema changes are versioned
- [ ] No new dependency without an `Accepted` TD
