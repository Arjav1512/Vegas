/**
 * Vegas wire protocol: REST bodies and WebSocket frames shared by apps/server and apps/web.
 * No dependencies. Validators reject unknown fields, wrong types and out-of-range values (security.md §7).
 * Frames identify players by per-session alias only, never by account or token (security.md §7).
 */
import { mixesScripts, normalizeName } from "./names";

export { mixesScripts, nameSkeleton, normalizeName } from "./names";

export const PROTOCOL_VERSION = 1;

/**
 * A player's own made-hand name used to be sent raw, so its length varied with the cards ("Pair of twos" vs "Full
 * house, sevens full of sevens") and leaked the hand to anyone who can watch the byte sizes of that player's own
 * connection — including after compression, which strips padding. The server now sends it at a fixed width set only by
 * the public number of boards, blanks the "no made hand yet" case (a pocket pair preflop) the same way, sends it on
 * every street whether or not it changed, and never compresses a frame that carries it — so a pocket pair, a
 * seven-deuce and a full house are identical on the wire. The engine's longest label is about 33 characters a board
 * (`describeHand`), and about 87 across the two-board form "Board 1: … · Board 2: …", so 48 a board leaves clear
 * margin; a test asserts the longest real label still fits. The client reads the name back with `readHandLabel`.
 */
export const LABEL_WIDTH_PER_BOARD = 48;

/** The fixed-width wire form of a player's own made-hand name (or none), for `TableView.you.handLabel`. */
export function maskHandLabel(label: string | null, boards: number): string {
  return (label ?? "").padEnd(boards * LABEL_WIDTH_PER_BOARD, " ");
}

/** The display name from a `maskHandLabel` value: trailing padding removed, an all-blank value meaning no made hand. */
export function readHandLabel(wire: string | null): string | null {
  if (wire === null) return null;
  // trimEnd, not a ` +$` regex: the padding is only ever spaces and real labels never end in whitespace, so this
  // recovers the same name in linear time (no backtracking on a long run of padding — js/polynomial-redos).
  const name = wire.trimEnd();
  return name === "" ? null : name;
}

export type ErrorCode =
  | "VALIDATION"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "PAYLOAD_TOO_LARGE"
  | "INVITE_INVALID"
  | "INVITE_EXPIRED"
  | "NICKNAME_TAKEN"
  | "TABLE_FULL"
  | "UNAUTHENTICATED"
  | "NOT_HOST"
  | "NOT_SEATED"
  | "ALREADY_SEATED"
  | "SEAT_TAKEN"
  | "BUY_IN_TOO_SMALL"
  | "REQUEST_PENDING"
  | "NO_REQUEST"
  | "GAME_STARTED"
  | "SESSION_ENDED"
  | "NOT_ENOUGH_PLAYERS"
  | "HAND_IN_PROGRESS"
  | "NO_HAND"
  | "STALE_HAND"
  | "NOT_YOUR_TURN"
  | "ILLEGAL_ACTION"
  | "BAD_AMOUNT"
  | "NO_CHANGE"
  | "REMOVED"
  | "CHAT_OFF"
  | "MUTED"
  | "REBUYS_OFF"
  | "FORBIDDEN_ORIGIN"
  | "ACCOUNT_REQUIRED"
  | "HOST_NOT_ALLOWED"
  | "HOST_LIMIT"
  | "HOST_DAILY_LIMIT"
  | "SERVER_FULL"
  | "CHIP_LIMIT"
  | "ALREADY_LINKED"
  | "UNAVAILABLE"
  | "TOO_MANY_CONNECTIONS"
  | "TABLE_CROWDED"
  | "INTERNAL";

export interface ErrorBody {
  readonly error: { readonly code: ErrorCode; readonly message: string; readonly details: Readonly<Record<string, unknown>> };
}


// ---------------------------------------------------------------- limits

export const LIMITS = {
  nickname: { min: 2, max: 20 },
  tableName: { min: 1, max: 40 },
  /** Chip maximums (owner, 2026-12-09; SEC-04): every total stays well inside the database's columns. */
  blind: { min: 1, max: 100_000 },
  seats: { min: 2, max: 9 },
  /** One buy-in, rebuy or chips added. */
  buyIn: { max: 10_000_000 },
  /** One player's stack (also caps a bet and a host's stack edit). */
  stack: { max: 100_000_000 },
  /** One player's buy-ins and rebuys in a session, and so any settlement or payment. */
  sessionChips: { max: 1_000_000_000 },
  actionTimeoutSec: { min: 10, max: 120 },
  intentId: { min: 1, max: 64 },
  token: { min: 16, max: 128 },
  /** A Supabase access token (a JWT, typically about 1 KB); it must fit in one frame. */
  accessToken: { min: 20, max: 3000 },
  chat: { min: 1, max: 280 },
  /** Mandatory reason for a host stack adjustment (HOST-005). */
  reason: { min: 3, max: 80 },
  frameBytes: 4096,
} as const;

// ---------------------------------------------------------------- REST

export interface CreateTableRequest {
  readonly tableName: string;
  readonly hostNickname: string;
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly maxSeats: number;
  /** Smallest buy-in or rebuy. There is no maximum and no limit on rebuys (RQ-44). */
  readonly minBuyIn: number;
  readonly actionTimeoutSec: number;
  /** The game (default NLHE); changeable later in the Game settings. */
  readonly variant?: VariantKind;
  /**
   * House rules and other table settings chosen on Create table (E2): the same keys and rules as UPDATE_SETTINGS.
   * The blinds, minimum buy-in, timer and game above take precedence.
   */
  readonly settings?: SettingsPatch;
}

export interface CreateTableResponse {
  readonly tableId: string;
  readonly guestToken: string;
  /** Path of the invite link, e.g. /join/<token>. The token is shown once and stored hashed on the server. */
  readonly invitePath: string;
}

export interface InvitePreview {
  readonly tableName: string;
  readonly hostNickname: string;
  readonly variant: VariantKind;
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly maxSeats: number;
  readonly freeSeats: number;
  readonly minBuyIn: number;
  readonly guestsAllowed: boolean;
}

/**
 * Following an invite link needs no details: the nickname comes with the seat request (RQ-55). `seatTokens`: the seat
 * tokens this browser already holds (up to 10); if one is for this table, that seat comes back instead of a new
 * participant (QA-02: one device, one seat).
 */
export interface JoinRequest {
  readonly seatTokens?: readonly string[];
}

export interface JoinResponse {
  readonly tableId: string;
  readonly guestToken: string;
}

// ---------------------------------------------------------------- Lifetime ledger (P4, LEDG-005; accounts only)

/** Ended sessions stay openable this long after they end (OQ-3 interim default: 30 days). */
export const RESULTS_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The 30-day results window (OQ-3): an ended session's results page opens, guests keep their seat token, and the
 * host and co-hosts may record payments for others, while less than RESULTS_WINDOW_MS has passed since it ended.
 * At exactly 30 days it is closed. One rule for the server's loading, the ledger's links and payments, and the web.
 */
export function withinResultsWindow(endedAt: string, now: number): boolean {
  return now - Date.parse(endedAt) < RESULTS_WINDOW_MS;
}

/** One session the account played (GET /api/v1/me/ledger). Chips only (INV-12). */
export interface LedgerSession {
  readonly tableId: string;
  readonly name: string;
  /** "NLH 1/2", "PLO 1/2". */
  readonly game: string;
  readonly endedAt: string;
  /** Buy-ins + rebuys + host adjustments. */
  readonly buyIn: number;
  readonly cashOut: number;
  readonly net: number;
  /** The results page still opens: the session ended less than 30 days ago (OQ-3). */
  readonly open: boolean;
}

/** One side of a settlement as the signed-in account sees it. */
export interface SettlementParty {
  readonly nickname: string;
  /** The signed-in account itself ("You pay Raj"). */
  readonly you: boolean;
  /** No account behind the seat: a guest, or a deleted account (anonymized, RQ-85). Shown as "Sam (guest)". */
  readonly guest: boolean;
}

