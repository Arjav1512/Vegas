# Banners (reconnecting, action banner, live-log note)

Persistent or rolling status.

## Anatomy

- Reconnecting: desktop 300x56 at left 28 top 72 / phone 374x52 in the header slot; bg `warningSurface`, border `warningBorder`, radius 14; spinner 20 + 'Reconnecting…' 15/600 `warningText` + Retry (secondary, transparent, border `warningBorder`, h44)
- Action banner: in the header, never on the table (pilot feedback, 2026-12-21: on a phone it covered the top seats). Desktop: pill 40 high, centred in the header's free middle, between the level pill and the tools (avatar 24 + 'Leo checks' 14 + 'now' mono 12 `text3`). Phone: pill 30 high in the title's place for its 2 s; a toast or the host's request badge keeps the slot, and the action is still read out. A long name gives way (ellipsis); the action is always whole. bg rgba(16,18,21,.92), border `lineStrong`
- Live-log note: bg `theme.accentTint08`, border `theme.accentBorder35`, radius 12, eye 17 accent + text 14/20

## Behaviour

- Reconnecting: your turns still time out; 2 timeouts in a row sit you out. Action banner stays on even when the live log is off (NEW).

## Accessibility

- `role=status` polite.

## Used in

S8, P10, P10b.
