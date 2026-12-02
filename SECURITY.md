# Security Policy

Vegas handles hidden information (hole cards, discards, deck order, shuffle seeds), private table access and a provably fair shuffle, so security and fairness problems are treated as the highest priority.

This file explains how to report a problem. The security design itself (invariants, threat model, identity, fairness protocol, anti-HUD measures) lives in [`docs/security.md`](docs/security.md).

## Supported Versions

Vegas is in Phase 0 and has no released or deployed versions. Reports about the design documents are welcome now: a flaw caught in the specs is cheaper to fix than one caught in code.

| Version | Supported |
|---|---|
| `main` (pre-release) | ✅ |

This table will be updated when the first version is deployed.

## Reporting a Vulnerability

**Do not open a public issue, pull request or discussion for a security or fairness problem.**

- **While the repository is private:** contact the repository owner directly through a private channel.
- **Once the repository is public:** use GitHub's **Report a vulnerability** button on the Security tab.

Please include:
- What the problem is and which component or document it affects
- Steps to reproduce, or the passage in the specs that allows it
- The impact: what an attacker or cheating player could see or do
- Any invariant it breaks (`INV-1` … `INV-13`)
- A suggested fix, if you have one

Use only synthetic data. Never include real players' cards, seeds, invite or guest tokens, session secrets or personal data.

## What Counts as a Security Issue

Report anything that could:
- Reveal hole cards, discards, mucked or folded cards, burn cards, deck order or seeds to anyone not entitled to them (`INV-2`)
- Let anyone, including the operator or a single player, choose, bias or predict the deck, or make verification pass for a deck that was not fairly derived (`INV-10`)
- Let a client submit forged game state, cards or illegal actions that the server accepts (`INV-1`)
- Give a player in-hand information beyond a real table (HUD data, odds, strength, opponent stats) or a machine-readable hand log during play (`INV-8`, `INV-9`)
- Let someone join a table without a valid invite, seat or membership, hijack a guest seat, or reuse, guess or forge tokens (`INV-7`)
- Create an account while bypassing the sign-up allowlist
- Modify or delete entries in the event log, or make the ledger disagree with it (`INV-4`, `INV-11`)
- Leak secrets, tokens or personal data through logs, errors, traces or APIs
- Bypass authentication, authorization or rate limits

General bugs that don't affect fairness, privacy or access belong in a normal issue.

## What Happens Next

1. The owner acknowledges the report, aiming to respond within 3 business days.
2. The owner confirms the issue and its severity and agrees next steps with you.
3. The fix is developed privately, following [`docs/security.md`](docs/security.md) §12.
4. The issue is disclosed once fixed. Reporters are credited unless they prefer not to be.

## Testing Guidelines

- Test only against your own local or test environments.
- Never test against other people's accounts, tables or games.
- No denial-of-service or load tests against shared environments without the owner's approval.

## Scope Notes

Vegas is play money only, permanently. There are no payments or prizes to attack; any report suggesting money handling is a scope issue for the owner.
