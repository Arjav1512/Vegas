/** Public engine types: configuration, inputs, state, events, results (game-rules.md §1, §18). */
import type { Card } from "./cards";
import type { HandUse, Street, VariantId } from "./variants";

export interface TableConfig {
  readonly variant: VariantId;
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly ante: number;
}

/** Per-hand modifiers (game-rules.md §2.3, §15, §16). Recorded in HAND_STARTED. */
export interface HandModifiers {
  readonly boards?: number;
  readonly extraBlindPosts?: readonly number[];
  /** Every dealt-in seat posts `amount` (dead), no blinds, preflop betting is skipped (§15.2). */
  readonly bombPot?: { readonly amount: number };
  /** Run it twice may be offered on an all-in with streets to come (§10.2, §15.1). */
  readonly ritAllowed?: boolean;
  /** 7-2 game: every other dealt-in seat pays `amount` to a qualifying 7-2 winner (§15.3). */
  readonly bounty72?: { readonly amount: number };
  /** Taken from the main pot when the hand saw a flop (§16.1). */
  readonly jackpotDrop?: { readonly amount: number };
  /** Reveal every live hand as soon as no more betting is possible (all-in), before the runout. */
  readonly revealAllIn?: boolean;
  /** Rabbit hunting may be requested after a hand ends early (§15.4). */
  readonly rabbitHunt?: boolean;
  /** Players may show cards after the hand (§15.5). Default true. */
  readonly showCards?: boolean;
  /**
   * Bad beat jackpot rules for this hand (§16.2). A hand that could be the qualifying losing hand is always shown at
   * showdown, never auto-mucked, so whether the jackpot pays doesn't depend on who shows first.
   */
  readonly badBeat?: { readonly minValue: number; readonly minDealtIn: number };
}

/** Modifiers as applied to a hand (defaults filled in). */
export interface AppliedModifiers {
  readonly bombPot: number;
  readonly ritAllowed: boolean;
  readonly bounty72: number;
  readonly jackpotDrop: number;
  readonly revealAllIn: boolean;
  readonly rabbitHunt: boolean;
  readonly showCards: boolean;
  /** Bad beat qualifier (a hand value) and minimum dealt in; 0 when the jackpot is off. Absent in hands before 0.4.1. */
  readonly badBeatMinValue?: number;
  readonly badBeatMinDealtIn?: number;
}

export interface SeatInput {
  readonly seat: number;
  readonly stack: number;
}

export type ActionType = "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN";

export type HandInput =
  | { readonly type: "ACTION"; readonly seat: number; readonly action: ActionType; readonly amount?: number }
  | { readonly type: "TIMEOUT"; readonly seat: number }
  | { readonly type: "CLOSE_HAND" }
  | { readonly type: "DISCARD"; readonly seat: number; readonly card: Card }
  | { readonly type: "RIT_VOTE"; readonly seat: number; readonly vote: boolean }
  | { readonly type: "SHOW_CARDS"; readonly seat: number; readonly cards: readonly Card[] }
  | { readonly type: "RABBIT_HUNT"; readonly seat: number }
  /** Deals the next street of a runout (status RUNOUT); the river goes straight on to the showdown. */
  | { readonly type: "RUNOUT_NEXT" };

export type RuleErrorCode =
  | "NOT_YOUR_TURN"
  | "ILLEGAL_ACTION"
  | "BAD_AMOUNT"
  | "BAD_CARD"
  | "HAND_COMPLETE"
  | "HAND_IN_PROGRESS"
  | "UNKNOWN_SEAT"
  | "NOT_OFFERED"
  | "ALREADY_DONE";

export type SetupErrorCode =
  | "VARIANT_NOT_ENABLED"
  | "BAD_CONFIG"
  | "BAD_SEATS"
  | "BAD_BUTTON"
  | "NOT_ENOUGH_PLAYERS"
  | "BAD_MODIFIER"
  | "UNSUPPORTED_MODIFIER"
  | "DECK_CAPACITY";

export interface EngineError<C extends string> {
  readonly code: C;
  readonly message: string;
}

export type Visibility = "PUBLIC" | "SEAT_PRIVATE" | "SYSTEM_RESTRICTED";

export interface DomainEvent {
  readonly type: string;
  readonly visibility: Visibility;
  /** For SEAT_PRIVATE events: the only seat allowed to read the payload. */
  readonly seat?: number;
  readonly payload: Readonly<Record<string, unknown>>;
}

/** BETTING: a seat must act. RIT_DECISION: waiting for run-it-twice votes. DISCARD: waiting for discards. */
/** RUNOUT: betting is closed and the rest of the board is dealt one street per RUNOUT_NEXT (the server paces it). */
export type HandStatus = "BETTING" | "RIT_DECISION" | "DISCARD" | "RUNOUT" | "POST_HAND" | "CLOSED";
export type ActionLabel = "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN";

