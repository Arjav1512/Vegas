# ADR 0004: GSAP for table motion

- Status: Accepted (install and record, 2026-12-06). Each animation still needs the owner's approval by number before it is written.
- Date: 2026-12-06
- Decision ID: TD-021
- Related: design-system `foundations.md` §6 (Motion), `game-rules.md` §10.1 (paced runout), INV-2, INV-8

## Context

The table's motion is spread across three mechanisms: CSS transitions and keyframes (cards, panels, toasts),
the Web Animations API (chip and card flights in `table/counter/Flights.tsx`, with a hard-coded curve and a 2.2 s
floating label that are not motion tokens), and timing computed in `lib/cuePlan.ts`. The paced all-in runout
(server-driven, `runoutPause` 1000 ms) and the motion table in `foundations.md` §6 call for sequenced moments: a
deal, then a flip, then the winner highlight, with staggers and a single speed multiplier (Off / Normal / Fast)
that also honours `prefers-reduced-motion`. Sequencing those by hand with timeouts and per-element CSS delays is
fragile, and drifts from the tokens.

The owner asked for GSAP, used selectively, with this record, a licence entry, an exact pin and the 7-day rule.

## Options

1. **CSS + Web Animations API only (no dependency).** Pros: nothing to install; the browser's own engine. Cons: no
   timeline object, so sequences are chains of delays and promises; no shared time scale for the speed preference;
   every new moment repeats the plumbing; the current code already drifted from the tokens.
2. **GSAP 3.15.1 core (+ CustomEase).** Pros: timelines with labels and staggers; one global time scale for the
   speed preference; `gsap.matchMedia()` for reduced motion; `CustomEase` reproduces our cubic-bezier tokens
   exactly; no dependencies; framework-agnostic, works on refs in React. Cons: 6.3 MB unpacked package (only the
   imported modules ship: the minified core is 28.5 kB gzipped and CustomEase 3.7 kB, measured from 3.15.1); a proprietary, no-charge licence rather than
   an open-source one (see Consequences).
3. **Motion (formerly Framer Motion).** Pros: React-first API, MIT. Cons: ties motion to React components and
   re-renders; timelines across unrelated elements (seat, pot, board) are awkward; larger runtime for our use.
4. **anime.js 4.** Pros: small, MIT, has timelines. Cons: smaller ecosystem and fewer guarantees on long-term
   maintenance; no exact cubic-bezier parity with our tokens without custom code.

## Decision

Option 2, as the owner decided: **GSAP 3.15.1**, exact pin (`"gsap": "3.15.1"`), released 2026-11-04 (meets the
7-day release-age rule; pnpm's `minimumReleaseAge` enforced it on install). No transitive dependencies.

Rules for its use:

- **Selective.** Only the animations the owner approves by number (the proposal list for Batch 4). Everything else
  stays as it is: panels, sheets, dialogs, toasts, menus, toggles, the timer ring and reactions keep their CSS.
- **Web client only.** `apps/web` may import `gsap`; `packages/engine`, `packages/protocol` and `apps/server` never
  do (the engine stays pure).
- **Tokens only.** Durations, easings and staggers come from `motion` in `tokens.json` through the generated
  `tokens.ts`. Easings are registered once with `CustomEase` from the token curves (`standard`, `enter`, `exit`,
  `spring`); no GSAP named eases and no literal numbers in animation code.
- **One module.** All GSAP use goes through `apps/web/src/lib/motion.ts` (time scale from the speed preference,
  reduced motion through `gsap.matchMedia()`, token eases), so the library can be replaced in one place.
- **Plugins.** Core and `CustomEase` only. Any other plugin (Flip, SplitText, MotionPath, …) needs the owner's
  approval first.
- **Reduced motion.** Animation speed Off, or `prefers-reduced-motion: reduce`, runs each animation's reduced
  variant from the motion table (usually a 120 ms opacity change) or none; state is never hidden behind motion.
- **The server stays the clock.** Animations only play what the view already contains; they never reveal a card,
  amount or result earlier than the server sends it (INV-2), and they never delay input or the server's timers.

## Consequences

- **Licence.** GSAP ships under Webflow's "Standard 'No Charge' GSAP License" (effective 2025-04-30, last modified
  2025-05-30; https://gsap.com/standard-license). Commercial use on any website or web app is permitted at no
  charge, including the formerly paid plugins; no attribution is required; proprietary notices in the package must
  not be removed. The one prohibited use, building visual no-code animation tools that compete with Webflow, does
  not apply to Vegas. It is **not an open-source licence**: Webflow may amend it (versions released before an
  amendment stay usable under their original terms) and may revoke it for non-compliance. Mitigations: the exact
  pin (we keep 3.15.1's terms), the single `lib/motion.ts` boundary so a swap to the Web Animations API is local,
  and recorded in `docs/asset-licenses.md`.
- **Bundle.** Only imported modules ship (tree-shaken ES modules). Measure the build size when the first approved
  animation lands and record it in the PR.
- **Tests.** Animation code is presentation; unit tests cover the timeline plans (pure), and e2e and visual tests
  run with animation Off so screenshots stay deterministic.
- **Follow-up.** The existing Web Animations flights and the 2.2 s floating label move onto tokens if, and only if,
  an approved animation item replaces them.

## Invariant check

- [x] INV-1…INV-13 unaffected or strengthened: client-only presentation. No hidden information reaches the client
  because of animation (cards animate only once they are in the viewer's frame), and the server's pacing and timers
  are unchanged.