/** A payment against a settlement (append-only: a reversal is its own entry with a negative amount). */
export interface SettlementPayment {
  readonly id: string;
  /** Chips; negative for a reversal. */
  readonly amount: number;
  readonly at: string;
  /** The recorder's alias at that table, and their nickname there. */
  readonly by: string;
  readonly byNickname: string;
  /** The payment this entry reverses (reversals only). */
  readonly reverses: string | null;
  /** A later entry reverses this payment. */
  readonly reversed: boolean;
}

export interface AccountSettlement {
  readonly id: string;
  readonly tableId: string;
  readonly tableName: string;
  readonly endedAt: string;
  readonly from: SettlementParty;
  readonly to: SettlementParty;
  readonly amount: number;
  /** Chips paid so far (payments minus reversals). */
  readonly paid: number;
  readonly payments: readonly SettlementPayment[];
  /** The signed-in account's alias at that table, so its own entries read "You recorded a payment". */
  readonly you: string;
}

export interface AccountLedger {
  /** Newest first. */
  readonly sessions: readonly LedgerSession[];
  /** Newest session first. */
  readonly settlements: readonly AccountSettlement[];
  /** Owed to you / you owe: what is left on outstanding and partly paid settlements. */
  readonly totals: { readonly sessions: number; readonly net: number; readonly owedToYou: number; readonly youOwe: number };
}

/** POST /api/v1/settlements/{id}/payments */
export interface RecordPaymentRequest {
  readonly amount: number;
}

// ---------------------------------------------------------------- WebSocket

export type ActionKind = "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN";

/**
 * The table reactions (PRD RQ-71; design.md §4.13): the Fluent emoji set of the Counter design, in tray order.
 * Anything else is rejected.
 */
export const REACTIONS = ["👍", "😂", "😮", "😭", "🔥", "👏", "🙏", "🤡"] as const;
export type Reaction = (typeof REACTIONS)[number];
/** Quick phrases in the reactions tray (P12, NEW): a fixed list, never free text. */
export const QUICK_PHRASES = ["Nice hand", "GG", "Unlucky", "Ship it"] as const;
export type QuickPhrase = (typeof QUICK_PHRASES)[number];
/** Minimum gap between two reactions from the same player. */
export const REACTION_COOLDOWN_MS = 2000;

/**
 * Animation cues: the public events produced by the change that caused one snapshot, in order.
 * They describe only that change (never history) and contain nothing the snapshot does not already
 * make public (seat numbers, amounts, counts), so they are not a hand log (security.md §7, INV-9).
 */
export type Cue =
  | { readonly kind: "HAND_STARTED"; readonly button: number; readonly seats: readonly number[] }
  | { readonly kind: "BLIND"; readonly seat: number; readonly amount: number; readonly dead: boolean }
  | { readonly kind: "ACTION"; readonly seat: number; readonly action: "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE"; readonly amount: number | null; readonly allIn: boolean; readonly timeout: boolean }
  | { readonly kind: "UNCALLED"; readonly seat: number; readonly amount: number }
  | { readonly kind: "COLLECT" }
  | { readonly kind: "STREET"; readonly street: "FLOP" | "TURN" | "RIVER"; readonly run: number; readonly board: number; readonly count: number }
  | { readonly kind: "REVEAL"; readonly seat: number }
  | { readonly kind: "MUCK"; readonly seat: number }
  | { readonly kind: "AWARD"; readonly pot: number; readonly run: number; readonly board: number; readonly shares: readonly { readonly seat: number; readonly amount: number }[] };

export { applyDiff, diffJson, type DiffOp, type DiffPath } from "./diff";
import type { DiffOp } from "./diff";
import { PACES, type Pace } from "./pace";

export type ClientMessage =
  /**
   * Opens the table for this tab: with its seat token, or with an account's access token (an account reconnects to
   * its seat from any device). Both may be sent; at least one is required.
   */
  | { readonly type: "HELLO"; readonly tableId: string; readonly guestToken?: string; readonly accessToken?: string; readonly compress?: boolean; readonly ledgerDeltas?: boolean }
  /** A guest who signed in moves this session's seat and records to the account (RQ-7), after confirming. */
  | { readonly type: "LINK_ACCOUNT"; readonly intentId: string; readonly accessToken: string }
  /** Host or co-host: revoke every invite link of this table and get a new one (SEC-05, INV-002). */
  | { readonly type: "NEW_INVITE"; readonly intentId: string }
  /** Verifiable shuffle: after the session, a player dealt in asks for the reveal (docs/verifiable-shuffle.md). */
  | { readonly type: "FAIRNESS_REVEAL"; readonly intentId: string }
  | { readonly type: "PING"; readonly t: number }
  /** Shuffle phase 2: a seated player's browser commits to its seed for the next hand (SHA-256, hex). Quiet. */
  | { readonly type: "SEED_COMMIT"; readonly hand: number; readonly commit: string }
  /** Shuffle phase 2: once commits are closed, the seed itself (32 bytes, hex). Quiet; never relayed before the end. */
  | { readonly type: "SEED_REVEAL"; readonly hand: number; readonly seed: string }
  /** The client's view is out of step with a SNAPSHOT_DIFF: send the whole table again. */
  | { readonly type: "RESYNC" }
  | { readonly type: "REACT"; readonly emoji: Reaction }
  | { readonly type: "REACT"; readonly phrase: QuickPhrase }
  | { readonly type: "REQUEST_SEAT"; readonly intentId: string; readonly seat: number; readonly nickname: string; readonly stack: number; readonly away: boolean }
  | { readonly type: "CANCEL_SEAT_REQUEST"; readonly intentId: string }
  | { readonly type: "ANSWER_SEAT_REQUEST"; readonly intentId: string; readonly alias: string; readonly accept: boolean; readonly stack?: number; readonly autoApprove?: boolean }
  | { readonly type: "SHUFFLE_SEATS"; readonly intentId: string }
  | { readonly type: "PAUSE"; readonly intentId: string }
  | { readonly type: "RESUME"; readonly intentId: string }
  | { readonly type: "END_SESSION"; readonly intentId: string }
  | { readonly type: "START"; readonly intentId: string }
  | { readonly type: "ACTION"; readonly intentId: string; readonly handNumber: number; readonly action: ActionKind; readonly amount?: number }
  | { readonly type: "SIT_OUT"; readonly intentId: string }
  | { readonly type: "SIT_IN"; readonly intentId: string }
  | { readonly type: "LEAVE_SEAT"; readonly intentId: string }
  | { readonly type: "REBUY"; readonly intentId: string; readonly amount: number }
  | { readonly type: "ANSWER_CHIPS_REQUEST"; readonly intentId: string; readonly alias: string; readonly accept: boolean }
  | { readonly type: "ADJUST_STACK"; readonly intentId: string; readonly alias: string; readonly stack: number; readonly reason: string }
  | { readonly type: "SET_COHOST"; readonly intentId: string; readonly alias: string; readonly on: boolean }
  /**
   * Settle up after the session ends (P4, L3): record chips paid against a settlement, all or part of what is left.
   * The payer, the payee, the host or a co-host (host and co-host only within 30 days of the end).
   */
  | { readonly type: "RECORD_PAYMENT"; readonly intentId: string; readonly settlementId: string; readonly amount: number }
  /** Reverse a payment (L5): a new entry cancels it; both stay in the history. Whoever may record may reverse. */
  | { readonly type: "REVERSE_PAYMENT"; readonly intentId: string; readonly paymentId: string }
  /** Host or co-host marks a seated player away (P5, NEW): they sit out from the next hand and sit back in themselves. */
  | { readonly type: "MARK_AWAY"; readonly intentId: string; readonly alias: string }
  /** The host hands the table to another signed-in participant (HOST-008, QA-06). */
  | { readonly type: "TRANSFER_HOST"; readonly intentId: string; readonly alias: string }
  | { readonly type: "REMOVE_PLAYER"; readonly intentId: string; readonly alias: string }
  | { readonly type: "MUTE"; readonly intentId: string; readonly alias: string; readonly on: boolean }
  | { readonly type: "CHAT"; readonly intentId: string; readonly text: string }
  | { readonly type: "UPDATE_SETTINGS"; readonly intentId: string; readonly settings: SettingsPatch }
  | { readonly type: "RIT_VOTE"; readonly intentId: string; readonly handNumber: number; readonly vote: boolean }
  | { readonly type: "SHOW_CARDS"; readonly intentId: string; readonly handNumber: number; readonly cards: readonly string[] }
  | { readonly type: "RABBIT_HUNT"; readonly intentId: string; readonly handNumber: number }
  | { readonly type: "TRIGGER_BOMB_POT"; readonly intentId: string; readonly on: boolean }
  | { readonly type: "DISCARD"; readonly intentId: string; readonly handNumber: number; readonly card: string };

