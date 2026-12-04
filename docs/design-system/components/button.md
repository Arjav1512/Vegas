# Button

Text button for commands.

## Anatomy

- Container: height 44 (default), radius `radius.control` 10, padding 0 16, gap 8, `display: inline-flex`, centred
- Optional leading icon 18 (`size.icon.m`), stroke 1.7-2.2
- Label: Geist 600 15/1 (`body` weight 600), no wrap

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| s | 36 | 0 10-12 | Row actions (Deny/Approve in lists, Remove) |
| m | 40 | 0 12 | Preset buttons (Min 100 / 200 / 500), Verify a hand |
| default | 44 | 0 16 | Dialog footers, cancel/confirm |
| l | 52 | 0 16 | Panel footers, phone primary actions |
| xl | 56 | 0 16, radius 12-14 | Hero CTAs (Create a table, Sit in seat 1, Run it twice phone 60) |
| hero | 64 / 96 / 120 | radius 14-16 | Start game (96), Discard / Sit back in in the action footprint (120) |

## Variants

| Variant | Spec |
|---|---|
| primary (`.b1`) | bg `theme.accent`, border 1px same, text `theme.onAccent` |
| secondary (`.b2`) | bg `color.surface2`, border 1px `color.lineStrong`, text `color.text1` |
| ghost (`.b3`) | bg transparent, border 1px transparent, text `color.text2` |
| danger | bg `color.dangerSurface`, border 1px `color.dangerBorder`, text `color.dangerText`, icon `power` 18 |

## States

| State | Spec |
|---|---|
| default | as variant |
| hover | primary `theme.accentHover`; secondary bg `surface2Hover` + border `linePopover`; ghost bg `surface2` text `text1`; danger bg `dangerSurfaceHover`, border rgba(255,107,107,.6), text #ff9c9c |
| pressed | primary `theme.accentPressed`; secondary bg `surface3`; ghost bg `surface2Hover`; danger bg rgba(255,107,107,.24) |
| focus | `shadow.focus` (2px `color.bg` gap + 2px `theme.focusRing`) |
| disabled | opacity .4, `cursor: not-allowed`, `aria-disabled=true`; no hover |
| selected (preset) | secondary with bg `surface3`, border `lineDashed` #4a515a, `aria-pressed=true` |
| loading | 16px spinner (stroke = text colour, track 30%), label hidden but width locked, `aria-busy=true` |

## Behaviour

- Transitions: background/border/colour 120 ms `standard`.
- Enter/Space activates. Primary is the default action in dialogs (Enter).

## Accessibility

- Visible label always; icon-only uses Icon button.
- Danger actions confirm in a dialog (End session) or are reversible.

## Used in

Everywhere; see SystemComponents for the full state matrix.
