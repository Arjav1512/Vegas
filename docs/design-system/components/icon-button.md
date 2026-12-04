# Icon button

Icon-only command (header, close, row actions, copy).

## Anatomy

- Container 44x44, radius 10, transparent, `color.text2`
- Icon 20 (18 in rows, 16 in toasts at 36x36)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| default | 44x44 | icon 20 | Header, close |
| compact | 36x36 | icon 16 | Toast dismiss, copy in verify (hit area extended to 44) |

## Variants

| Variant | Spec |
|---|---|
| default | as above |
| selected / open | bg `surface3`, icon `text1`, `aria-expanded=true` (menu, reactions tray) |

## States

| State | Spec |
|---|---|
| hover | bg `surface2`, icon `text1` |
| pressed | bg `surface3` |
| focus | `shadow.focus` (2px `color.bg` gap + 2px `theme.focusRing`) |
| disabled | opacity .4 |
| badge | unread count pill 18 high, `theme.accent` fill, mono 600 11, top-right inset 6 |

## Behaviour

- Header order desktop: Ledger, Hand log, Reactions, Chat, Menu (more). Phone: Menu (left) · title · Reactions, Chat.

## Accessibility

- `aria-label` required (e.g. "Hand log", "Close", "Copy invite link").

## Used in

All headers, panels, toasts.
