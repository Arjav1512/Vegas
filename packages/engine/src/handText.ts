/**
 * Hand names in short, with the ranks as they stand on the cards (owner, 2026-12-17; ten as "10", 2026-12-20): "Pair of aces" reads "Pair of A",
 * "Two pair, aces and eights" reads "Two Pair (A, 8)". Pure text: the engine, the event log and the server keep the
 * full words (describeHand), screen readers speak them, and only what is drawn is shortened, wherever the name stands
 * in a sentence.
 */
const RANKS: readonly (readonly [one: string, many: string, short: string])[] = [
  ["two", "twos", "2"],
  ["three", "threes", "3"],
  ["four", "fours", "4"],
  ["five", "fives", "5"],
  ["six", "sixes", "6"],
  ["seven", "sevens", "7"],
  ["eight", "eights", "8"],
  ["nine", "nines", "9"],
  ["ten", "tens", "10"],
  ["jack", "jacks", "J"],
  ["queen", "queens", "Q"],
  ["king", "kings", "K"],
  ["ace", "aces", "A"],
];
const SHORT = new Map(RANKS.flatMap(([one, many, s]) => [[one, s] as const, [many, s] as const]));
const ONE = RANKS.map((r) => r[0]).join("|");
const MANY = RANKS.map((r) => r[1]).join("|");
const r = (word: string) => SHORT.get(word.toLowerCase())!;
const title = (words: string) => words.toLowerCase().replace(/(^| )(?!of |a )\w/g, (c) => c.toUpperCase());

type Rule = readonly [pattern: RegExp, write: (...groups: string[]) => string];
const RULES: readonly Rule[] = [
  // In a sentence: "a queen-high straight", "an ace-high flush".
  [new RegExp(`\\ban? (${ONE})-high (straight flush|flush|straight)\\b`, "gi"), (rank, hand) => `a ${title(hand!)} (${r(rank!)})`],
  [new RegExp(`\\b(straight flush|flush|straight), (${ONE}) high\\b`, "gi"), (hand, rank) => `${title(hand!)} (${r(rank!)})`],
  [/\broyal flush\b/gi, () => "Royal Flush"],
  [new RegExp(`\\b((?:three|four) of a kind), (${MANY})\\b`, "gi"), (hand, rank) => `${title(hand!)} (${r(rank!)})`],
  [new RegExp(`\\bfull house, (${MANY}) full of (${MANY})\\b`, "gi"), (a, b) => `Full House (${r(a!)}, ${r(b!)})`],
  [new RegExp(`\\btwo pair, (${MANY}) and (${MANY})\\b`, "gi"), (a, b) => `Two Pair (${r(a!)}, ${r(b!)})`],
  [new RegExp(`\\bpair of (${MANY})\\b`, "gi"), (rank) => `Pair of ${r(rank!)}`],
  [new RegExp(`\\bhigh card, (${ONE})\\b`, "gi"), (rank) => `High Card (${r(rank!)})`],
  [new RegExp(`\\b(${ONE}) kicker\\b`, "gi"), (rank) => `${r(rank!)} kicker`],
];

/** Every full hand name in the text, shortened; anything else is left as it is. */
export function shortHandText(text: string): string {
  return RULES.reduce((t, [pattern, write]) => t.replace(pattern, (_m: string, ...rest: unknown[]) => write(...(rest.filter((x) => typeof x === "string") as string[]))), text);
}