export type VariantKind = "NLHE" | "PLO4" | "PIN" | "DBO";
export const VARIANT_KINDS: readonly VariantKind[] = ["NLHE", "PLO4", "PIN", "DBO"];
export type BadBeatQualifierKind = "ACES_FULL" | "QUAD_EIGHTS" | "STRAIGHT_FLUSH";

/**
 * Table settings the host and co-hosts change from the settings window (game-rules.md §3, §15, §16).
 * Table management settings (approvals, chat, live log, own hand strength, rebuys) apply at once; game settings
 * apply from the next hand ("Update on next hand").
 */
export interface TableSettings {
  readonly autoApprove: boolean;
  readonly showHandStrength: boolean;
  readonly chatEnabled: boolean;
  /** Players other than the host and co-hosts may chat (RQ-60). */
  readonly guestChat: boolean;
  /** Spectators (no seat) may chat too; off by default (owner, 2026-12-09; SEC-06). Older servers don't send it. */
  readonly spectatorChat?: boolean;
  /** Human-readable log of public actions (amended INV-9, RQ-52). */
  readonly liveLog: boolean;
  /** Players may add chips between hands (RQ-44). */
  readonly allowRebuys: boolean;
  /** Chips added by anyone but the host and co-hosts wait for one of them to approve (owner decision, P3). */
  readonly approveAddedChips: boolean;
  readonly variant: VariantKind;
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly ante: number;
  readonly minBuyIn: number;
  /** Decision time per action. */
  readonly actionTimeoutSec: number;
  /** Time bank length and cap; +5 s every `timeBankRefillHands` hands (SEAT-004). */
  readonly timeBankSec: number;
  readonly timeBankRefillHands: number;
  /** How long the table rests on each moment (pace.ts; owner, 2026-12-20). Older servers don't send it: NORMAL. */
  readonly pace?: Pace;
  /** Away players are dealt in, post blinds and check or fold at once (RQ-56). */
  readonly dealToAway: boolean;
  readonly runItTwice: boolean;
  readonly rabbitHunt: boolean;
  readonly showCards: boolean;
  /** Reveal every live hand as soon as no more betting is possible. */
  readonly revealAllIn: boolean;
  /** 7-2 bounty in chips; 0 = off (No-Limit Hold'em only: playsBounty). */
  readonly bounty72: number;
  /** A bomb pot every N hands; 0 = only when triggered. */
  readonly bombPotEvery: number;
  /** Bomb pot amount in big blinds. */
  readonly bombPotBB: number;
  readonly bombPotDoubleBoard: boolean;
  /** Session bad beat jackpot (RQ-49): drops, qualifier, cap. */
  readonly jackpot: boolean;
  readonly jackpotDropBB: number;
  readonly jackpotCapBB: number;
  readonly badBeatQualifier: BadBeatQualifierKind;
  readonly jackpotMinDealtIn: number;
  /** High hand of the session (recognition only, RQ-25). */
  readonly highHand: boolean;
  /** Rising blind levels every `blindLevelMinutes` of play. */
  readonly blindLevels: boolean;
  readonly blindLevelMinutes: number;
}

export type SettingsPatch = Partial<TableSettings>;

/**
 * The house rules each game plays (owner, 2026-12-21; game-rules.md §15.1, §15.3): run it twice in every game but Double
 * Board Omaha, the 7-2 bounty only in No-Limit Hold'em. The settings window hides the others, and the server refuses them.
 */
export function playsRunItTwice(variant: VariantKind): boolean {
  return variant !== "DBO";
}
export function playsBounty(variant: VariantKind): boolean {
  return variant === "NLHE";
}

/** Why the server refuses these settings, or null: a house rule switched on in a game that doesn't play it. */
export function unplayedRule(s: Pick<TableSettings, "variant" | "runItTwice" | "bounty72">): string | null {
  if (s.runItTwice && !playsRunItTwice(s.variant)) return "Run it twice isn't played in Double Board Omaha.";
  if (s.bounty72 > 0 && !playsBounty(s.variant)) return "The 7-2 bounty is played only in No-Limit Hold'em.";
  return null;
}

/** The same settings with the house rules their game doesn't play turned off. */
export function withPlayedRules<T extends Pick<TableSettings, "variant" | "runItTwice" | "bounty72">>(s: T): T {
  return { ...s, ...(playsRunItTwice(s.variant) ? {} : { runItTwice: false }), ...(playsBounty(s.variant) ? {} : { bounty72: 0 }) };
}

type Rule = { readonly kind: "bool" } | { readonly kind: "int"; readonly min: number; readonly max: number } | { readonly kind: "enum"; readonly values: readonly string[] };
const bool = { kind: "bool" } as const;
const int = (min: number, max: number) => ({ kind: "int", min, max }) as const;

/** Type and range of every setting. Cross-field rules (big blind ≥ small blind, …) are checked by the server. */
export const SETTING_RULES: Readonly<Record<keyof TableSettings, Rule>> = {
  autoApprove: bool,
  showHandStrength: bool,
  chatEnabled: bool,
  guestChat: bool,
  spectatorChat: bool,
  liveLog: bool,
  allowRebuys: bool,
  approveAddedChips: bool,
  variant: { kind: "enum", values: VARIANT_KINDS },
  smallBlind: int(1, 100_000),
  bigBlind: int(1, 100_000),
  ante: int(0, 100_000),
  minBuyIn: int(1, 10_000_000),
  actionTimeoutSec: int(10, 120),
  timeBankSec: int(0, 300),
  timeBankRefillHands: int(1, 100),
  pace: { kind: "enum", values: PACES },
  dealToAway: bool,
  runItTwice: bool,
  rabbitHunt: bool,
  showCards: bool,
  revealAllIn: bool,
  bounty72: int(0, 100_000),
  bombPotEvery: int(0, 100),
  bombPotBB: int(1, 100),
  bombPotDoubleBoard: bool,
  jackpot: bool,
  jackpotDropBB: int(1, 10),
  jackpotCapBB: int(10, 1000),
  badBeatQualifier: { kind: "enum", values: ["ACES_FULL", "QUAD_EIGHTS", "STRAIGHT_FLUSH"] },
  jackpotMinDealtIn: int(2, 9),
  highHand: bool,
  blindLevels: bool,
  blindLevelMinutes: int(5, 120),
};

export const SETTINGS_KEYS = Object.keys(SETTING_RULES) as readonly (keyof TableSettings)[];

/** Settings that apply at once; every other setting applies from the next hand. */
export const IMMEDIATE_SETTINGS: readonly (keyof TableSettings)[] = ["autoApprove", "showHandStrength", "chatEnabled", "guestChat", "spectatorChat", "liveLog", "allowRebuys", "approveAddedChips"];

/** One chat line, or a system notice about the table (settings, stacks, co-hosts, removals). Never hand information. */
export interface ChatMessage {
  readonly id: string;
  readonly at: number;
  readonly alias: string | null;
  readonly nickname: string;
  readonly text: string;
  readonly system: boolean;
}

/** One line of the live log, in words. */
export interface LogLine {
  readonly id: number;
  readonly handNumber: number;
  readonly text: string;
}

/** A participant, for the host's Players tab. */
export interface ParticipantView {
  readonly alias: string;
  readonly nickname: string;
  readonly seat: number | null;
  readonly stack: number;
  readonly status: "PLAYING" | "AWAY" | "BUSTED" | "REQUESTED" | "WATCHING";
  readonly connected: boolean;
  readonly isHost: boolean;
  readonly isCohost: boolean;
  readonly muted: boolean;
  /** Signed in: only accounts can be host (RQ-83), so only they can be handed the table. Older servers don't send it. */
  readonly account?: boolean;
}

