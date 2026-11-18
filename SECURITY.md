# Security Policy

Vegas handles hidden information (hole cards, deck order, shuffle seeds) and private room access, so security and fairness problems are treated as the highest priority.

This file explains how to report a problem. The security design itself (invariants, threat model, redaction and randomness rules) lives in [`docs/security.md`](docs/security.md).

## Supported Versions

Vegas is in Phase 0 and has no released or deployed versions. Reports about the design documents are welcome now, because a flaw caught in the specs is cheaper to fix than one caught in code.

| Version | Supported |
|---|---|
| `main` (pre-release) | ✅ |

This table will be updated when the first version is deployed.

## Reporting a Vulnerability

**Do not open a public issue, pull request, or discussion for a security problem.**

- **While the repository is private:** contact the repository owner directly through a private channel (direct message or email).
- **Once the repository is public:** use GitHub's **Report a vulnerability** button on the Security tab (private vulnerability reporting).

Please include:

- What the problem is and which component or document it affects
- Steps to reproduce, or the passage in the specs that allows it
- The impact: what an attacker or cheating player could see or do
- Any invariant it breaks (`INV-1` … `INV-10`)
- A suggested fix, if you have one

Use only synthetic data in reports. Never include real players' hole cards, seeds, invite tokens, session secrets, or personal data.

## What Counts as a Security Issue

Report anything that could:

- Reveal hole cards, mucked or folded cards, burn cards, deck order, or seeds to anyone not entitled to them (`INV-2`, `INV-9`)
- Make the shuffle predictable or biased
- Let a client submit forged game state, cards, or illegal actions that the server accepts (`INV-1`)
- Give a player analysis, equity, or coaching during a live hand (core design rule, `INV-6`)
- Let someone join a room without a valid invite or membership, or reuse, guess, or forge invite tokens (`INV-7`)
- Modify or delete entries in the hand event log (`INV-3`)
- Leak secrets, tokens, or personal data through logs, errors, traces, APIs, or LLM requests
- Bypass authentication, authorization, or rate limits

General bugs that don't affect fairness, privacy, or access belong in a normal issue.

## What Happens Next

1. The owner acknowledges the report, aiming to respond within 3 business days.
2. The owner confirms the issue and its severity and agrees on next steps with you.
3. The fix is developed privately. Incident steps follow [`docs/security.md`](docs/security.md) §12: preserve evidence, stop affected services if any are running, and rotate exposed secrets immediately.
4. The issue is disclosed once a fix is in place. Reporters are credited unless they prefer not to be.

## Testing Guidelines

- Test only against your own local or test environments.
- Never test against other people's accounts, rooms, or games.
- Do not run denial-of-service or load tests against shared environments without the owner's approval.

## Scope Notes

Vegas is planned as play-money only. Anything involving real-money wagering is out of scope (`OQ-1`).
