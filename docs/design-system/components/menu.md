# Menu and row menu

Lists of commands.

## Anatomy

- Menu: 284 wide (phone sheet), radius 16, padding 8, bg `panel`; header (name 15/600 + 'You · host · 2h 14m' 13); items 44 high, radius 10, padding 0 12, icon 18 `text2` + label 15/500 (+ sub 12 `text3`) + trailing (tag, switch); dividers 1px `line` margin 6 0
- Row menu (on a drawer): 230 wide, bg `popover`, border `linePopover`, radius 14, padding 6, `shadow.popover`

## Variants

| Variant | Spec |
|---|---|
| danger item | text and icon `dangerText` |
| disabled item | opacity .5, `aria-disabled` (Verify shuffle during the session: sub 'Verifiable when the session ends') |

## States

| State | Spec |
|---|---|
| hover item | bg `surface2` |
| focus | focus ring |

## Behaviour

- Arrow keys navigate; Esc closes.

## Accessibility

- `role=menu` / `menuitem`.

## Used in

P1, P5.
