# Chat bubble and composer

Table chat.

## Anatomy

- Others: avatar 28 + bubble max 78%, radius 14 14 14 4, bg `surface2`, border `line`, padding 8 12; name 12/600 `text2`; text 15/21; time mono 12/16 `text3` (was 11; Taste finding 11)
- Mine: right, radius 14 14 4 14, bg `theme.accentTint` .12, border accent .3
- System line: centred 13 `text3`
- Composer: field 48 (radius 12, emoji ib inside) + send button 48x48 primary (send icon)

## Variants

| Variant | Spec |
|---|---|
| read-only (watcher) | composer replaced by 'Take a seat to chat' + Take a seat |

## States

| State | Spec |
|---|---|
| muted user | system line; their composer disabled |

## Accessibility

- New messages polite; not announced when panel closed (badge instead).

## Used in

P11, P11d.
