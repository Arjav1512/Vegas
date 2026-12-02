/** Cards are two-character strings: rank (2-9 T J Q K A) + suit (c d h s). game-rules.md §4.1. */
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"] as const;
export const SUITS = ["c", "d", "h", "s"] as const;

export type Rank = (typeof RANKS)[number];
export type Suit = (typeof SUITS)[number];
export type Card = `${Rank}${Suit}`;

const RANK_VALUE: Readonly<Record<string, number>> = Object.fromEntries(RANKS.map((r, i) => [r, i + 2]));

/** Canonical unshuffled order: ranks ascending, suits c d h s within rank (game-rules.md §4.2). */
export function canonicalDeck(): Card[] {
  const out: Card[] = [];
  for (const r of RANKS) for (const s of SUITS) out.push(`${r}${s}`);
  return out;
}

export function isCard(x: unknown): x is Card {
  return typeof x === "string" && x.length === 2 && RANK_VALUE[x[0]!] !== undefined && (SUITS as readonly string[]).includes(x[1]!);
}

/** 2..14 (ace high). */
export function rankValue(card: Card): number {
  return RANK_VALUE[card[0]!]!;
}
