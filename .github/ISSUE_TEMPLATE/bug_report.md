---
name: Bug report
about: Behaviour that differs from the specs (game rules, API, UI, analysis, coach)
title: "[Bug] "
labels: bug
---

<!--
Security problems (hidden-card leaks, predictable shuffle, room-access bypass, exposed secrets)
must NOT be reported here. Follow SECURITY.md instead.
Use synthetic data only. Never paste real hole cards, seeds, tokens, or personal data.
-->

## Summary

<!-- One or two sentences describing the problem. -->

## Expected Behaviour

<!-- What should happen? Cite the spec: e.g. docs/game-rules.md §10.3, ENG-017. -->

## Actual Behaviour

<!-- What happens instead? Include error codes such as BAD_AMOUNT or NOT_YOUR_TURN. -->

## Reproduction

For game-logic bugs, fill in everything that applies:

- **Table config:** <!-- blinds, ante, max seats, starting stack -->
- **Seats and stacks:** <!-- e.g. seat 1: 200, seat 2: 150, seat 3: 40 -->
- **Button seat:**
- **RNG seed or fixed deck:**
- **Hole cards and board:** <!-- card notation, e.g. seat 1 Ah Kd; board Qs Jh 2c 7d 9s -->
- **Action sequence:** <!-- e.g. PREFLOP: s3 RAISE to 6, s1 CALL, s2 ALL_IN 40 ... -->

For other bugs, list the steps to reproduce.

## Environment

- **Commit SHA:**
- **Versions:** <!-- engineVersion / schemaVersion / analysisVersion / coachVersion, if relevant -->
- **Client:** <!-- browser and OS, if relevant -->

## Logs or Screenshots

<!-- Redact anything private before pasting. -->
