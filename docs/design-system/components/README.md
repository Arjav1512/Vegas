# Components

One file per component. Values are tokens (see `../tokens.json`) or exact px from the screen kit. States not listed are not designed: flag as `SPEC-GAP`.

| Component | File | Purpose |
|---|---|---|
| Button | [button.md](button.md) | Text button for commands. |
| Icon button | [icon-button.md](icon-button.md) | Icon-only command (header, close, row actions, copy). |
| Segmented control | [segmented-control.md](segmented-control.md) | Single choice among 2-5 short options; also tabs in panels. |
| Switch | [switch.md](switch.md) | Binary setting that applies (or stages) immediately. |
| Action button | [action-button.md](action-button.md) | Outlined Fold / Check / Call / Bet / Raise and pre-action buttons: one family, key in a notch. |
| Pre-action toggle | [pre-action-toggle.md](pre-action-toggle.md) | Queue an action while someone else acts. Occupies the exact footprint of the action button it precedes, so nothing moves when your turn arrives. |
| Chip (filter / preset / toggle chip) | [chip.md](chip.md) | Compact choice: presets, filters, reason chips, house-rule toggles, quick phrases. |
| Tag | [tag.md](tag.md) | Static status label next to a name. |
| Amount pill | [amount-pill.md](amount-pill.md) | Chip deltas and short labels on seats and next to stacks. |
| Field (text / number input) | [field.md](field.md) | Text and numeric entry. |
| Avatar | [avatar.md](avatar.md) | Player identity (initials). |
| Playing card | [playing-card.md](playing-card.md) | Face-up card for board and your hand. |
| Card back | [card-back.md](card-back.md) | Opponents' hidden cards beside their avatar. |
| Board | [board.md](board.md) | Community cards with empty slots. |
| Table (rail, felt, front edge) | [table.md](table.md) | The half-table seen from your seat. |
| Seat (desktop) | [seat.md](seat.md) | A player around the table. |
| Seat plate (phone) | [seat-plate.md](seat-plate.md) | Compact seat for 9-handed portrait. |
| Dealer button | [dealer-button.md](dealer-button.md) | Marks the dealer. |
| Bet chip and pill | [bet-chip.md](bet-chip.md) | A player's bet in front of them. |
| Pot and result display | [pot.md](pot.md) | Pot amount, and the result after a hand. |
| Chips to winner | [chip-trail.md](chip-trail.md) | Motion of chips from the pot to the winner. |
| Console | [console.md](console.md) | Your seat: cards, stack, status and actions. |
| Hand panel (your cards and made hand) | [hand-panel.md](hand-panel.md) | Your hole cards, stack and made-hand label. |
| Action panel (your turn) | [action-panel.md](action-panel.md) | Raise sizing and Fold / Call / Raise. |
| Timers (ring, pill, bar, vote ring) | [timer.md](timer.md) | Show remaining action time. |
| Header | [header.md](header.md) | Table identity, level and tools. |
| Drawer (desktop) | [drawer.md](drawer.md) | Modal side panel: settings, players, ledger. |
| Sheet (phone) | [sheet.md](sheet.md) | Phone panels and dialogs. |
| Dialog (desktop) | [dialog.md](dialog.md) | Focused task or confirmation. |
| Float panel, docked panel and rail (chat, hand log) | [float-panel.md](float-panel.md) | Non-modal panels that never cover the console. |
| Menu and row menu | [menu.md](menu.md) | Lists of commands. |
| Toast | [toast.md](toast.md) | Transient feedback. |
| Banners (reconnecting, action banner, live-log note) | [banner.md](banner.md) | Persistent or rolling status. |
| Notice card (seat request, paused, high hand) | [notice-card.md](notice-card.md) | Contextual cards over the table. |
| Seat request popover / sheet | [seat-request.md](seat-request.md) | Ask the host for a seat. |
| Reactions (tray, bubble, emoji) | [reactions.md](reactions.md) | Lightweight table reactions. |
| Emoji | [emoji.md](emoji.md) | One emoji set for every device. |
| Ledger table, timeline row, settle row | [ledger-table.md](ledger-table.md) | Money records. |
| Hand log entries | [log.md](log.md) | Live and finished hands. |
| Chat bubble and composer | [chat.md](chat.md) | Table chat. |
| Theme card and variant card | [theme-card.md](theme-card.md) | Visual radio cards. |
| Empty and error states | [empty-state.md](empty-state.md) | When there is nothing to show or something failed. |
| Prize moments (jackpot, bounty, high hand) | [prize.md](prize.md) | Celebrate prize events in gold, in every theme. |
| Verify shuffle | [verify.md](verify.md) | Prove a deck was fixed before the deal (NEW, ships with the provably fair shuffle). |