/** Intents a table handles (LINK_ACCOUNT and NEW_INVITE are handled by the server's registry, not the table). */
export type IntentMessage = Exclude<Extract<ClientMessage, { intentId: string }>, { type: "LINK_ACCOUNT" | "NEW_INVITE" | "FAIRNESS_REVEAL" }>;

export interface HandSeatView {
  readonly seat: number;
  readonly stack: number;
  readonly streetContribution: number;
  readonly folded: boolean;
  readonly allIn: boolean;
  readonly lastAction: string | null;
  readonly cardCount: number;
  readonly cards: readonly string[] | null;
  readonly shown: boolean;
  readonly mucked: boolean;
  /** Cards shown after the hand (public). */
  readonly shownCards: readonly string[];
  /** Pineapple: this seat has discarded (never which card). */
  readonly hasDiscarded: boolean;
  /** Pineapple: your own discarded card (null for everyone else). */
  readonly discarded: string | null;
}

export interface HandResultView {
  readonly endedBy: "FOLD" | "SHOWDOWN";
  readonly pots: readonly {
    readonly index: number;
    readonly amount: number;
    readonly portions: readonly {
      readonly run: number;
      readonly board: number;
      readonly amount: number;
      readonly winners: readonly number[];
      readonly shares: readonly { readonly seat: number; readonly amount: number }[];
      readonly handName: string | null;
    }[];
  }[];
  readonly reveals: readonly { readonly seat: number; readonly cards: readonly string[]; readonly handNames: readonly string[]; readonly bestCards: readonly (readonly string[])[] }[];
  readonly mucks: readonly number[];
  readonly runs: number;
  readonly jackpotDrop: number;
}

/** The redacted hand as produced by the engine's viewFor (the only source of hand state for clients). */
export interface HandPublicView {
  readonly variant: string;
  readonly street: "PREFLOP" | "FLOP" | "TURN" | "RIVER";
  /**
   * RUNOUT: betting is closed and the server deals the rest of the board one street at a time (pace.ts).
   * SHOWDOWN: the hands are shown; who wins is sent with the next snapshot, never before.
   */
  readonly status: "BETTING" | "RIT_DECISION" | "DISCARD" | "RUNOUT" | "SHOWDOWN" | "POST_HAND" | "CLOSED";
  readonly button: number;
  readonly sbSeat: number;
  readonly bbSeat: number;
  readonly boards: readonly (readonly string[])[];
  readonly currentBet: number;
  readonly potTotal: number;
  readonly pots: readonly { readonly amount: number; readonly eligible: readonly number[] }[];
  readonly toAct: number | null;
  /** The seat that just acted, while the table rests on its action before the turn passes. Older servers don't send it. */
  readonly acted?: number | null;
  readonly seats: readonly HandSeatView[];
  readonly result: HandResultView | null;
  /** Run 2 after an agreed run it twice: shared cards plus the second runout, per board. */
  readonly secondRun: readonly (readonly string[])[] | null;
  /** Rabbit hunt cards per board, once someone asked. */
  readonly rabbit: readonly (readonly string[])[] | null;
  readonly bombPot: boolean;
  readonly bounty: { readonly winner: number; readonly total: number } | null;
}

export type PlayerStatus = "ACTIVE" | "SITTING_OUT" | "BUSTED";

export interface SeatSlot {
  readonly seat: number;
  readonly player: null | {
    readonly alias: string;
    readonly nickname: string;
    readonly stack: number;
    readonly status: PlayerStatus;
    readonly connected: boolean;
    readonly isHost: boolean;
    readonly isCohost: boolean;
    readonly inHand: boolean;
  };
}

export interface SeatRequestView {
  readonly alias: string;
  readonly nickname: string;
  readonly seat: number;
  readonly stack: number;
  readonly away: boolean;
}

export interface LegalView {
  readonly canCheck: boolean;
  readonly callAmount: number;
  readonly raise: { readonly kind: "BET" | "RAISE"; readonly min: number; readonly max: number } | null;
  readonly allInTo: number;
  readonly presets: readonly { readonly label: string; readonly amount: number }[];
}

export { cuesMs, MOTION_MS, PACES, PACE_TIMES, RUNOUT_PAUSE_MS, type Pace, type PaceTimes } from "./pace";

export type SitOutReason = "self" | "host" | "timeouts";

/**
 * Verifiable shuffle (docs/verifiable-shuffle.md), when the server has it on: the commitments for the hand in play,
 * made before the deal. A player's device keeps them to check the hand after the session.
 */
export interface FairnessCommitView {
  readonly fairnessVersion: number;
  readonly hand: number;
  /** SHA-256 commitment to the server seed (hex). */
  readonly serverCommit: string;
  /** SHA-256 commitment to the deck order (hex). */
  readonly deckCommit: string;
  /** Phase 2: the players' seed commitments for this hand, by seat (each device keeps them to check the reveal). */
  readonly clientCommits?: readonly { readonly seat: number; readonly commit: string }[];
}

/**
 * Phase 2 (verifiable-shuffle.md §7): the next hand's server commitment, shown before any player seed for it. While
 * `reveal` is false a seated player's browser commits to a seed; once true, commits are closed (listed by seat) and it
 * sends the seed.
 */
export interface FairnessNextView {
  readonly hand: number;
  readonly serverCommit: string;
  readonly reveal: boolean;
  readonly commits: readonly { readonly seat: number; readonly commit: string }[];
}

/** The session's reveal (after it ends, to the players dealt into it): everything needed to recompute every deck. */
export interface FairnessReveal {
  readonly fairnessVersion: number;
  readonly tableId: string;
  readonly hands: readonly {
    readonly hand: number;
    readonly serverSeed: string;
    readonly serverCommit: string;
    readonly deckCommit: string;
    readonly clientSeeds: readonly { readonly seat: number; readonly alias: string; readonly seed: string }[];
    /** Phase 2: every seat's commitment, and the seats that committed but whose seed is missing (not mixed in). */
    readonly clientCommits?: readonly { readonly seat: number; readonly alias: string; readonly commit: string }[];
    readonly missing?: readonly number[];
  }[];
}

