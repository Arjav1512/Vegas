---
name: Bug report
about: Behaviour that differs from the specs (game rules, table, ledger, API, UI)
title: "[Bug] "
labels: bug
---

<!--
Security or fairness problems (hidden-card leaks, deck bias, verification bypass, table-access bypass,
exposed secrets) must NOT be reported here. Follow SECURITY.md instead.
Use synthetic data only. Never paste real cards, seeds, tokens, or personal data.
-->

## Summary

<!-- One or two sentences. -->

## Expected Behaviour

<!-- Cite the spec, e.g. docs/game-rules.md §12.2, HOME-001. -->

## Actual Behaviour

<!-- Include error codes such as BAD_AMOUNT or NOT_YOUR_TURN. -->

## Reproduction

For game-logic bugs, fill in everything that applies:

- **Variant:** <!-- NLHE / PLO4 / PIN / DBO -->
- **Home-game rules on:** <!-- run it twice, bomb pot (amount, boards), 7-2 (amount), rabbit hunt -->
- **Table config:** <!-- blinds, ante, seats, buy-in range -->
- **Seats and stacks:** <!-- e.g. seat 1: 200, seat 2: 150 -->
- **Button seat:**
- **Seed or fixed deck:**
- **Hole cards, discards and boards:** <!-- card notation; label boards and runs -->
- **Input sequence:** <!-- e.g. PREFLOP: s3 RAISE to 7, s1 CALL; DISCARD: s1 Kd ... -->

For other bugs, list the steps.

## Environment

- **Commit SHA:**
- **Versions:** <!-- engineVersion / fairnessVersion / schemaVersion -->
- **Client:** <!-- browser, OS, installed PWA or browser tab, layout (portrait/landscape), theme -->

## Logs or Screenshots

<!-- Redact anything private before pasting. -->
