/**
 * Verifiable shuffle: what this device saw during each hand (docs/verifiable-shuffle.md §5): the commitments made
 * before the deal, its own cards and the board. Kept in this browser until the session's reveal; ./fairness checks
 * them (loaded only when the player verifies).
 */
import type { FairnessCommitView, TableView } from "@vegas/protocol";
import { seedFor } from "./fairnessSeeds";

/** One hand as this device saw it, kept until the session's reveal. */
export interface HandRecord {
  readonly hand: number;
  readonly serverCommit: string;
  readonly deckCommit: string;
  readonly variant: string;
  /** Seats in deal order (from the first dealt-in seat left of the button). */
  readonly dealOrder: readonly number[];
  readonly seat: number;
  /** This seat's hole cards as dealt (a Pineapple discard included). */
  readonly cards: readonly string[];
  /** Run 1's board cards, per board, as far as they were dealt. */
  readonly boards: readonly (readonly string[])[];
  /** Phase 2: the players' seed commitments shown during the hand, and this browser's own seed and commitment. */
  readonly clientCommits?: readonly { readonly seat: number; readonly commit: string }[];
  readonly mine?: { readonly seed: string; readonly commit: string };
}

const key = (tableId: string) => `vegas.fair.${tableId}`;

export function loadRecords(tableId: string): Record<number, HandRecord> {
  try {
    return JSON.parse(localStorage.getItem(key(tableId)) ?? "{}") as Record<number, HandRecord>;
  } catch {
    return {};
  }
}

/** Deal order: the dealt-in seats clockwise from the first one left of the button (game-rules §4.3). */
export function dealOrderOf(seats: readonly number[], button: number): number[] {
  const sorted = [...seats].sort((a, b) => a - b);
  const i = sorted.findIndex((s) => s > button);
  return i < 0 ? sorted : [...sorted.slice(i), ...sorted.slice(0, i)];
}

/** Keeps this hand's record from a snapshot (called on every snapshot; the latest board wins). */
export function recordFromView(tableId: string, view: TableView, fair: FairnessCommitView | undefined): void {
  const hand = view.hand;
  const seat = view.you.seat;
  if (!fair || !hand || seat === null) return;
  const mine = hand.seats.find((s) => s.seat === seat);
  if (!mine?.cards) return;
  const dealtIn = hand.seats.filter((s) => s.cardCount > 0 || s.folded || (s.cards?.length ?? 0) > 0).map((s) => s.seat);
  const rec: HandRecord = {
    hand: fair.hand,
    serverCommit: fair.serverCommit,
    deckCommit: fair.deckCommit,
    variant: hand.variant,
    dealOrder: dealOrderOf(dealtIn, hand.button),
    seat,
    cards: [...mine.cards.map(String), ...(mine.discarded ? [String(mine.discarded)] : [])],
    boards: hand.boards.map((b) => b.map(String)),
    clientCommits: fair.clientCommits ?? [],
  };
  // This browser's seed for the hand, if it committed against this hand's server commitment.
  const kept = seedFor(tableId, fair.hand, fair.serverCommit);
  if (kept) Object.assign(rec, { mine: { seed: kept.seed, commit: kept.commit } });
  const all = loadRecords(tableId);
  all[rec.hand] = rec;
  try {
    localStorage.setItem(key(tableId), JSON.stringify(all));
  } catch {
    /* storage full or private mode: this hand can still be checked against the server's copy */
  }
}

