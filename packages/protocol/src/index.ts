/**
 * Vegas wire protocol: REST bodies and WebSocket frames shared by apps/server and apps/web.
 * No dependencies. Validators reject unknown fields, wrong types and out-of-range values (security.md §7).
 * Frames identify players by per-session alias only, never by account or token (security.md §7).
 */
export const PROTOCOL_VERSION = 1;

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
  | "REBUYS_OFF"
  | "INTERNAL";

export interface ErrorBody {
  readonly error: { readonly code: ErrorCode; readonly message: string; readonly details: Readonly<Record<string, unknown>> };
}

// ---------------------------------------------------------------- limits

export const LIMITS = {
  nickname: { min: 2, max: 20 },
  tableName: { min: 1, max: 40 },
  blind: { min: 1, max: 1_000_000 },
  seats: { min: 2, max: 9 },
  /** No product maximum (RQ-44); this is only an integer-overflow guard. */
  buyIn: { max: 1_000_000_000 },
  actionTimeoutSec: { min: 10, max: 120 },
  intentId: { min: 1, max: 64 },
  token: { min: 16, max: 128 },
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
  readonly variant: "NLHE";
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly maxSeats: number;
  readonly freeSeats: number;
  readonly minBuyIn: number;
  readonly guestsAllowed: boolean;
}

/** Following an invite link needs no details: the nickname comes with the seat request (RQ-55). */
export type JoinRequest = Record<string, never>;

export interface JoinResponse {
  readonly tableId: string;
  readonly guestToken: string;
}

// ---------------------------------------------------------------- WebSocket

export type ActionKind = "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN";

/** The fixed reaction set (design.md §4.13). Anything else is rejected. */
export const REACTIONS = ["😂", "😮", "🔥", "😡", "👏", "🙏", "💀", "🃏"] as const;
export type Reaction = (typeof REACTIONS)[number];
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

export type ClientMessage =
  | { readonly type: "HELLO"; readonly tableId: string; readonly guestToken: string }
  | { readonly type: "PING"; readonly t: number }
  | { readonly type: "REACT"; readonly emoji: Reaction }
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
  | { readonly type: "ADJUST_STACK"; readonly intentId: string; readonly alias: string; readonly stack: number; readonly reason: string };

export type IntentMessage = Extract<ClientMessage, { intentId: string }>;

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
}

/** The redacted hand as produced by the engine's viewFor (the only source of hand state for clients). */
export interface HandPublicView {
  readonly variant: string;
  readonly street: "PREFLOP" | "FLOP" | "TURN" | "RIVER";
  readonly status: "BETTING" | "POST_HAND" | "CLOSED";
  readonly button: number;
  readonly sbSeat: number;
  readonly bbSeat: number;
  readonly boards: readonly (readonly string[])[];
  readonly currentBet: number;
  readonly potTotal: number;
  readonly pots: readonly { readonly amount: number; readonly eligible: readonly number[] }[];
  readonly toAct: number | null;
  readonly seats: readonly HandSeatView[];
  readonly result: HandResultView | null;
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

export interface TableView {
  readonly protocolVersion: number;
  readonly tableId: string;
  readonly name: string;
  readonly config: {
    readonly variant: "NLHE";
    readonly smallBlind: number;
    readonly bigBlind: number;
    readonly maxSeats: number;
    readonly minBuyIn: number;
    readonly actionTimeoutSec: number;
    readonly betweenHandsSec: number;
    readonly timeBankSec: number;
    readonly timeBankRefillHands: number;
    readonly autoApprove: boolean;
    readonly showHandStrength: boolean;
  };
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
    readonly seat: number | null;
    readonly pendingChips: number;
    readonly request: { readonly seat: number; readonly stack: number } | null;
    readonly handLabel: string | null;
    readonly timeBankSec: number;
  };
  /** Seat requests waiting for approval: only sent to the host. */
  readonly requests: readonly SeatRequestView[];
  readonly paused: boolean;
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
  | { readonly type: "ACK"; readonly intentId: string }
  | { readonly type: "REJECT"; readonly intentId: string; readonly code: ErrorCode; readonly message: string }
  | { readonly type: "ERROR"; readonly code: ErrorCode; readonly message: string }
  | { readonly type: "PONG"; readonly t: number; readonly serverNow: number }
  | { readonly type: "REACTION"; readonly id: string; readonly seat: number; readonly emoji: Reaction }
  | { readonly type: "NOTICE"; readonly text: string; readonly tone: "info" | "warn" }
  | { readonly type: "LEDGER"; readonly ledger: LedgerView };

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

export type LedgerEventKind = "BUY_IN" | "REBUY" | "ADJUSTMENT" | "CASH_OUT" | "JACKPOT_PAID" | "JACKPOT_RETURNED";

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
}

