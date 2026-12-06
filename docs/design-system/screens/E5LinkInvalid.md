# E5LinkInvalid · Invite link doesn't work

**When:** Unknown or ended table.

**References:** `reference/E5LinkInvalidDesktop.png` (1440x900), `reference/E5LinkInvalidDesktop@2x.png`, `reference/E5LinkInvalidPhone.png` (390x844), `reference/E5LinkInvalidPhone@2x.png`

## Behaviour and states

- Explanation, paste another link, Create your own table, the attempted URL as a labelled caption: 'You tried' (13/18 `text3`) then the address in `text2` (was bare mono text that read like stray debug output; second-review finding 8).

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `E5LinkInvalidDesktop`

_Invite link doesn't work · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 72 |
| button:ghost | Sign in | 1172 | 14 | 83 | 44 |
| button:primary | Create a table | 1265 | 16 | 135 | 40 |
| button:secondary | Join | 875 | 389 | 65 | 52 |
| field | Paste an invite link | 541 | 405 | 311 | 21 |
| button:primary | Create your own table | 500 | 486 | 440 | 52 |

## Phone · 390x844 · `E5LinkInvalidPhone`

_Invite link doesn't work · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 60 |
| button:ghost | Sign in | 307 | 8 | 75 | 44 |
| button:secondary | Join | 301 | 328 | 65 | 52 |
| field | Paste an invite link | 65 | 344 | 213 | 21 |
| button:primary | Create your own table | 24 | 425 | 342 | 52 |