export interface SeatState {
  readonly seat: number;
  readonly startingStack: number;
  stack: number;
  holeCards: Card[];
  folded: boolean;
  allIn: boolean;
  /** Chips put in on the current street (live blinds count preflop; antes do not). */
  streetContribution: number;
  /** Chips put in this hand, all streets, antes included. */
  totalContribution: number;
  hasActed: boolean;
  /** currentBet right after this seat's last action this street (re-opening rule, game-rules.md §8.6). */
  lastActionBet: number;
  lastAction: ActionLabel | null;
  shown: boolean;
  mucked: boolean;
  /** Cards shown after the hand (§15.5): public. */
  shownCards: Card[];
  /** Discarded card (Pineapple, §9): private to the seat, dead. */
  discarded: Card | null;
}

export interface PortionAward {
  readonly run: number;
  readonly board: number;
  readonly amount: number;
  readonly winners: number[];
  readonly shares: { readonly seat: number; readonly amount: number }[];
  readonly handName: string | null;
}

export interface AwardedPot {
  readonly index: number;
  readonly amount: number;
  readonly eligible: number[];
  readonly portions: PortionAward[];
}

export interface Reveal {
  readonly seat: number;
  readonly cards: Card[];
  /** One value and name per portion, indexed run × boards + board (one run: one per board). */
  readonly values: number[];
  readonly handNames: string[];
  /** Per portion: the five cards of the best hand (public: shown hole cards and board cards only). */
  readonly bestCards: Card[][];
}

export interface HandResult {
  readonly endedBy: "FOLD" | "SHOWDOWN";
  readonly pots: AwardedPot[];
  readonly reveals: Reveal[];
  readonly mucks: number[];
  readonly uncalled: { readonly seat: number; readonly amount: number }[];
  /** Runs dealt (2 after an agreed run it twice). */
  readonly runs: number;
  /** Chips taken from the main pot for the jackpot, and whose main-pot chips they were. */
  readonly jackpotDrop: { readonly amount: number; readonly shares: { readonly seat: number; readonly amount: number }[] } | null;
}

export interface HandState {
  readonly engineVersion: string;
  readonly config: TableConfig;
  readonly handUse: HandUse;
  readonly holeCardCount: number;
  readonly boardsCount: number;
  readonly button: number;
  readonly sbSeat: number;
  readonly bbSeat: number;
  /** Dealt-in seats, ascending seat number (clockwise order). */
  seats: SeatState[];
  /** Full shuffled deck. SYSTEM_RESTRICTED: never leaves the engine except through the fairness reveal (Phase 2). */
  readonly deck: readonly Card[];
  deckIndex: number;
  burns: Card[];
  readonly modifiers: AppliedModifiers;
  /** boards[b] = cards dealt so far on board b (run 1). */
  boards: Card[][];
  /** Run 2 of an agreed run it twice: the shared cards plus the second runout, per board. */
  secondRun: Card[][] | null;
  /** Run-it-twice votes while status is RIT_DECISION (public as they arrive, RQ-45). */
  ritVotes: { seat: number; vote: boolean | null }[] | null;
  /** Rabbit hunt: per board, the cards that would have come (§15.4). */
  rabbit: Card[][] | null;
  /** 7-2 bounty paid this hand. */
  bounty: { winner: number; payments: { seat: number; amount: number }[] } | null;
  street: Street;
  status: HandStatus;
  toAct: number | null;
  currentBet: number;
  lastFullRaiseSize: number;
  streetAggressor: number | null;
  /** Aggressor on the street where betting closed; decides who shows first (game-rules.md §11.3). */
  showdownAggressor: number | null;
  /** Betting closed with at most one seat able to act: all live hands are revealed. */
  allInRunout: boolean;
  /**
   * While status is RUNOUT: how many runs, which one is being dealt, the street betting closed on, the board as it
   * was then (run 2 starts from it), and the street run 2 has reached.
   */
  runout: { runs: 1 | 2; run: 1 | 2; closedOn: Street; shared: Card[][]; run2Street: Street } | null;
  uncalled: { seat: number; amount: number }[];
  result: HandResult | null;
}

export interface LegalActions {
  readonly seat: number;
  readonly canFold: true;
  readonly canCheck: boolean;
  /** Chips needed to call (0 when checking is possible). Capped at the stack. */
  readonly callAmount: number;
  /** Bet or raise bounds as raise-to totals; null when raising is not allowed. */
  readonly raise: { readonly kind: "BET" | "RAISE"; readonly min: number; readonly max: number } | null;
  readonly allInTo: number;
  readonly potTotal: number;
  readonly currentBet: number;
  readonly streetContribution: number;
  readonly stack: number;
  readonly bigBlind: number;
}

export type Result<T, C extends string> = ({ readonly ok: true } & T) | { readonly ok: false; readonly error: EngineError<C> };
export type Transition = Result<{ readonly state: HandState; readonly events: DomainEvent[] }, RuleErrorCode>;
export type Started = Result<{ readonly state: HandState; readonly events: DomainEvent[] }, SetupErrorCode>;
