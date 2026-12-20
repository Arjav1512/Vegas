/**
 * viewFor: the ONLY producer of client-visible hand state (INV-3, security.md §3).
 * Returns public facts plus the viewer's own hole cards and cards revealed at showdown. Never the deck,
 * burn cards, undealt cards, or another seat's unshown cards.
 */
import type { Card } from "./cards";
import { buildPots } from "./pots";
import type { ActionLabel, HandState, HandStatus } from "./types";
import type { Street, VariantId } from "./variants";

export interface SeatView {
  readonly seat: number;
  readonly stack: number;
  readonly streetContribution: number;
  readonly folded: boolean;
  readonly allIn: boolean;
  readonly lastAction: ActionLabel | null;
  readonly cardCount: number;
  /** Own cards always; others only when shown (showdown, or revealed at an all-in). */
  readonly cards: Card[] | null;
  readonly shown: boolean;
  readonly mucked: boolean;
  /** Cards this seat chose to show after the hand (public). */
  readonly shownCards: Card[];
  /** Pineapple: this seat has discarded (public: discarded or still choosing, never which card). */
  readonly hasDiscarded: boolean;
  /** Pineapple: the discarded card, for its owner only. */
  readonly discarded: Card | null;
}

export interface PotView {
  readonly amount: number;
  readonly eligible: number[];
}

export interface ResultView {
  readonly endedBy: "FOLD" | "SHOWDOWN";
  readonly pots: {
    readonly index: number;
    readonly amount: number;
    readonly portions: { readonly run: number; readonly board: number; readonly amount: number; readonly winners: number[]; readonly shares: { seat: number; amount: number }[]; readonly handName: string | null }[];
  }[];
  readonly reveals: { readonly seat: number; readonly cards: Card[]; readonly handNames: string[]; readonly bestCards: Card[][] }[];
  readonly mucks: number[];
  readonly runs: number;
  readonly jackpotDrop: number;
}

export interface HandView {
  readonly engineVersion: string;
  readonly variant: VariantId;
  readonly street: Street;
  readonly status: HandStatus;
  readonly button: number;
  readonly sbSeat: number;
  readonly bbSeat: number;
  readonly boards: Card[][];
  readonly currentBet: number;
  readonly potTotal: number;
  /** Chips collected from completed streets, split into main and side pots. */
  readonly pots: PotView[];
  readonly toAct: number | null;
  /** Paced play: the seat whose action the hand is holding on. */
  readonly acted: number | null;
  readonly seats: SeatView[];
  readonly result: ResultView | null;
  /** Run 2 of an agreed run it twice (shared cards plus the second runout), per board. */
  readonly secondRun: Card[][] | null;
  /** Run-it-twice votes, public as they arrive (RQ-45). */
  readonly ritVotes: { seat: number; vote: boolean | null }[] | null;
  /** Rabbit hunt cards per board, once someone asked. */
  readonly rabbit: Card[][] | null;
  readonly bombPot: boolean;
  readonly bounty: { winner: number; total: number } | null;
}

export function viewFor(state: HandState, viewer: number | null): HandView {
  const collected = buildPots(
    state.seats.map((x) => ({ seat: x.seat, contribution: x.totalContribution - x.streetContribution, folded: x.folded, allIn: x.allIn })),
  );
  return {
    engineVersion: state.engineVersion,
    variant: state.config.variant,
    street: state.street,
    status: state.status,
    button: state.button,
    sbSeat: state.sbSeat,
    bbSeat: state.bbSeat,
    boards: state.boards.map((b) => [...b]),
    currentBet: state.currentBet,
    potTotal: state.seats.reduce((a, x) => a + x.totalContribution, 0),
    pots: state.result ? state.result.pots.map((p) => ({ amount: p.amount, eligible: [...p.eligible] })) : collected,
    toAct: state.toAct,
    acted: state.held?.kind === "ACTION" ? state.held.seat : null,
    seats: state.seats.map((x) => ({
      seat: x.seat,
      stack: x.stack,
      streetContribution: x.streetContribution,
      folded: x.folded,
      allIn: x.allIn,
      lastAction: x.lastAction,
      cardCount: x.holeCards.length,
      cards: x.seat === viewer || x.shown ? [...x.holeCards] : null,
      shown: x.shown,
      mucked: x.mucked,
      shownCards: [...x.shownCards],
      hasDiscarded: x.discarded !== null,
      discarded: x.seat === viewer ? x.discarded : null,
    })),
    result: state.result
      ? {
          endedBy: state.result.endedBy,
          pots: state.result.pots.map((p) => ({
            index: p.index,
            amount: p.amount,
            portions: p.portions.map((q) => ({ run: q.run, board: q.board, amount: q.amount, winners: [...q.winners], shares: q.shares.map((s) => ({ ...s })), handName: q.handName })),
          })),
          reveals: state.result.reveals.map((r) => ({ seat: r.seat, cards: [...r.cards], handNames: [...r.handNames], bestCards: r.bestCards.map((b) => [...b]) })),
          mucks: [...state.result.mucks],
          runs: state.result.runs,
          jackpotDrop: state.result.jackpotDrop?.amount ?? 0,
        }
      : null,
    secondRun: state.secondRun ? state.secondRun.map((b) => [...b]) : null,
    ritVotes: state.ritVotes ? state.ritVotes.map((v) => ({ ...v })) : null,
    rabbit: state.rabbit ? state.rabbit.map((b) => [...b]) : null,
    bombPot: state.modifiers.bombPot > 0,
    bounty: state.bounty ? { winner: state.bounty.winner, total: state.bounty.payments.reduce((a, p) => a + p.amount, 0) } : null,
  };
}
