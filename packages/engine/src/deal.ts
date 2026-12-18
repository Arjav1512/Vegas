/**
 * Deal order (game-rules.md §4.3–4.4): which deck position goes where, as the shuffle verifiers and tests compute it.
 * hand.ts deals by counting through the deck itself; tests check the two agree for the four variants.
 */
import type { BoardStreet, VariantSpec } from "./variants";

export interface DealLayout {
  /** holes[p][k] = deck index of player p's k-th hole card (p in deal order, starting left of the button). */
  readonly holes: number[][];
  /** boards[b] = deck indices of board b's cards in order (flop ×3, turn, river). */
  readonly boards: number[][];
  /** Burn card deck indices in deal order. */
  readonly burns: number[];
  /** Cards used by one complete run. */
  readonly total: number;
}

const DEFAULT_STREETS: readonly BoardStreet[] = [
  { street: "FLOP", cards: 3, burn: 1 },
  { street: "TURN", cards: 1, burn: 1 },
  { street: "RIVER", cards: 1, burn: 1 },
];

export function dealLayout(holeCards: number, players: number, boards: number, streets: readonly BoardStreet[] = DEFAULT_STREETS): DealLayout {
  const holes: number[][] = Array.from({ length: players }, () => []);
  let i = 0;
  for (let k = 0; k < holeCards; k++) for (let p = 0; p < players; p++) holes[p]!.push(i++);
  const boardIdx: number[][] = Array.from({ length: boards }, () => []);
  const burns: number[] = [];
  for (const st of streets) {
    for (let b = 0; b < boards; b++) {
      for (let x = 0; x < st.burn; x++) burns.push(i++);
      for (let x = 0; x < st.cards; x++) boardIdx[b]!.push(i++);
    }
  }
  return { holes, boards: boardIdx, burns, total: i };
}

/** Cards a hand can consume: hole cards plus `runs` complete board runouts (worst case: all-in preflop). */
export function cardsNeeded(variant: VariantSpec, players: number, boards: number, runs: number): number {
  const perBoard = variant.boardStreets.reduce((a, s) => a + s.cards + s.burn, 0);
  return players * variant.holeCards + runs * boards * perBoard;
}

export function deckFits(variant: VariantSpec, players: number, boards: number, runs: number, deckSize = 52): boolean {
  return cardsNeeded(variant, players, boards, runs) <= deckSize;
}
