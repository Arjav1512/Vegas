# Security Policy

Vegas handles hidden information (hole cards, discards, deck order, shuffle seeds), private table access and a provably fair shuffle, so security and fairness problems are treated as the highest priority.

This file explains how to report a problem. The security design itself (invariants, threat model, identity, fairness protocol, anti-HUD measures) lives in [`docs/security.md`](docs/security.md).

## Supported Versions

Vegas runs as a live pilot (since December 2026) at https://vegas-web-pi.vercel.app, deployed from `main`. Only the
current `main` and the live site are supported.

| Version | Supported |
|---|---|
| `main` and the live pilot | ✅ |
| Anything older | ❌ |

## Reporting a Vulnerability

**Do not open a public issue, pull request or discussion for a security or fairness problem.**

Use GitHub's private vulnerability reporting: the **Report a vulnerability** button on this repository's
[Security tab](https://github.com/Arjav1512/Vegas/security/advisories/new). Only the owner sees the report.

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
- Host tables without a verified account, or past the hosting limits, or after the owner revoked hosting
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

- Test only against your own local or test environments (`pnpm dev` runs everything locally). The live pilot is a
  real group's game: don't create tables, accounts or data there to test.
- Never test against other people's accounts, tables or games.
- No denial-of-service or load tests against shared environments without the owner's approval.

## Scope Notes

Vegas is play money only, permanently. There are no payments or prizes to attack; any report suggesting money handling is a scope issue for the owner.
