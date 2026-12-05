/** Card display helpers. Suits are always shown as symbols, never by colour alone (design.md §9). */
const RANK_NAMES: Record<string, string> = { "2": "Two", "3": "Three", "4": "Four", "5": "Five", "6": "Six", "7": "Seven", "8": "Eight", "9": "Nine", T: "Ten", J: "Jack", Q: "Queen", K: "King", A: "Ace" };
const SUIT_NAMES: Record<string, string> = { c: "clubs", d: "diamonds", h: "hearts", s: "spades" };
const SUIT_SYMBOLS: Record<string, string> = { c: "♣", d: "♦", h: "♥", s: "♠" };

export function cardLabel(card: string): string {
  return `${RANK_NAMES[card[0]!] ?? card[0]} of ${SUIT_NAMES[card[1]!] ?? card[1]}`;
}

/** The rank as printed on the card: the design writes ten as "T" (H2). Screen readers get "Ten" from cardLabel. */
export function rankText(card: string): string {
  return card[0]!;
}

/** The suit glyph with the text-presentation selector (U+FE0E), so no platform draws it as a colour emoji. */
export function suitSymbol(card: string): string {
  const s = SUIT_SYMBOLS[card[1]!];
  return s ? `${s}\uFE0E` : "?";
}

export function suitName(card: string): string {
  return SUIT_NAMES[card[1]!] ?? "unknown";
}

/** Readable list for screen readers: "Ace of hearts, King of spades". */
export function cardsLabel(cards: readonly string[]): string {
  return cards.map(cardLabel).join(", ");
}
