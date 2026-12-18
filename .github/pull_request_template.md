<!--
Read CONTRIBUTING.md before opening a pull request.
One task per pull request. Never paste real cards, seeds, tokens, or user data here.

Small change (docs, a typo, a test, or a web fix that doesn't touch cards, seeds, tokens or chips)?
Fill in Summary and the three checks below, and delete everything from "Scope" down.
Engine, server, protocol or fairness changes: fill in the whole template.
-->

## Summary

<!-- What does this change do, and why is it needed? -->

## Small change checks

- [ ] `pnpm check:fast` passes
- [ ] No hole cards, seeds, tokens, secrets or real user data in the change
- [ ] Screens look the same, or the PR says what changed and shows it

## Scope

- **Phase:** <!-- e.g. 1 -->
- **Task:** <!-- e.g. 1.5 No-limit betting (docs/mvp-plan.md) -->
- **Requirements:** <!-- e.g. ENG-002, FAIR-001 -->
- **Variants / home-game rules affected:** <!-- NLHE, PLO4, PIN, DBO; RIT, bomb pot, 7-2, rabbit, show cards; or none -->
- **Decisions relied on:** <!-- TD-xxx / ADR NNNN — must be Locked or Accepted -->
- **Closes:** <!-- #issue -->

## Open Questions and Assumptions

- **Open questions touched (`OQ-n`) and how they stay configurable:**
- **Assumptions implemented (`[A]` items):**

## Testing

<!-- Tests added or changed. For engine work, list the docs/game-rules.md §19 items covered. -->

## Definition of Done

- [ ] Tests cover new or changed behaviour, and the suite is green
- [ ] No invariant (`INV-1` … `INV-13`) is weakened
- [ ] No unapproved dependency or infrastructure
- [ ] Schema changes are versioned, with an upcaster and fixture
- [ ] Docs updated if a decision or the architecture changed (`AGENT.md`, `docs/architecture.md`, `docs/PRD.md`)
- [ ] No secrets, tokens, or real user data
- [ ] Commit messages explain why

## Security and Fairness Checklist (`docs/security.md` §11)

- [ ] No client-trusted state, cards, amounts, or legality
- [ ] All client-facing hand state goes through `viewFor`
- [ ] No hole cards, discards, seeds, deck order, tokens, or secrets in logs, errors, or traces
- [ ] No hand log, history, or stats reachable for a live session; frames use per-session aliases
- [ ] No in-hand equity, odds, or opponent stats, and no hand-strength label for anyone else's hand (amended INV-8)
- [ ] New endpoint or WebSocket message has schema validation, a rate limit, and an authorization test
- [ ] Engine and fairness module still pure; test RNG unreachable in production
- [ ] Fairness protocol order intact (server commit → client commits → close → reveals)
- [ ] Event log still append-only
- [ ] No currency, payment, or prize concepts
