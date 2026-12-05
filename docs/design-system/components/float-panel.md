# Float panel, docked panel and rail (chat, hand log)

Non-modal panels that never cover the console.

## Anatomy

- Float (desktop 1280-1655): 400x548 at right 20 top 72, radius 16, bg `panel`, border `lineStrong`, `shadow.float`; header 64 (title 17/600), footer 72
- Docked (>= 1656): 360 wide, full height under the header, border-left `lineStrong`, no shadow; header 64, footer 76; the stage re-fits to the left
- Rail: 56x168 at left 1372 top 72, radius 16; icon button + unread badge, vertical label 12/500 `text2`

## Variants

| Variant | Spec |
|---|---|
| chat | composer footer |
| chat read-only (watchers) | footer: lock 16 + 'Take a seat to chat' 14 `text2` + secondary 'Take a seat' |
| hand log off | empty state + finished hands |
| hand log on | live banner + live hand + finished hands |

## States

| State | Spec |
|---|---|
| collapsed | acting seat under the float panel → rail until the action moves on |

## Behaviour

- No scrim. Esc closes.

## Accessibility

- `role=complementary`.

## Used in

P10, P11, P11b, P11c, P11d.
