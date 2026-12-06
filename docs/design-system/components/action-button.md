# Action button

Fold / Check / Call / Bet / Raise and the pre-actions: one outlined family (owner-approved 2026-12-06). A coloured border and coloured label on the console ground, one bold line, wide and short, the shortcut key in a notch cut into the top border.

## Anatomy

- Box: full width of its slot, height 72 on desktop (`layout.desktop.actionSlots.height`) and 56 on the phone (`layout.phone.actionRow.height`), radius `radius.panelS` (12), border `border.medium` (1.5) in the tone's border colour, padding 0 2, label centred
- Label: `type.titleXs` (17/22 semibold), one line, the tone's label colour. "Check/Fold" is written without spaces so it fits (96 px against 98.7 px inside a desktop slot). `SPEC-GAP`: a five-digit amount ("Raise 12000", 102 px) runs about 4 px into the padding on desktop
- Key notch (desktop only): `type.kbd` in the tone's label colour, 10 from the right, its middle on the top border; the console ground (`surface1`) covers the top half and the line, so the line looks cut. Padding 0 4
- Chosen pre-action: a check icon 12 (stroke 2.6) in the notch before the key letter; on the phone (no key letters) the notch holds the check alone

## Tones

| Tone | Used for | Border | Label | Fill |
|---|---|---|---|---|
| danger | Fold | `color.dangerBorderHover` (60 %, clears 3:1) | `color.dangerText` | none |
| accent | Check, Call N | `theme.accent` (was `accentBorder50`, which read weaker than Fold's red; second-review finding 5) | `theme.accent` | none |
| strong | Bet N, Raise N, All-in N (the most prominent) | `theme.accent`, `border.strong` (2) | `theme.accent` | `theme.accentTint14` |
| neutral | pre-actions not chosen | `color.text3` (`lineStrong` is only 1.4:1) | `color.text1` | none |

## States

| State | Spec |
|---|---|
| hover | danger: border `color.danger`, fill `color.dangerSurface`; accent, strong: border stays `theme.accent`, fill `accentTint06` (strong `accentTint18`); neutral: border `accentBorder50`, fill `accentTint06` |
| pressed | danger `color.dangerSurfacePressed`; accent `accentTint12`; strong `accentTint12`; neutral `accentTint08` |
| focus | `shadow.focus` (2px `color.bg` gap + 2px `theme.focusRing`) |
| disabled | border `color.line`, label `color.text3`, no fill (while paused or reconnecting the whole console also dims to .6) |
| chosen (pre-action) | border `theme.accent` at `border.strong`, label accent, fill `accentTint14`, check in the notch; a chosen **Fold** (facing a bet) uses border `color.danger`, label `dangerText`, fill `color.dangerTint14` |

Colour transitions `motion.t-s` `ease-standard`; the check scales in from .6 over `t-s`.

## Contrast (measured in the gallery, all four themes)

Every label is at least 4.5:1 against its own fill over the console, and every border at least 3:1 against the console ground (WCAG 2.1 AA text and non-text contrast). Touch targets are 72 high on desktop, 56 on the phone, and at least 106 wide.

## Labels

- Your turn: Fold (F) · Check (K) or Call N (C) · Bet N / Raise N / All-in N (R)
- Pre-actions: see [pre-action-toggle.md](pre-action-toggle.md)
- `SPEC-GAP`: 'Fold, not check?' (design.md, free check) is wider than the button at any size in the type scale; that one transient label wraps to two lines inside the box.

## Accessibility

- `aria-keyshortcuts` carries the key; the notch is `aria-hidden`. Pre-actions use `aria-pressed`, and the chosen state is shown by the check as well as colour.

## Used in

Action panel (V1, V1b and every your-turn console), pre-actions (S6, S6b, S3, S7, S8, H7), and every other console
command that has a key (Taste finding 1, owner-approved 2026-12-06): Run it twice (strong, 2) / Run it once
(accent, 1) in H3, two rows 72 + 10 + 72 from top 26 (phone: Once / Twice side by side); Discard (strong, D) in V3
and Sit back in (strong, Enter) in E4, at the action row's top (64) with the footnote under them. Commands without a
key (Start game, Sit in seat N, Sit out next hand) keep the filled or secondary [button](button.md).