export interface SettlementTransfer {
  readonly from: string;
  readonly fromNickname: string;
  readonly to: string;
  readonly toNickname: string;
  readonly amount: number;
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
}

// ---------------------------------------------------------------- validation

export type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
// Control characters (C0, DEL, C1) are not allowed in names.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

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
  const s = v.trim().replace(/\s+/g, " ");
  if (CONTROL.test(s)) return fail(`${label} contains invalid characters`);
  if ([...s].length < limits.min || [...s].length > limits.max) return fail(`${label} must be ${limits.min}–${limits.max} characters`);
  return { ok: true, value: s };
}

export function parseCreateTable(body: unknown): Parsed<CreateTableRequest> {
  if (!isObj(body)) return fail("body must be an object");
  const extra = onlyKeys(body, ["tableName", "hostNickname", "smallBlind", "bigBlind", "maxSeats", "minBuyIn", "actionTimeoutSec"]);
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
  return { ok: true, value: { tableName: name.value, hostNickname: nick.value, smallBlind, bigBlind, maxSeats, minBuyIn, actionTimeoutSec } };
}

export function parseJoin(body: unknown): Parsed<JoinRequest> {
  if (body !== null && body !== undefined && !isObj(body)) return fail("body must be an object");
  const extra = isObj(body) ? onlyKeys(body, []) : null;
  if (extra) return fail(extra);
  return { ok: true, value: {} };
}

const ACTIONS: readonly ActionKind[] = ["FOLD", "CHECK", "CALL", "BET", "RAISE", "ALL_IN"];

function str(v: unknown, min: number, max: number): v is string {
  return typeof v === "string" && v.length >= min && v.length <= max;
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
      const e = check(["tableId", "guestToken"]);
      if (e) return fail(e);
      if (!str(data.tableId, 1, 64) || !str(data.guestToken, LIMITS.token.min, LIMITS.token.max)) return fail("HELLO needs tableId and guestToken");
      return { ok: true, value: { type: "HELLO", tableId: data.tableId, guestToken: data.guestToken } };
    }
    case "PING": {
      const e = check(["t"]);
      if (e) return fail(e);
      if (typeof data.t !== "number" || !Number.isFinite(data.t)) return fail("PING needs a numeric t");
      return { ok: true, value: { type: "PING", t: data.t } };
    }
    case "REACT": {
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
    case "REBUY": {
      const e = check(["intentId", "amount"]);
      if (e) return fail(e);
      if (!intentOk || !isInt(data.amount, 1, LIMITS.buyIn.max)) return fail("REBUY needs intentId and amount");
      return { ok: true, value: { type: "REBUY", intentId: data.intentId as string, amount: data.amount } };
    }
    case "ADJUST_STACK": {
      const e = check(["intentId", "alias", "stack", "reason"]);
      if (e) return fail(e);
      if (!intentOk || !str(data.alias, 1, 64) || !isInt(data.stack, 0, LIMITS.buyIn.max)) return fail("ADJUST_STACK needs intentId, alias and a whole-number stack");
      const reason = cleanName(data.reason, LIMITS.reason, "Reason");
      if (!reason.ok) return reason;
      return { ok: true, value: { type: "ADJUST_STACK", intentId: data.intentId as string, alias: data.alias, stack: data.stack, reason: reason.value } };
    }
    case "ACTION": {
      const e = check(["intentId", "handNumber", "action", "amount"]);
      if (e) return fail(e);
      if (!intentOk || !isInt(data.handNumber, 1, Number.MAX_SAFE_INTEGER) || !ACTIONS.includes(data.action as ActionKind)) return fail("ACTION needs intentId, handNumber and action");
      if (data.amount !== undefined && !isInt(data.amount, 1, LIMITS.buyIn.max)) return fail("amount must be a positive whole number");
      const base = { type: "ACTION" as const, intentId: data.intentId as string, handNumber: data.handNumber, action: data.action as ActionKind };
      return { ok: true, value: data.amount === undefined ? base : { ...base, amount: data.amount as number } };
    }
    case "START":
    case "SIT_OUT":
    case "SIT_IN":
    case "LEAVE_SEAT":
    case "CANCEL_SEAT_REQUEST":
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
