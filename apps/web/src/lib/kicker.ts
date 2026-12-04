// Kickers in words for showdown results (owner request, 2026-12-05): "Ace kicker" under "Pair of kings". Pure: worked
// out from the hand name and the best five cards the server already sends with each reveal, so nothing new is sent.
// Only used after a hand, never during one (fair table: no hand-strength help while a hand is live).

const RANK_NAMES: Record<string, string> = { A: "Ace", K: "King", Q: "Queen", J: "Jack", T: "Ten", "9": "Nine", "8": "Eight", "7": "Seven", "6": "Six", "5": "Five", "4": "Four", "3": "Three", "2": "Two" };
const ORDER = "23456789TJQKA";

/**
 * The card that breaks a tie inside the hand's category, in words ("Ace kicker"), or null when the category has no
 * kicker (straights, flushes, full houses, straight flushes) or the cards are not known.
 */
export function kickerText(handName: string | null | undefined, best: readonly string[] | null | undefined): string | null {
  if (!handName || !best || best.length < 5) return null;
  const counts = new Map<string, number>();
  for (const c of best) counts.set(c[0]!, (counts.get(c[0]!) ?? 0) + 1);
  const singles = [...counts].filter(([, n]) => n === 1).map(([r]) => r).sort((a, b) => ORDER.indexOf(b) - ORDER.indexOf(a));
  let kicker: string | undefined;
  if (/^(Pair of|Two pair|Three of a kind|Four of a kind)/.test(handName)) kicker = singles[0];
  else if (/^High card/.test(handName)) kicker = singles[1]; // the top card is already in the name
  return kicker ? `${RANK_NAMES[kicker]} kicker` : null;
}