export interface TableView {
  readonly protocolVersion: number;
  readonly tableId: string;
  /** Verifiable shuffle on: this hand's commitments. Absent when it's off. */
  readonly fairness?: FairnessCommitView;
  readonly fairnessNext?: FairnessNextView;
  /** Verifiable shuffle on at this table: after the session, its players can verify every hand they were dealt into. */
  readonly shuffleVerifiable?: true;
  readonly name: string;
  /** The table's settings as they apply now. */
  readonly config: { readonly maxSeats: number; readonly betweenHandsSec: number } & TableSettings;
  /** Games this server can deal. */
  readonly availableVariants: readonly VariantKind[];
  /** Game settings saved with "Update on next hand", waiting for the current hand to end. */
  readonly pendingSettings: SettingsPatch | null;
  /** Blinds for the current (or next) hand; with rising levels, the level and when the next one starts. */
  readonly blinds: { readonly level: number; readonly smallBlind: number; readonly bigBlind: number; readonly ante: number; readonly nextLevelAt: number | null };
  /** Run-it-twice votes while they are being asked (public, RQ-45). */
  readonly rit: { readonly votes: readonly { readonly seat: number; readonly vote: boolean | null }[]; readonly deadline: number } | null;
  /** Pineapple discard step: seats still choosing and when time runs out (then the third card dealt is discarded). */
  readonly discard: { readonly waiting: readonly number[]; readonly deadline: number } | null;
  /** A bomb pot is set for the next hand. */
  readonly bombPotNext: boolean;
  /** Session bad beat jackpot balance (chips held for players), when the jackpot is on or holds chips. */
  readonly jackpot: { readonly balance: number } | null;
  /**
   * A bad beat jackpot paid on the hand just played (H9), sent until the next hand starts: the total, the losing and
   * winning seats' shares, and the table share (each other seat dealt in gets `each`). Public, like the payout itself.
   */
  readonly jackpotHit: {
    readonly handNumber: number;
    readonly total: number;
    readonly loser: { readonly seat: number; readonly amount: number };
    readonly winner: { readonly seat: number; readonly amount: number };
    readonly table: { readonly seats: readonly number[]; readonly each: number; readonly amount: number };
  } | null;
  /** High hand of the session so far, when the setting is on. */
  readonly highHand: { readonly nickname: string; readonly handName: string; readonly cards: readonly string[]; readonly handNumber: number } | null;
  readonly status: "WAITING" | "RUNNING";
  readonly started: boolean;
  readonly handNumber: number;
  /** Server epoch ms when the next hand starts (between-hands countdown), else null. */
  readonly nextHandAt: number | null;
  /**
   * pendingChips: rebuys requested during a hand, added when it ends. request: your pending seat request.
   * handLabel: your own made hand (amended INV-8), only when the host setting is on. timeBankSec: your bank left.
   */
  readonly you: {
    readonly alias: string;
    readonly nickname: string;
    readonly isHost: boolean;
    /** This seat belongs to a signed-in account (absent or false: a guest). */
    readonly account?: boolean;
    readonly seat: number | null;
    readonly pendingChips: number;
    readonly request: { readonly seat: number; readonly stack: number } | null;
    /** Chips you asked to add, waiting for the host or a co-host ("Approve added chips"). */
    readonly chipRequest: number | null;
    /**
     * Your own made hand (amended INV-8), only when the host setting is on and you are in the hand and not folded. Sent
     * at a fixed width (`maskHandLabel`), resent only when the public hand state changes (street, board, hand number),
     * never because your own label changed, and never in a compressed frame — so neither its size nor the timing of its
     * delta reveals your cards; read the display name with `readHandLabel`. Null when you have no such view (folded, not
     * in the hand, or the setting is off).
     */
    readonly handLabel: string | null;
    readonly timeBankSec: number;
    readonly isCohost: boolean;
    /** Host or co-host: may approve seats, manage players and change settings. */
    readonly canManage: boolean;
    readonly muted: boolean;
    /** May send chat messages right now (chat on, not muted, allowed by the guest setting, has a nickname). */
    readonly canChat: boolean;
    /** You must discard one card now (Pineapple). */
    readonly discardPending: boolean;
    /** Your run-it-twice vote is being asked for. */
    readonly ritPending: boolean;
    /**
     * Why you are away or going away (E4): you chose to, the host or a co-host marked you away, or you timed out
     * twice in a row. Null while you are playing. Optional (added after protocol 1; older servers omit it).
     */
    readonly sitOutReason?: SitOutReason | null;
    /**
     * The five cards that make your own made hand, one entry per board (null for a board with fewer than three
     * cards), sent with handLabel and under the same rule (amended INV-8: your own cards and the public board, your
     * own frame only, host setting on, not folded). The client highlights them on the board and in your hand.
     * Optional (added after protocol 1; older servers omit it).
     */
    readonly handBest?: readonly (readonly string[] | null)[] | null;
    /** You may show cards from the hand that just ended. */
    readonly canShow: boolean;
    /** You may ask for the rabbit hunt on the hand that just ended. */
    readonly canRabbit: boolean;
  };
  /** Every participant, for the Players tab: only sent to the host and co-hosts. */
  readonly players: readonly ParticipantView[];
  /** Seat requests waiting for approval: only sent to the host and co-hosts. */
  readonly requests: readonly SeatRequestView[];
  /** Added chips waiting for approval ("Approve added chips"): only sent to the host and co-hosts. */
  readonly chipRequests: readonly { readonly alias: string; readonly nickname: string; readonly seat: number; readonly amount: number }[];
  readonly paused: boolean;
  /** Server epoch ms when the current pause took effect; null when not paused. */
  readonly pausedAt: number | null;
  /**
   * Why the game is paused (QA-07): the host or a co-host, or a server restart (which cancels a hand in progress and
   * puts the stacks back). Null when not paused. Older servers don't send it.
   */
  readonly pauseReason?: "HOST" | "RESTART" | "RESTART_HAND_CANCELLED" | null;
  /** The host asked to pause during a hand; it takes effect when the hand ends. */
  readonly pausePending: boolean;
  readonly ended: boolean;
  readonly canShuffle: boolean;
  readonly seats: readonly SeatSlot[];
  readonly hand: HandPublicView | null;
  readonly turn: { readonly seat: number; readonly deadline: number; readonly timeBank: boolean } | null;
  /** Present only for the acting player, only on their turn. */
  readonly legal: LegalView | null;
  readonly canStart: boolean;
  /** What changed to produce this snapshot (empty for joins, reconnects and presence updates). */
  readonly cues: readonly Cue[];
}

export type ServerMessage =
  | { readonly type: "WELCOME"; readonly you: { readonly alias: string; readonly nickname: string; readonly isHost: boolean } }
  | { readonly type: "SNAPSHOT"; readonly seq: number; readonly serverNow: number; readonly table: TableView }
  /**
   * What changed in this connection's table since the snapshot it got last (seq `base`): apply `ops` to it (D6). If the
   * client doesn't hold `base`, it sends RESYNC and gets a whole SNAPSHOT.
   */
  | { readonly type: "SNAPSHOT_DIFF"; readonly seq: number; readonly base: number; readonly serverNow: number; readonly ops: readonly DiffOp[] }
  | { readonly type: "ACK"; readonly intentId: string }
  /** A new seat token for this tab (sent after LINK_ACCOUNT, which revokes the guest token; RQ-7). */
  | { readonly type: "SEAT_TOKEN"; readonly tableId: string; readonly guestToken: string }
  /** The new invite link's token, to the host or co-host who asked (NEW_INVITE); older links stop working. */
  | { readonly type: "INVITE"; readonly tableId: string; readonly inviteToken: string }
  /** The session's shuffle reveal, to the player who asked (FAIRNESS_REVEAL). */
  | { readonly type: "FAIRNESS_REVEAL"; readonly reveal: FairnessReveal }
  | { readonly type: "REJECT"; readonly intentId: string; readonly code: ErrorCode; readonly message: string }
  | { readonly type: "ERROR"; readonly code: ErrorCode; readonly message: string }
  | { readonly type: "PONG"; readonly t: number; readonly serverNow: number }
  | { readonly type: "REACTION"; readonly id: string; readonly seat: number; readonly emoji: Reaction }
  | { readonly type: "REACTION"; readonly id: string; readonly seat: number; readonly phrase: QuickPhrase }
  | { readonly type: "NOTICE"; readonly text: string; readonly tone: "info" | "warn" }
  | { readonly type: "LEDGER"; readonly ledger: LedgerView }
  /**
   * The ledger with only the timeline entries added since `from` (the receiver's current timeline length); every other
   * field is the whole current value. The client appends `ledger.timeline` to the timeline it already holds. Saves
   * resending the whole, growing timeline on every change; a fresh connection always gets a full LEDGER first.
   */
  | { readonly type: "LEDGER_DELTA"; readonly from: number; readonly ledger: LedgerView }
  /** Chat and system notices: the full recent list (replace) or new lines to append. */
  | { readonly type: "CHAT"; readonly messages: readonly ChatMessage[]; readonly replace: boolean }
  /** Live log lines (only while the host has it on): the full list (replace) or new lines to append. */
  | { readonly type: "LOG"; readonly lines: readonly LogLine[]; readonly replace: boolean };

// ---------------------------------------------------------------- ledger (PRD §8.9)

/** One player who sat during the session (leavers included). net = cashOut + stack − (buyIn + rebuys + adjustments). */
export interface LedgerRow {
  readonly alias: string;
  readonly nickname: string;
  /** Current seat, or null after leaving. */
  readonly seat: number | null;
  readonly buyIn: number;
  readonly rebuys: { readonly count: number; readonly amount: number };
  /** Host stack adjustments, counted as buy-in corrections so the ledger stays zero-sum (HOST-005). */
  readonly adjustments: number;
  readonly cashOut: number;
  /** Stack as of the end of the last hand (chips in a running hand are not counted until it ends). */
  readonly stack: number;
  readonly net: number;
}

/**
 * Money events (BUY_IN … JACKPOT_RETURNED) move chips. The rest are the timeline's context rows (P8): the session
 * starting, seat requests, each hand's winners, the 7-2 bounty, blind levels and the high hand.
 */
