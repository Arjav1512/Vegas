# Reactions (tray, bubble, emoji)

Lightweight table reactions.

## Anatomy

- Tray: desktop popover from the header Reactions button, 400 wide at left 900 top 62, radius 16, padding 12; 8 emoji buttons 44x44 (Fluent Flat SVG 30); divider; quick-phrase chips (NEW)
- Phone: sheet at top 590, same content
- Bubble: 48 (phone 38) circle `surface2`, border `lineStrong`, `shadow.reaction`, emoji 28 (22)

## States

| State | Spec |
|---|---|
| button open | header ib selected |

## Behaviour

- Bubble: spring 320 ms, hold 2600, fade 200. Rate limit SPEC-GAP: product to decide.

## Accessibility

- Emoji `role=img aria-label` (e.g. 'face with tears of joy').

## Used in

P12.
