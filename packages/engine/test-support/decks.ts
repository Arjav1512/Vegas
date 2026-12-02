/**
 * TEST-ONLY stacked decks. Builds an Rng that makes the engine's own Fisher–Yates shuffle produce
 * an exact deck order, so tests can choose hole cards and boards while exercising the real shuffle path.
 */
import { canonicalDeck, type Card } from "../src/cards";
import { dealLayout } from "../src/deal";
import type { Rng } from "../src/rng";
import { scriptedRng } from "./seeded-rng";

/** Rng that drives shuffle(canonicalDeck()) to exactly `order` (52 distinct cards). */
export function rngForDeck(order: readonly Card[]): Rng {
  return scriptedRng(deckPicks(order));
}

/** Rng that produces the given decks for consecutive hands, then falls back to `after` (for example a seeded RNG). */
export function rngForDecks(orders: readonly (readonly Card[])[], after: Rng): Rng {
  const queue = orders.flatMap((o) => deckPicks(o));
  let i = 0;
  return { nextUint32: () => (i < queue.length ? queue[i++]! : after.nextUint32()) };
}

/** The raw values Fisher–Yates must draw to turn the canonical deck into `order`. */
export function deckPicks(order: readonly Card[]): number[] {
  if (order.length !== 52 || new Set(order).size !== 52) throw new Error("rngForDeck needs 52 distinct cards");
  const arr = canonicalDeck();
  const picks: number[] = [];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = arr.indexOf(order[i]!);
    if (j < 0 || j > i) throw new Error("unreachable deck order");
    picks.push(j);
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return picks;
}

export interface StackSpec {
  /** Dealt-in seat numbers. */
  seats: readonly number[];
  button: number;
  holeCards?: number;
  boardsCount?: number;
  /** Hole cards per seat, in the order that seat receives them. */
  holes?: Readonly<Record<number, readonly Card[]>>;
  /** Board cards per board (up to 5 each: flop, flop, flop, turn, river). */
  boards?: ReadonlyArray<readonly Card[]>;
  /** Burn cards in deal order (optional). */
  burns?: readonly Card[];
}

/** Full 52-card deck order placing the requested cards at the engine's deal positions; the rest is filled canonically. */
export function stackedDeck(spec: StackSpec): Card[] {
  const holeCards = spec.holeCards ?? 2;
  const boardsCount = spec.boardsCount ?? 1;
  const sorted = [...spec.seats].sort((x, y) => x - y);
  const bi = sorted.indexOf(spec.button);
  if (bi < 0) throw new Error("button must be a dealt-in seat");
  const dealOrder = [...sorted.slice(bi + 1), ...sorted.slice(0, bi + 1)];
  const layout = dealLayout(holeCards, dealOrder.length, boardsCount);
  const order: Array<Card | undefined> = new Array<Card | undefined>(52).fill(undefined);
  const place = (idx: number | undefined, card: Card) => {
    if (idx === undefined) throw new Error("too many cards for layout");
    if (order[idx] !== undefined) throw new Error("position used twice");
    order[idx] = card;
  };
  dealOrder.forEach((seat, p) => (spec.holes?.[seat] ?? []).forEach((card, k) => place(layout.holes[p]![k], card)));
  (spec.boards ?? []).forEach((cards, b) => cards.forEach((card, k) => place(layout.boards[b]![k], card)));
  (spec.burns ?? []).forEach((card, k) => place(layout.burns[k], card));
  const used = new Set(order.filter((c): c is Card => c !== undefined));
  if (used.size !== order.filter((c) => c !== undefined).length) throw new Error("duplicate card in stacked deck");
  const rest = canonicalDeck().filter((c) => !used.has(c));
  return order.map((c) => c ?? rest.shift()!);
}

export function stackedRng(spec: StackSpec): Rng {
  return rngForDeck(stackedDeck(spec));
}
