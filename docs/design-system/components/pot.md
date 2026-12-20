# Pot and result display

Pot amount, and the result after a hand.

## Anatomy

- Centred at `layout.*.pot`
- Overline 12/16 600 tracking .14em, `theme.potLabel` ('POT', 'ALL IN', 'BOMB POT', 'POT · 356 PER RUN')
- Amount mono 500 34/38 (phone 30/34)
- Result variant: overline in `theme.winLabel` (win) / prize (prize) / potLabel; amount; hand name Geist 500 16 (phone 14)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| desktop |  |  |  |
| phone |  |  |  |

## Variants

| Variant | Spec |
|---|---|
| pot |  |
| result | 'MAYA WINS 240 Flush (A)' at top 290 desktop / 262 phone |
| split | 'SPLIT POT · 2 WAYS 150 / 150'; three or more winners: the total, each seat showing its own share |

## Behaviour

- Counts up when chips gather (320 ms).

## Accessibility

- `role=status` on result.

## Used in

All table screens.