export type LedgerEventKind = "BUY_IN" | "REBUY" | "ADJUSTMENT" | "CASH_OUT" | "JACKPOT_PAID" | "JACKPOT_RETURNED" | "SESSION_STARTED" | "SEAT_REQUESTED" | "HAND_WON" | "BOUNTY" | "LEVEL_UP" | "HIGH_HAND";

export interface LedgerEvent {
  readonly at: string;
  /** Hands dealt before this event (0 before the first hand). */
  readonly handNumber: number;
  readonly kind: LedgerEventKind;
  readonly alias: string;
  readonly nickname: string;
  /** Chips moved. Always positive, except an adjustment that took chips away, which is negative. */
  readonly amount: number;
  readonly by: string | null;
  readonly reason: string | null;
  /**
   * Context for the row: the seat ("4") for a seat request or buy-in, the hand name for HAND_WON and HIGH_HAND, the
   * blinds ("2/4") for LEVEL_UP, the game ("NLH 1/2") for SESSION_STARTED; null otherwise.
   */
  readonly detail: string | null;
}

export interface SettlementTransfer {
  readonly from: string;
  readonly fromNickname: string;
  readonly to: string;
  readonly toNickname: string;
  readonly amount: number;
  /** Completed: everything paid (P4). Sessions that ended before P4: marked paid with the old toggle. */
  readonly paid: boolean;
  /** The settlement's id, once the session has ended (P4); payments are recorded against it. */
  readonly id?: string;
  /** Chips paid so far (payments minus reversals); 0 while outstanding. */
  readonly paidAmount?: number;
  /** Every payment and reversal, oldest first (L4). */
  readonly payments?: readonly SettlementPayment[];
}

export interface LedgerView {
  readonly rows: readonly LedgerRow[];
  readonly totals: { readonly buyIn: number; readonly rebuys: number; readonly adjustments: number; readonly cashOut: number; readonly stack: number; readonly net: number };
  /** Session bad beat jackpot: chips held for players, shown as its own line (LEDG-006). null when never used. */
  readonly jackpot: { readonly balance: number; readonly dropped: number; readonly paid: number; readonly returned: number } | null;
  readonly timeline: readonly LedgerEvent[];
  /** True once the session has ended: every seated player has been cashed out. */
  readonly final: boolean;
  /** Fewest transfers that square everyone up (LEDG-003); only once the session has ended. */
  readonly settlement: readonly SettlementTransfer[] | null;
  /** The same, from the stacks so far, while the session runs (P9 settle-up preview); null once final. */
  readonly preview: readonly SettlementTransfer[] | null;
  /** Hands dealt so far (P7 tile). */
  readonly hands: number;
  /** When the session ended (E7: "Session ended · 22:47", the duration); null while it runs. Optional (additive). */
  readonly endedAt?: string | null;
}

// ---------------------------------------------------------------- validation

export type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
// Control characters (C0, DEL, C1) are not allowed in names.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
// A lone UTF-16 surrogate (an unpaired half of a surrogate pair) is not valid UTF-8 and cannot be stored as jsonb;
// with the `u` flag a correctly paired astral code point (e.g. an emoji) is one code point and does not match.
const LONE_SURROGATE = /\p{Surrogate}/u;
/** True for text no event payload may carry, because the store would refuse it: NUL/controls or a lone surrogate. */
function unstorableText(s: string): boolean {
  return CONTROL.test(s) || LONE_SURROGATE.test(s);
}
const CARD = /^[2-9TJQKA][cdhs]$/;

function fail<T>(message: string): Parsed<T> {
  return { ok: false, message };
}

function onlyKeys(o: Obj, allowed: readonly string[]): string | null {
  const extra = Object.keys(o).filter((k) => !allowed.includes(k));
  return extra.length ? `unknown field(s): ${extra.join(", ")}` : null;
}

/** Trims and checks a display name; returns the clean value or an error message. */
export function cleanName(v: unknown, limits: { min: number; max: number }, label: string): Parsed<string> {
  if (typeof v !== "string") return fail(`${label} must be text`);
  // NFKC, invisible and bidirectional characters dropped (SEC-06).
  const s = normalizeName(v);
  if (unstorableText(s)) return fail(`${label} contains invalid characters`);
  if (mixesScripts(s)) return fail(`${label} mixes alphabets; use one`);
  if ([...s].length < limits.min || [...s].length > limits.max) return fail(`${label} must be ${limits.min}–${limits.max} characters`);
  return { ok: true, value: s };
}

/** Chat text: plain text, trimmed, 1–280 characters, no control characters (line breaks become spaces). */
export function cleanChat(v: unknown): Parsed<string> {
  if (typeof v !== "string") return fail("Message must be text");
  // Bidirectional controls could make a message read as something else; they are dropped (SEC-06).
  const s = v.replace(/[\r\n\t]+/g, " ").replace(/\p{Bidi_Control}/gu, "").trim();
  if (unstorableText(s)) return fail("Message contains invalid characters");
  const len = [...s].length;
  if (len < LIMITS.chat.min || len > LIMITS.chat.max) return fail(`Message must be ${LIMITS.chat.min}–${LIMITS.chat.max} characters`);
  return { ok: true, value: s };
}

/** A partial settings object: known keys only, each with the right type and range. */
export function parseSettingsPatch(v: unknown): Parsed<SettingsPatch> {
  if (!isObj(v)) return fail("settings must be an object");
  const extra = onlyKeys(v, SETTINGS_KEYS);
  if (extra) return fail(extra);
  const out: Record<string, unknown> = {};
  for (const k of SETTINGS_KEYS) {
    const x = v[k];
    if (x === undefined) continue;
    const rule = SETTING_RULES[k];
    if (rule.kind === "bool" && typeof x !== "boolean") return fail(`${k} must be true or false`);
    if (rule.kind === "int" && !isInt(x, rule.min, rule.max)) return fail(`${k} must be a whole number from ${rule.min} to ${rule.max}`);
    if (rule.kind === "enum" && !rule.values.includes(x as string)) return fail(`${k} must be one of ${rule.values.join(", ")}`);
    out[k] = x;
  }
  if (Object.keys(out).length === 0) return fail("settings must change something");
  return { ok: true, value: out as SettingsPatch };
}

export function parseCreateTable(body: unknown): Parsed<CreateTableRequest> {
  if (!isObj(body)) return fail("body must be an object");
  const extra = onlyKeys(body, ["tableName", "hostNickname", "smallBlind", "bigBlind", "maxSeats", "minBuyIn", "actionTimeoutSec", "variant", "settings"]);
  if (extra) return fail(extra);
  const name = cleanName(body.tableName, LIMITS.tableName, "Table name");
  if (!name.ok) return name;
  const nick = cleanName(body.hostNickname, LIMITS.nickname, "Nickname");
  if (!nick.ok) return nick;
  const { smallBlind, bigBlind, maxSeats, minBuyIn, actionTimeoutSec } = body;
  if (!isInt(smallBlind, LIMITS.blind.min, LIMITS.blind.max)) return fail("smallBlind must be a whole number ≥ 1");
  if (!isInt(bigBlind, smallBlind, LIMITS.blind.max)) return fail("bigBlind must be a whole number ≥ smallBlind");
  if (!isInt(maxSeats, LIMITS.seats.min, LIMITS.seats.max)) return fail("maxSeats must be 2–9");
  if (!isInt(minBuyIn, bigBlind, LIMITS.buyIn.max)) return fail("minBuyIn must be at least the big blind");
  if (!isInt(actionTimeoutSec, LIMITS.actionTimeoutSec.min, LIMITS.actionTimeoutSec.max)) return fail("actionTimeoutSec must be 10–120");
  if (body.variant !== undefined && !VARIANT_KINDS.includes(body.variant as VariantKind)) return fail(`variant must be one of ${VARIANT_KINDS.join(", ")}`);
  let settings: SettingsPatch | undefined;
  if (body.settings !== undefined) {
    const sp = parseSettingsPatch(body.settings);
    if (!sp.ok) return sp;
    settings = sp.value;
  }
  const value: CreateTableRequest = { tableName: name.value, hostNickname: nick.value, smallBlind, bigBlind, maxSeats, minBuyIn, actionTimeoutSec };
  return { ok: true, value: { ...value, ...(body.variant === undefined ? {} : { variant: body.variant as VariantKind }), ...(settings ? { settings } : {}) } };
}

