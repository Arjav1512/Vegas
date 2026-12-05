# Vegas design system and frontend handoff

Vegas is a private, play-money poker table for friend groups' home games. This folder is the complete frontend specification. Claude Code implements directly from it.

## Files

| Path | What it is |
|---|---|
| `tokens.json` | Every design token with exact values, including per-theme values. **Single source of truth.** |
| `foundations.md` | Colour roles, themes, decks, type scale, spacing, layout geometry and breakpoints, radii, borders, shadows, z-index, iconography, motion, accessibility. |
| `components/*.md` | One file per component: anatomy, sizes, variants, every state, behaviour, tokens, accessibility. Index: `components/README.md`. |
| `screens/*.md` | One file per screen: desktop and phone layout with exact positions, the components used, states and behaviour. Index: `screens/README.md`. |
| `reference/` | PNG of every frame at exact frame size, `<Screen><Desktop|Phone>.png` (1x only). Names match `screens/<Screen>.md`, except `SystemFoundations.png` and `SystemComponents.png`, which are overview boards, not screens. The `@2x` PNGs are kept outside the repo (too large); ask the product owner if you need one. |
| `icons/` | Hole Cards favicon and app icon set (see `icons/README.md`). |
| `NEW-FUNCTIONALITY.md` | Every element that needs new product or backend work, deferred items, and existing rules the UI reflects. |

## Principles

1. **The table is the product.** Nothing permanent covers seats, the board, the pot or your console. Panels dock or float around them; transient UI (toasts) uses the header slot on phone.
2. **Nothing moves when it's your turn.** Pre-actions occupy the exact footprint of Fold / Call / Raise, so the button under your thumb or cursor is the same object before and during your turn.
3. **Fair by construction.** No HUDs, no opponent stats, no odds or equity, ever. The only hand helper is your own made-hand label. Shuffles are verifiable after the session.
4. **Numbers are Geist Mono.** Every chip count, timer, blind and amount uses tabular mono so columns never jitter.
5. **One accent per theme.** The theme accent marks the actionable and the current; gold is reserved for prize moments in every theme; warning amber is reserved for time pressure, away and connection states.
6. **Never colour alone.** Suits always show their glyph, nets always show a sign, states always carry an icon or text.

## Developer rules

- **Use tokens only.** Every colour, size, radius, shadow, duration and easing comes from `tokens.json` (generate CSS custom properties from it, e.g. `--color-surface2`, `--theme-accent`). No literal values in components except the geometry tables in `foundations.md` and `screens/*.md`, which are themselves tokens (`layout.*`).
- **Never invent styles.** If a state, size or variant is not specified, do not improvise. Flag it (see below) and use the closest specified component unchanged.
- **Flag anything the spec doesn't cover.** Add `// SPEC-GAP: <what is missing>` at the call site and list it in the PR description. Do not ship a SPEC-GAP silently.
- **Match the references.** Each screen must match `reference/<Screen>...png` at the frame size (1440x900 desktop, 1920x1080 wide desktop, 390x844 phone). Overlay-diff at 1x; tolerance: 1px for positions, exact for colours.
- **Fonts:** self-host Geist and Geist Mono variable woff2 (SIL OFL 1.1). Set `font-feature-settings: "tnum" 1` on the app root.
- **Emoji:** Microsoft Fluent Emoji, Flat style (MIT). Ship the SVGs; never render emoji with the system font. Chat text emoji are replaced by the same SVGs inline (18px).
- **Theme switching:** set `data-theme="jade|oxblood|ink|carbon"` on the root; theme tokens map to `--theme-*` variables. The deck follows the theme unless "Match deck to table" is off.
- **New functionality:** anything tagged `NEW` in a spec needs backend or product work first; `DEFERRED` is designed but must not be built now. See `NEW-FUNCTIONALITY.md`.
- **Accessibility is not optional:** WCAG 2.2 AA contrast (table in foundations), 44px hit targets, visible focus, full keyboard play, reduced motion, screen-reader labels as specified per component.

## Screen and component counts

- Screens: see `screens/README.md` (desktop 1440x900 and phone 390x844 for each; wide desktop 1920x1080 where docking is shown).
- Components: see `components/README.md`.
- Two specimen boards (also on the canvas, page "Design system"): `reference/SystemFoundations.png`, `reference/SystemComponents.png`. They are overview boards, not screens: there is no `screens/*.md` for them and they are not overlay-diff targets.
