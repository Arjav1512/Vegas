# Prize moments (jackpot, bounty, high hand)

Celebrate prize events in gold, in every theme.

## Anatomy

- Jackpot dialog 520 (phone 358): trophy disc 52 `prize`, overline 'BAD BEAT JACKPOT' `prize`, amount mono 44/48 `prizeNumber`, rows (mini cards + name/role + amount mono 20 `prize`), Continue with countdown
- Bounty pill: 40 high, bg `prizeTint`, border `prizeBorder`: '7-2' chip (mono 700 13 on `prize`) + 'Bounty' 15/600 + '7 players pay 5' + '+35' mono 600 17 `prize`
- High hand: header pill (trophy + 'High hand' + holder) and notice card

## Behaviour

- Jackpot split: 50% losing hand, 25% winner, 25% shared by the other players dealt in. High hand: session best, recognition only, no chips.

## Accessibility

- alertdialog for jackpot.

## Used in

H8, H9, H10.