/** Settlement and payment ids: "stl_…", "pay_…" (opaque, type-prefixed). */
export function isId(v: unknown, prefix: "stl" | "pay"): v is string {
  return typeof v === "string" && new RegExp(`^${prefix}_[A-Za-z0-9_-]{8,40}$`).test(v);
}

export function parseRecordPayment(body: unknown): Parsed<RecordPaymentRequest> {
  if (!isObj(body)) return fail("Body must be an object");
  const extra = onlyKeys(body, ["amount"]);
  if (extra) return fail(extra);
  if (!isInt(body.amount, 1, LIMITS.sessionChips.max)) return fail("Enter a whole number of chips, at least 1.");
  return { ok: true, value: { amount: body.amount } };
}

export function parseJoin(body: unknown): Parsed<JoinRequest> {
  if (body !== null && body !== undefined && !isObj(body)) return fail("body must be an object");
  const extra = isObj(body) ? onlyKeys(body, ["seatTokens"]) : null;
  if (extra) return fail(extra);
  const tokens = isObj(body) ? body.seatTokens : undefined;
  if (tokens === undefined) return { ok: true, value: {} };
  if (!Array.isArray(tokens) || tokens.length > 10 || !tokens.every((t) => str(t, LIMITS.token.min, LIMITS.token.max))) return fail("seatTokens must be up to 10 seat tokens");
  return { ok: true, value: { seatTokens: tokens as string[] } };
}

const ACTIONS: readonly ActionKind[] = ["FOLD", "CHECK", "CALL", "BET", "RAISE", "ALL_IN"];

function str(v: unknown, min: number, max: number): v is string {
  // Defence in depth: no string field may carry text the store would refuse (NUL/controls or a lone surrogate),
  // so such text can never reach an event payload through any boundary (A5-1).
  return typeof v === "string" && v.length >= min && v.length <= max && !unstorableText(v);
}

