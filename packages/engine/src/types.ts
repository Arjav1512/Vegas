/** Public engine types: configuration, inputs, state, events, results (game-rules.md §1, §18). */
import type { Card } from "./cards";
import type { HandUse, Street, VariantId } from "./variants";

export interface TableConfig {
  readonly variant: VariantId;
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly ante: number;
}

/** Per-hand modifiers (game-rules.md §2.3). Only `boards` and `extraBlindPosts` are supported in this version. */
export interface HandModifiers {
  readonly boards?: number;
  readonly extraBlindPosts?: readonly number[];
  readonly bombPot?: { readonly amount: number };
  readonly ritAllowed?: boolean;
  readonly bounty72?: { readonly amount: number };
  readonly jackpotDrop?: { readonly amount: number };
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
  | { readonly type: "RABBIT_HUNT"; readonly seat: number };

export type RuleErrorCode =
  | "NOT_YOUR_TURN"
  | "ILLEGAL_ACTION"
  | "BAD_AMOUNT"
  | "BAD_CARD"
  | "HAND_COMPLETE"
  | "HAND_IN_PROGRESS"
  | "UNKNOWN_SEAT"
  | "NOT_OFFERED";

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

export type HandStatus = "BETTING" | "POST_HAND" | "CLOSED";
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
  /** One value and name per board. */
  readonly values: number[];
  readonly handNames: string[];
  /** Per board: the five cards of the best hand (public: shown hole cards and board cards only). */
  readonly bestCards: Card[][];
}

export interface HandResult {
  readonly endedBy: "FOLD" | "SHOWDOWN";
  readonly pots: AwardedPot[];
  readonly reveals: Reveal[];
  readonly mucks: number[];
  readonly uncalled: { readonly seat: number; readonly amount: number }[];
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
  /** boards[b] = cards dealt so far on board b (single run in this version). */
  boards: Card[][];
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
