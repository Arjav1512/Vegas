# Proposal: text assertions for the screens with visual snapshots

**Status: APPROVED by the owner 2026-12-08, and built** (`apps/web/e2e/labels.spec.ts`, 106 checks). The owner
added "Sign in to host", "Hosting as …", "Keep this session on your account?", "Saved to your account", the sign-in
error and the overpay error (new dev fixtures `A1SignInError`, `A2CreateSignedIn`, `A3CreateSignedOut`,
`A4KeepSession`, `A5Saved`), and L1-L5 with visual snapshots.

Corrections found while building it (the spec is the source of truth; the list below is the proposal as written):
- **Matching uses the rendered text** (`innerText`), or the written text for CSS-uppercased headers. Playwright's
  exact text match glues split spans together ("Min" + "40" reads "Min40").
- **Labels with a timer or amount** match as shown: "Continue · 0:08", "Muck · 0:05", "Save · +35",
  "Discard 7".
- **Aria-only names were dropped:** "Send" (chat) and the phone's "Copy invite link" are icon buttons with no
  visible text.
- **Phones show only the newest toast** (E3).
- **The desktop Create table note** reads "You get a link to share and approve every seat. Hosting as
  maya@example.com." On phones it is "Hosting as maya@example.com.".
- **S4 "Copy"** is a text button on desktop and an icon on phones, not two different words.
- **One more difference:** the phone Create table button reads "Create table · NLH 1/2"; desktop says "Create
  table".

**Why:** the visual snapshots allow 0.5% of pixels to differ, so a one-word change can pass. "CSV" → "Download CSV"
on the P7 phone ledger did. The owner asked not to change the tolerance, but to add text checks for the key labels,
so a wording change fails a test even when the pixels barely change.

## How it would work

- **One table-driven spec,** `apps/web/e2e/labels.spec.ts`, over the same dev screens and frames as
  `visual.spec.ts`, from a list kept beside it.
- **It runs on every platform,** not only Linux, because text doesn't depend on font rendering. That makes it fast
  and part of every local run.
- **Each label is matched exactly** (`exact: true`, visible text only):
  - buttons, tabs and menu items by role and name;
  - other lines by their text.

  So "Download CSV" fails if it becomes "CSV" or "Download CSV file". An aria-only label (icon buttons like Menu or
  Chat) isn't checked here, because the pixels don't show it either.
- **Screens that must not show a label** get a "must not exist" check. For example, P9 while the session runs has
  no "Record payment".
- **The list is the source:** when a wording change is approved, it changes in the list in the same PR.

The labels below were read from the rendered dev screens.

## The list

The same on desktop and phone unless the layout is named.

### Entry and results
| Screen | Labels |
|---|---|
| E1 Landing | heading "Your home game, online." · "Create a table" · "Join" · "Sign in" |
| E2 Create table | heading "Create a table" · "Create table" · house rules "Run it twice", "Rabbit hunt", "7-2 bounty", "Bomb pots", "Bad beat jackpot", "High hand" |
| E3 Toasts | "Invite link copied" · "Blinds go up to 3/6 next hand" · "Message didn't send" · "Retry" · "Dismiss" (desktop) |
| E4 Sitting out | "Sit back in" |
| E5 Link invalid | heading "This table link doesn't work" · "Create your own table" |
| E7 Session ended | heading "Friday Night is over" · "Final standings" (desktop) · "Settle up" · the lead "8 payments square everyone up. Play money, so settle however your group does." · "1 of 8 paid · 2 partly paid" · "Record payment" · "Paid" · "Partly paid" · "Copy summary" · "Download CSV" · "Verify a hand" (desktop) · "New table, same settings" · phone tabs "Standings", "Settle up", "Verify" |