/** Parses one WebSocket text frame from a client. */
export function parseClientMessage(raw: string): Parsed<ClientMessage> {
  if (raw.length > LIMITS.frameBytes) return fail("frame too large");
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return fail("frame is not valid JSON");
  }
  if (!isObj(data) || typeof data.type !== "string") return fail("frame must be an object with a type");
  const intentOk = str(data.intentId, LIMITS.intentId.min, LIMITS.intentId.max);
  const check = (keys: readonly string[]): string | null => onlyKeys(data as Obj, ["type", ...keys]);
  switch (data.type) {
    case "HELLO": {
      const e = check(["tableId", "guestToken", "accessToken", "compress", "ledgerDeltas"]);
      if (data.compress !== undefined && typeof data.compress !== "boolean") return fail("HELLO compress must be true or false");
      if (data.ledgerDeltas !== undefined && typeof data.ledgerDeltas !== "boolean") return fail("HELLO ledgerDeltas must be true or false");
      if (e) return fail(e);
      const guest = data.guestToken === undefined || str(data.guestToken, LIMITS.token.min, LIMITS.token.max);
      const account = data.accessToken === undefined || str(data.accessToken, LIMITS.accessToken.min, LIMITS.accessToken.max);
      if (!str(data.tableId, 1, 64) || !guest || !account || (data.guestToken === undefined && data.accessToken === undefined)) return fail("HELLO needs tableId and a guestToken or accessToken");
      return {
        ok: true,
        value: { type: "HELLO", tableId: data.tableId, ...(data.guestToken !== undefined ? { guestToken: data.guestToken as string } : {}), ...(data.accessToken !== undefined ? { accessToken: data.accessToken as string } : {}), ...(data.compress === true ? { compress: true } : {}), ...(data.ledgerDeltas === true ? { ledgerDeltas: true } : {}) },
      };
    }
    case "LINK_ACCOUNT": {
      const e = check(["intentId", "accessToken"]);
      if (e) return fail(e);
      if (!intentOk || !str(data.accessToken, LIMITS.accessToken.min, LIMITS.accessToken.max)) return fail("LINK_ACCOUNT needs intentId and accessToken");
      return { ok: true, value: { type: "LINK_ACCOUNT", intentId: data.intentId as string, accessToken: data.accessToken } };
    }
    case "SEED_COMMIT":
    case "SEED_REVEAL": {
      const field = data.type === "SEED_COMMIT" ? "commit" : "seed";
      const e = check(["hand", field]);
      if (e) return fail(e);
      const hex = data[field];
      if (!Number.isInteger(data.hand) || (data.hand as number) < 1 || typeof hex !== "string" || !/^[0-9a-f]{64}$/.test(hex)) return fail(`${data.type} needs a hand number and 64 lowercase hex characters`);
      return { ok: true, value: data.type === "SEED_COMMIT" ? { type: "SEED_COMMIT", hand: data.hand as number, commit: hex } : { type: "SEED_REVEAL", hand: data.hand as number, seed: hex } };
    }
    case "RESYNC": {
      const e = check([]);
      if (e) return fail(e);
      return { ok: true, value: { type: "RESYNC" } };
    }
    case "PING": {
      const e = check(["t"]);
      if (e) return fail(e);
      if (typeof data.t !== "number" || !Number.isFinite(data.t)) return fail("PING needs a numeric t");
      return { ok: true, value: { type: "PING", t: data.t } };
    }
    case "REACT": {
      if (data.phrase !== undefined) {
        const e = check(["phrase"]);
        if (e) return fail(e);
        if (!(QUICK_PHRASES as readonly unknown[]).includes(data.phrase)) return fail("unknown phrase");
        return { ok: true, value: { type: "REACT", phrase: data.phrase as QuickPhrase } };
      }
      const e = check(["emoji"]);
      if (e) return fail(e);
      if (!(REACTIONS as readonly unknown[]).includes(data.emoji)) return fail("unknown reaction");
      return { ok: true, value: { type: "REACT", emoji: data.emoji as Reaction } };
    }
    case "REQUEST_SEAT": {
      const e = check(["intentId", "seat", "nickname", "stack", "away"]);
      if (e) return fail(e);
      if (!intentOk || !isInt(data.seat, 1, LIMITS.seats.max) || !isInt(data.stack, 1, LIMITS.buyIn.max) || typeof data.away !== "boolean") return fail("REQUEST_SEAT needs intentId, seat, stack and away");
      const nick = cleanName(data.nickname, LIMITS.nickname, "Nickname");
      if (!nick.ok) return nick;
      return { ok: true, value: { type: "REQUEST_SEAT", intentId: data.intentId as string, seat: data.seat, nickname: nick.value, stack: data.stack, away: data.away } };
    }
    case "ANSWER_SEAT_REQUEST": {
      const e = check(["intentId", "alias", "accept", "stack", "autoApprove"]);
      if (e) return fail(e);
      if (!intentOk || !str(data.alias, 1, 64) || typeof data.accept !== "boolean") return fail("ANSWER_SEAT_REQUEST needs intentId, alias and accept");
      if (data.stack !== undefined && !isInt(data.stack, 1, LIMITS.buyIn.max)) return fail("stack must be a positive whole number");
      if (data.autoApprove !== undefined && typeof data.autoApprove !== "boolean") return fail("autoApprove must be true or false");
      return {
        ok: true,
        value: {
          type: "ANSWER_SEAT_REQUEST",
          intentId: data.intentId as string,
          alias: data.alias,
          accept: data.accept,
          ...(data.stack !== undefined ? { stack: data.stack as number } : {}),
          ...(data.autoApprove !== undefined ? { autoApprove: data.autoApprove as boolean } : {}),
        },
      };
    }
    case "ANSWER_CHIPS_REQUEST": {
      const e = check(["intentId", "alias", "accept"]);
      if (e) return fail(e);
      if (!intentOk || !str(data.alias, 1, 64) || typeof data.accept !== "boolean") return fail("ANSWER_CHIPS_REQUEST needs intentId, alias and accept");
      return { ok: true, value: { type: "ANSWER_CHIPS_REQUEST", intentId: data.intentId as string, alias: data.alias, accept: data.accept } };
    }
    case "REBUY": {
      const e = check(["intentId", "amount"]);
      if (e) return fail(e);
      if (!intentOk || !isInt(data.amount, 1, LIMITS.buyIn.max)) return fail("REBUY needs intentId and amount");
      return { ok: true, value: { type: "REBUY", intentId: data.intentId as string, amount: data.amount } };
    }
    case "ADJUST_STACK": {
      const e = check(["intentId", "alias", "stack", "reason"]);
      if (e) return fail(e);
      if (!intentOk || !str(data.alias, 1, 64) || !isInt(data.stack, 0, LIMITS.stack.max)) return fail("ADJUST_STACK needs intentId, alias and a whole-number stack");
      const reason = cleanName(data.reason, LIMITS.reason, "Reason");
      if (!reason.ok) return reason;
      return { ok: true, value: { type: "ADJUST_STACK", intentId: data.intentId as string, alias: data.alias, stack: data.stack, reason: reason.value } };
    }
    case "RIT_VOTE": {
      const e = check(["intentId", "handNumber", "vote"]);
      if (e) return fail(e);
      if (!intentOk || !isInt(data.handNumber, 1, Number.MAX_SAFE_INTEGER) || typeof data.vote !== "boolean") return fail("RIT_VOTE needs intentId, handNumber and vote");
      return { ok: true, value: { type: "RIT_VOTE", intentId: data.intentId as string, handNumber: data.handNumber, vote: data.vote } };
    }
    case "SHOW_CARDS": {
      const e = check(["intentId", "handNumber", "cards"]);
      if (e) return fail(e);
      const cards = data.cards;
      if (!intentOk || !isInt(data.handNumber, 1, Number.MAX_SAFE_INTEGER) || !Array.isArray(cards) || cards.length < 1 || cards.length > 4 || !cards.every((c) => typeof c === "string" && CARD.test(c)))
        return fail("SHOW_CARDS needs intentId, handNumber and 1–4 cards");
      return { ok: true, value: { type: "SHOW_CARDS", intentId: data.intentId as string, handNumber: data.handNumber, cards: cards as string[] } };
    }
    case "RABBIT_HUNT": {
      const e = check(["intentId", "handNumber"]);
      if (e) return fail(e);
      if (!intentOk || !isInt(data.handNumber, 1, Number.MAX_SAFE_INTEGER)) return fail("RABBIT_HUNT needs intentId and handNumber");
      return { ok: true, value: { type: "RABBIT_HUNT", intentId: data.intentId as string, handNumber: data.handNumber } };
    }
    case "DISCARD": {
      const e = check(["intentId", "handNumber", "card"]);
      if (e) return fail(e);
      if (!intentOk || !isInt(data.handNumber, 1, Number.MAX_SAFE_INTEGER) || typeof data.card !== "string" || !CARD.test(data.card)) return fail("DISCARD needs intentId, handNumber and a card");
      return { ok: true, value: { type: "DISCARD", intentId: data.intentId as string, handNumber: data.handNumber, card: data.card } };
    }
    case "TRIGGER_BOMB_POT": {
      const e = check(["intentId", "on"]);
      if (e) return fail(e);
      if (!intentOk || typeof data.on !== "boolean") return fail("TRIGGER_BOMB_POT needs intentId and on");
      return { ok: true, value: { type: "TRIGGER_BOMB_POT", intentId: data.intentId as string, on: data.on } };
    }
    case "RECORD_PAYMENT": {
      const e = check(["intentId", "settlementId", "amount"]);
      if (e) return fail(e);
      if (!intentOk || !isId(data.settlementId, "stl") || !isInt(data.amount, 1, LIMITS.sessionChips.max)) return fail("RECORD_PAYMENT needs intentId, settlementId and a whole number of chips");
      return { ok: true, value: { type: "RECORD_PAYMENT", intentId: data.intentId as string, settlementId: data.settlementId, amount: data.amount } };
    }
    case "REVERSE_PAYMENT": {
      const e = check(["intentId", "paymentId"]);
      if (e) return fail(e);
      if (!intentOk || !isId(data.paymentId, "pay")) return fail("REVERSE_PAYMENT needs intentId and paymentId");
      return { ok: true, value: { type: "REVERSE_PAYMENT", intentId: data.intentId as string, paymentId: data.paymentId } };
    }
    case "MARK_AWAY":
    case "TRANSFER_HOST": {
      const e = check(["intentId", "alias"]);
      if (e) return fail(e);
      if (!intentOk || !str(data.alias, 1, 64)) return fail(`${data.type} needs intentId and alias`);
      return { ok: true, value: { type: data.type, intentId: data.intentId as string, alias: data.alias } };
    }
    case "SET_COHOST":
    case "MUTE": {
      const e = check(["intentId", "alias", "on"]);
      if (e) return fail(e);
      if (!intentOk || !str(data.alias, 1, 64) || typeof data.on !== "boolean") return fail(`${data.type} needs intentId, alias and on`);
      return { ok: true, value: { type: data.type, intentId: data.intentId as string, alias: data.alias, on: data.on } };
    }
    case "REMOVE_PLAYER": {
      const e = check(["intentId", "alias"]);
      if (e) return fail(e);
      if (!intentOk || !str(data.alias, 1, 64)) return fail("REMOVE_PLAYER needs intentId and alias");
      return { ok: true, value: { type: "REMOVE_PLAYER", intentId: data.intentId as string, alias: data.alias } };
    }
    case "CHAT": {
      const e = check(["intentId", "text"]);
      if (e) return fail(e);
      if (!intentOk) return fail("CHAT needs intentId");
      const text = cleanChat(data.text);
      if (!text.ok) return text;
      return { ok: true, value: { type: "CHAT", intentId: data.intentId as string, text: text.value } };
    }
    case "UPDATE_SETTINGS": {
      const e = check(["intentId", "settings"]);
      if (e) return fail(e);
      if (!intentOk) return fail("UPDATE_SETTINGS needs intentId");
      const settings = parseSettingsPatch(data.settings);
      if (!settings.ok) return settings;
      return { ok: true, value: { type: "UPDATE_SETTINGS", intentId: data.intentId as string, settings: settings.value } };
    }
    case "ACTION": {
      const e = check(["intentId", "handNumber", "action", "amount"]);
      if (e) return fail(e);
      if (!intentOk || !isInt(data.handNumber, 1, Number.MAX_SAFE_INTEGER) || !ACTIONS.includes(data.action as ActionKind)) return fail("ACTION needs intentId, handNumber and action");
      if (data.amount !== undefined && !isInt(data.amount, 1, LIMITS.stack.max)) return fail("amount must be a positive whole number");
      const base = { type: "ACTION" as const, intentId: data.intentId as string, handNumber: data.handNumber, action: data.action as ActionKind };
      return { ok: true, value: data.amount === undefined ? base : { ...base, amount: data.amount as number } };
    }
    case "START":
    case "SIT_OUT":
    case "SIT_IN":
    case "LEAVE_SEAT":
    case "CANCEL_SEAT_REQUEST":
    case "NEW_INVITE":
    case "FAIRNESS_REVEAL":
    case "SHUFFLE_SEATS":
    case "PAUSE":
    case "RESUME":
    case "END_SESSION": {
      const e = check(["intentId"]);
      if (e) return fail(e);
      if (!intentOk) return fail(`${data.type} needs intentId`);
      return { ok: true, value: { type: data.type, intentId: data.intentId as string } };
    }
    default:
      return fail("unknown frame type");
  }
}

/**
 * Rising blind levels: each level multiplies the table's base blinds and ante by this fixed ladder, so chips stay whole
 * numbers (1/2 → 2/4 → 3/6 …). Shared so the header can show the next level's blinds (moved from apps/server).
 */
export const LEVEL_MULTIPLIERS = [1, 2, 3, 4, 6, 8, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 400, 500] as const;

export interface Blinds {
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly ante: number;
}

/** Blinds at a 0-based level. */
export function blindsAtLevel(base: Blinds, level: number): Blinds {
  const m = LEVEL_MULTIPLIERS[Math.min(level, LEVEL_MULTIPLIERS.length - 1)]!;
  return { smallBlind: base.smallBlind * m, bigBlind: base.bigBlind * m, ante: base.ante * m };
}
