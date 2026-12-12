@AGENT.md

## Cost rule: ₹0 (owner, 2026-12-12)

The whole project must cost ₹0.
- No domain purchase, no paid plan, service, add-on or dependency.
- A new service is allowed only if its free tier needs no payment card. Never add a card to any other account (Render
  already has one, for Blueprint verification: its bandwidth overage would be billed, so the monthly check guards it).
- When a free limit gets close, say so and propose options; an upgrade is the owner's decision.
- The free limits, how to notice we are close, and the upgrade paths for later: `docs/deploy-checklist.md` §5.

## Read on demand

Load these when the task needs them (they are not imported, to keep context small):

| File | Read when |
|---|---|
| `docs/STATUS.md` | **Start here when resuming:** what is done, in progress, blocked, and the exact next step |
| `docs/PRD.md` | Requirements (IDs), user flows, data model, REST/WebSocket API, edge cases, open (`OQ-n`) and resolved (`RQ-n`) questions |
| `docs/game-rules.md` | Any engine or rules work: variant framework, betting, pots, evaluation, home-game rules, test matrix §19 |
| `docs/security.md` | Anything touching hidden information, identity (guests vs accounts), invites, fairness protocol, anti-HUD, logging, data protection |
| `docs/design-system/` | **Any UI work.** The Counter design system is the source of truth: `README.md` (developer rules: tokens only, never invent styles, `// SPEC-GAP:`), `tokens.json`, `foundations.md`, `components/`, `screens/`, `reference/` PNGs, `icons/`, `NEW-FUNCTIONALITY.md` |
| `docs/design.md` | Product-level UI principles and history; for visuals the design system wins |
| `docs/asset-licenses.md` | Before adding any font, emoji, image or sound that Vegas did not create |
| `docs/architecture.md` | Component boundaries and data flow |
| `docs/accounts.md` | Accounts (Supabase Auth): token checks, hosting rule, guest-to-account linking, the owner's Auth settings |
| `docs/ledger.md` | Lifetime ledger and settlements (P4): payments and reversals, who may record, the 30-day window, the API, the migration check |
| `docs/deployment.md` | Deploying (Vercel, Render, Supabase), environment variables, one writer during a deploy, the owner's setup and smoke test |
| `docs/deploy-checklist.md` | The live URLs, read-only production checks, bandwidth per player-hour, the billing guard, the owner's monthly checks |
| `docs/technical-decisions.md` + `docs/adr/` | Before using any language, framework, library, database or vendor |
| `docs/mvp-plan.md` | Choosing or scoping a task; phase exit criteria |
| `CONTRIBUTING.md` | Branch, commit and PR conventions |