### Seats, waiting and pre-actions
| Screen | Labels |
|---|---|
| S2 Seat request | title "Sit in seat 4" · "Request seat" · "Cancel" (desktop) |
| S3 Host approval | "Kabir wants seat 4" · "Approve" · "Deny" · "Don't ask again" · "Edit buy-in" (desktop) / "Edit" (phone) |
| S4 Waiting (host) | "Start game" · "Shuffle seats" (desktop) / "Shuffle" (phone) · "Copy" (desktop) / "Copy invite link" (phone) · "Settings" |
| S5 Waiting (guest) | "Change buy-in" · "Stand up" |
| S6 Pre-actions | "Check/Fold" · "Check" · "Call any" |
| S6b Pre-actions, bet | "Fold" · "Call 20" · "Call any" |
| S7 Paused | "Resume" |
| S8 Reconnecting | "Retry" |

### Hands and variants
| Screen | Labels |
|---|---|
| H1, H2, H4, H8, V2, V4 | "Sit out next hand" |
| H3 Run it twice vote | "Run it twice" / "Run it once" (desktop) · "Twice" / "Once" (phone) |
| H5 Rabbit hunt | "Show cards" · "Rabbit shown" |
| H6 Show cards | "Show both" (desktop) / "Both" (phone) · "Muck" |
| H9 Jackpot | "Bad beat jackpot" · "Continue" |
| V1 PLO turn | "Fold" · "Call 20" · "Raise 70" · "Min 40" · "Pot 120" · "½ pot 70" (desktop) / "½ 70" (phone) |
| V1b PLO all-in | "All-in 96" |
| V3 Pineapple discard | "Discard" |

### Panels and dialogs
| Screen | Labels |
|---|---|
| P1 Menu | the host's items: "Players" · "Ledger" · "Hand log" · "Add chips" · "Sit out next hand" · "Stand up" · "Verify shuffle" · "End session" (as each layout shows them) |
| P2 / P3 / P4 Settings | tabs "Players", "Game", "Preferences" · "Update on next hand" · "Reset" (P2, P3) |
| P5 Players | title "Players" · "Kabir · seat 4" |
| P6 Edit stack | title "Edit stack" · "Correction", "Missed payout", "Prize", "Other" · "Save" · "Cancel" |
| P7 Ledger | tabs "Players", "Timeline", "Settle up" · "Balanced. Net adds up to 0." · "Download CSV" · "Settle up" |
| P8 Timeline | filters "All", "Chips", "Hands", "Seats" · "Download CSV" |
| P9 Settle up (preview) | "Preview from the stacks so far. It changes until the session ends; payments are recorded after that. Play money, so settle however your group does." · "Copy summary" · "Download CSV" · **no** "Record payment" |
| P10 Hand log | title "Hand log" · "Turn on in settings" · "The host has turned off the live log" (log off) |
| P11 Chat | "Send" · "Take a seat" (P11d) |
| P12 Reactions | "Nice hand" · "GG" · "Unlucky" · "Ship it" |
| P13 Add chips | title "Add chips" · "Add 200" · "Cancel" |
| P14 End session | title "End session?" · "End session" · "Cancel" |

### The play-money line
"Play money, so settle however your group does." is checked on every settlement surface that has a snapshot: E7
and P9. L2-L5 (lifetime ledger) have no visual snapshots yet; see question 2.

## Wording that differs between desktop and phone today

The inventory found labels that differ between the two layouts on the same screen. They follow the reference phone
frames, which shortened them for space, but the identical-wording rule (Taste finding 15) says otherwise:

| Screen | Desktop | Phone |
|---|---|---|
| S3 | Edit buy-in | Edit |
| S4 | Shuffle seats | Shuffle |
| S4 | Copy | Copy invite link |
| H3 | Run it twice / Run it once | Twice / Once |
| H6 | Show both | Both |
| V1 | ½ pot 70 | ½ 70 |

## Questions for the owner

1. **The list above:** add, remove or change anything?
2. **Lifetime ledger screens (L1-L5):** add them to the visual snapshots and to this list too? They have dev
   fixtures but no snapshots yet.
3. **The desktop/phone differences above:** pin them as they are now (each one becomes a deliberate, tested
   choice), or align them in a later change? If aligned, the list changes then.
