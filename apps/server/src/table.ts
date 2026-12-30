/**
 * Table Service for one table (architecture.md §1): seats and seat requests, hand lifecycle, timers and time bank,
 * pause and session end, reconnect, fan-out.
 * Server authoritative (INV-1): every hand transition goes through the engine; every client-bound hand state
 * comes from viewFor (INV-3). Frames carry per-session aliases only (security.md §7).
 */
import { diffJson, maskHandLabel } from "@vegas/protocol";
import { clientCommit, deckCommit, deckFor, deckKey, FAIRNESS_VERSION, keyedRng, revealedHand, serverCommit } from "./fairness";
import {
  apply,
  type ActionType,
  BAD_BEAT_QUALIFIERS,
  badBeatShares,
  bestFive,
  describeHand,
  evaluateHand,
  ENABLED_VARIANTS,
  highHandCandidate,
  legalActions,
  madeHandName,
  newHand,
  nextButton,
  pendingInputs,
  proRata,
  qualifiesBadBeat,
  raisePresets,
  shuffle,
  VARIANTS,
  viewFor,
  type Card,
  type DomainEvent,
  type HandInput,
  type HandModifiers,
  type HandState,
  type Rng,
  type RuleErrorCode,
} from "@vegas/engine";
import type { ChatMessage, Cue, ErrorCode, FairnessCommitView, FairnessNextView, FairnessReveal, IntentMessage, LedgerView, LegalView, LogLine, ParticipantView, QuickPhrase, Reaction, SeatRequestView, SeatSlot, ServerMessage, SettingsPatch, SitOutReason, TableView, TableSettings } from "@vegas/protocol";
import { IMMEDIATE_SETTINGS, cuesMs, LIMITS, PACE_TIMES, PROTOCOL_VERSION, nameSkeleton, playsBounty, playsRunItTwice, REACTION_COOLDOWN_MS, RUNOUT_PAUSE_MS, unplayedRule, withPlayedRules, type Pace, type PaceTimes } from "@vegas/protocol";
import { blindsAtLevel, levelAt, type Blinds } from "./blinds";
import { cuesFrom, postHandExtraMs } from "./cues";
import type { Clock, Timers } from "./clock";
import type { EventLog, NewEvent, StoredEvent } from "./eventlog";
import type { Durable } from "./persist/outbox";
import { emptyLedger, foldLedger, ledgerView, rebuildLedger, type LedgerState } from "./ledger";
import { logLines } from "./livelog";
import { newId } from "./tokens";
import { RateLimiter, TokenBucket } from "./ratelimit";
import { paidOf, paymentProblem, withinResultsWindow, type PaymentRow, type SessionResultRow, type SettlementRow } from "./persist/store";

/** Fixed for the table's life. Everything the host can change lives in TableSettings. */
export interface TableConfig {
  readonly maxSeats: number;
  readonly betweenHandsSec: number;
}

export type { TableSettings };

/**
 * Defaults (game-rules.md §3, §15, §16): home-game rules off `[A]`, except show cards (on: harmless and expected) and
 * revealing hands at an all-in (owner, 2026-12-20).
 * Time bank 60 s, +5 s every 10 hands (RQ-31). Jackpot values follow OQ-6's interim defaults.
 */
export const DEFAULT_SETTINGS: TableSettings = {
  autoApprove: false,
  showHandStrength: true,
  chatEnabled: true,
  guestChat: true,
  spectatorChat: false,
  liveLog: false,
  allowRebuys: true,
  approveAddedChips: false,
  variant: "NLHE",
  smallBlind: 1,
  bigBlind: 2,
  ante: 0,
  minBuyIn: 80,
  actionTimeoutSec: 30,
  timeBankSec: 60,
  timeBankRefillHands: 10,
  dealToAway: false,
  runItTwice: false,
  rabbitHunt: false,
  showCards: true,
  revealAllIn: true,
  pace: "NORMAL",
  bounty72: 0,
  bombPotEvery: 0,
  bombPotBB: 5,
  bombPotDoubleBoard: false,
  jackpot: false,
  jackpotDropBB: 1,
  jackpotCapBB: 100,
  badBeatQualifier: "QUAD_EIGHTS",
  jackpotMinDealtIn: 4,
  highHand: false,
  blindLevels: false,
  blindLevelMinutes: 20,
};

/** Run-it-twice votes are asked for this long; no answer counts as no (RQ-18, RQ-45). */
export const RIT_VOTE_SEC = 10;

/** Above this many changes a whole snapshot is about as small as the delta (a new hand, the session ending). */
const MAX_DIFF_OPS = 300;

export interface Connection {
  send(msg: ServerMessage): void;
  /** Closes the connection (after a removal). */
  close?(): void;
}

/** Players' seeds (shuffle phase 2): commits close this long before the deal; a missing seed waits no longer. [A] */
export const FAIRNESS_REVEAL_MS = 2000;

export interface TableDeps {
  readonly rng: Rng;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly log: EventLog;
  readonly logger: (line: string) => void;
  /** Durable storage (ADR 0005). Without it the table lives in memory only (local development, most tests). */
  readonly durable?: Durable;
  /**
   * Verifiable shuffle (docs/verifiable-shuffle.md), off unless FAIRNESS=on: each hand's deck comes from a server
   * seed committed to before the deal. `seed`: 32 bytes from the platform CSPRNG (a fixed source in tests).
   * `revealMs` (tests only): the players' reveal window, FAIRNESS_REVEAL_MS by default.
   */
  readonly fairness?: { readonly seed: () => Buffer; readonly revealMs?: number } | undefined;
  /** Tests only: false plays every hand without its pauses (protocol pace.ts), so a rule can be tested step by step. */
  readonly pacing?: boolean | undefined;
  /**
   * Overrides for tests and the server. The event-log caps (default MAX_EVENTS_PER_TABLE / PARTICIPANT_EVENT_SHARE) and
   * the per-seat/per-participant rate limits (default the constants above); tests set them low, or raise them to reach a
   * cap (e.g. chip-limits) without fighting the rate limits.
   */
  readonly caps?: {
    readonly tableEvents?: number;
    readonly participantEvents?: number;
    readonly rebuysPerMinute?: number;
    readonly rebuysPerHour?: number;
    readonly seatInPerMinute?: number;
    readonly seatInPerHour?: number;
  };
}

/** Settle up after the session ends (P4): stored before they are acknowledged, and a LEDGER frame follows. */
const SETTLEMENT_EVENTS = ["SETTLEMENT_PLANNED", "SETTLEMENT_PAYMENT_RECORDED", "SETTLEMENT_PAYMENT_REVERSED"];
/** Payment actions per player per minute (P4). */
const PAYMENTS_PER_MINUTE = 30;
/** Added-chip requests (rebuys) per seat (owner, 2026-12-28): two a minute and thirty an hour; counted only when the
 * rebuy will write. The hour cap stops a seat dripping rebuys all session to flood the database. */
const REBUYS_PER_MINUTE = 2;
const REBUYS_PER_HOUR = 30;
/**
 * Host/config intents, keyed by the host (owner, 2026-12-28): a token bucket of 20, refilling one every five seconds —
 * a full table's worth of approvals and a few settings changes never hit it, while a sustained flood is held to about
 * 720 an hour. Removing and muting players run on a SEPARATE bucket (MODERATION_INTENTS), so a flood of settings
 * changes can never block moderation. Answering seat requests is not a host intent, so it is never counted here.
 */
const HOST_BUCKET_CAPACITY = 20;
const HOST_BUCKET_REFILL_MS = 5000;
const HOST_CONFIG_INTENTS = new Set(["UPDATE_SETTINGS", "SET_COHOST", "TRANSFER_HOST", "TRIGGER_BOMB_POT", "SHUFFLE_SEATS", "ADJUST_STACK"]);
/** Moderation, on its own bucket so a settings flood never blocks it (owner, 2026-12-28). */
const MODERATION_INTENTS = new Set(["REMOVE_PLAYER", "MUTE"]);
/**
 * The seat changes that write the latest-state row and can be spammed — taking a seat and sitting back in — are limited
 * per participant (owner, 2026-12-28): six a minute and thirty an hour. Leaving a seat and sitting out are NEVER refused
 * (a player must always be able to step away); a redundant one is a no-op that writes nothing, and a real one can only
 * follow a limited SIT_IN or REQUEST_SEAT, so the pair is bounded too.
 */
const SEAT_IN_PER_MINUTE = 6;
const SEAT_IN_PER_HOUR = 30;
const LIMITED_SEAT_INTENTS = new Set(["REQUEST_SEAT", "SIT_IN"]);
/**
 * Events that move chips or end things (decision D2): the table waits for the database to store them before it
 * announces the change, for at most STORE_WAIT_MS. Every other event is queued and never waited for.
 */
const CHIP_EVENTS = new Set(["SEAT_TAKEN", "SEATS_SHUFFLED", "REBUY", "STACK_ADJUSTED", "HAND_CLOSED", "HAND_ENDED", "HAND_VOIDED", "JACKPOT_PAID", "JACKPOT_RETURNED", "SEAT_LEFT", "SESSION_ENDED", "SETTLEMENT_MARKED", ...SETTLEMENT_EVENTS]);
export const STORE_WAIT_MS = 5000;
const SNAPSHOT_VERSION = 1;

/**
 * A participant as stored in a snapshot: everything but connections and rate-limit state. Fields added later are
 * optional: a snapshot stored by an older server lacks them (restore() fills them in).
 */
type ParticipantState = Omit<Participant, "sockets" | "intents" | "chatTokens" | "chatRefilledAt" | "lastReactionAt" | "lastRequestEndAt" | "offlineSince" | "cohostSince" | "seatedSince" | "pendingRebuys" | "events"> &
  Partial<Pick<Participant, "cohostSince" | "seatedSince" | "pendingRebuys">>;

/** The table's live state with any hand in progress left out (stacks as before that hand). Never hidden information. */
export interface TableSnapshotState {
  readonly v: number;
  readonly handNumber: number;
  readonly button: number | null;
  readonly started: boolean;
  readonly paused: boolean;
  readonly pausedAt: number | null;
  /** Absent in snapshots stored before QA-07: a stored pause then counts as the host's. */
  readonly pauseReason?: "HOST" | "RESTART" | "RESTART_HAND_CANCELLED" | null;
  readonly ended: boolean;
  readonly endPending: boolean;
  readonly settings: TableSettings;
  readonly pendingSettings: SettingsPatch | null;
  readonly seats: readonly (string | null)[];
  readonly levelElapsedMs: number;
  readonly level: number;
  readonly bombPotNext: boolean;
  readonly jackpotBalance: number;
  readonly jackpotFrom: readonly (readonly [string, number])[];
  readonly highHand: Table["highHand"];
  readonly counters: { readonly seq: number; readonly chatSeq: number; readonly logSeq: number; readonly reactionSeq: number };
  readonly participants: readonly ParticipantState[];
}

interface SeatRequest {
  readonly seat: number;
  readonly stack: number;
  readonly away: boolean;
}

interface Participant {
  readonly alias: string;
  /** Empty until the player requests a seat (Q5: the nickname is asked in the seat popover). */
  nickname: string;
  /** Changes when the host hands the table over, or the table passes it on (HOST-008, QA-06). */
  isHost: boolean;
  /** When this participant became co-host (the longest-serving co-host is next in line), or null. */
  cohostSince: number | null;
  /** When this participant last took a seat (the longest-seated account is next in line), or null while unseated. */
  seatedSince: number | null;
  /** The seat belongs to a signed-in account (from the start, or linked mid-session, RQ-7). The account id itself
   * lives only in the registry and the participants row, never in events or snapshots (RQ-85 anonymization). */
  account: boolean;
  /** Co-host: every host power except ending the session and appointing co-hosts (HOST-007, RQ-47). */
  isCohost: boolean;
  muted: boolean;
  /** Removed by the host (HOST-006): cashed out after the hand, this tab can no longer connect. */
  removed: boolean;
  /** Chat token bucket (CHAT-003). */
  chatTokens: number;
  chatRefilledAt: number;
  seat: number | null;
  request: SeatRequest | null;
  /** Stack between hands; during a hand the engine state is authoritative. */
  stack: number;
  sittingOut: boolean;
  sitOutAfterHand: boolean;
  /** Why the player is away or going away (E4); null while playing. */
  sitOutReason: SitOutReason | null;
  leaveAfterHand: boolean;
  /**
   * The host removed this player while they were in a live hand. The removal takes effect only when the hand closes
   * (owner, 2026-12-28): until then they keep their seat, their cards and their normal action timer, and may act and
   * reconnect — a host must not be able to end another player's hand. `removeAfterHandBy` is the remover's name, kept
   * for the PLAYER_REMOVED record that is written when the removal actually lands.
   */
  removeAfterHand: boolean;
  removeAfterHandBy: string | null;
  needsBigBlind: boolean;
  consecutiveTimeouts: number;
  /** Rebuys requested during a hand, added when it closes (RQ-44). */
  pendingChips: number;
  /** Host stack adjustments asked for during a hand this player is in: applied when it closes (E32). */
  pendingAdjust: { delta: number; reason: string; byNickname: string } | null;
  /** Chips asked for while "Approve added chips" is on, waiting for the host or a co-host. */
  chipRequest: number | null;
  /** Each rebuy queued during the hand, added one by one when it closes, so the ledger counts each (QA-10). */
  pendingRebuys: { amount: number; by: string | null }[];
  /** Seconds left in this player's time bank. */
  timeBank: number;
  handsSinceRefill: number;
  /** Stored events attributed to this participant's intents (PARTICIPANT_EVENT_SHARE). Runtime-only; resets on restart. */
  events: number;
  lastReactionAt: number;
  /** When the last connection closed (null while connected): others see "disconnected" after a short grace (QA-03). */
  offlineSince: number | null;
  /** When this participant last cancelled a seat request or had one declined: the next waits SEAT_REQUEST_COOLDOWN_MS. */
  lastRequestEndAt: number;
  readonly sockets: Set<Connection>;
  readonly intents: Map<string, ServerMessage>;
}

const MAX_REMEMBERED_INTENTS = 200;
/** A session nobody has been connected to for this long ends on its own (owner, 2026-12-09; SEC-12). */
/** Once database writes have been failing this long, no new hand is dealt until they work again (owner, 2026-12-29).
 *  The hand in progress still finishes; play never waits for the queue mid-hand (INV-13). */
export const DB_STALL_MS = 30_000;
/** How often to re-check the database while the next hand is held back for it. */
export const DB_RECHECK_MS = 5_000;
export const IDLE_END_MS = 2 * 60 * 60_000;
/** A session that has played no hand for this long ends on its own (owner, 2026-12-26). Reset when a hand starts. */
export const NO_HAND_END_MS = 2 * 60 * 60_000;
/** A session with nobody in a seat for this long ends on its own (owner, 2026-12-26). A seat held by a disconnected
 * player still counts as seated, so this is separate from the nobody-connected rule above. */
export const NO_SEAT_END_MS = 60 * 60_000;
/** The weakest high hand announced at the table: a full house (owner, 2026-12-09; QA-08). */
const HIGH_HAND_ANNOUNCE_MIN = evaluateHand(["2c", "2d", "2h", "3c", "3d"]);
/** How long a dropped connection may be gone before other players see "disconnected" (QA-03). */
export const OFFLINE_GRACE_MS = 5000;
/** A host disconnected this long hands the table to the next in line (owner, 2026-12-09; QA-06). */
export const HOST_AWAY_MS = 5 * 60_000;
/** Abuse limits (SEC-02, security audit 2026-12-09). */
export const MAX_SOCKETS_PER_PARTICIPANT = 3;
export const MAX_PARTICIPANTS_PER_TABLE = 40;
export const SEAT_REQUEST_COOLDOWN_MS = 10_000;
/** Chat: a burst of CHAT_BURST messages, then one every CHAT_REFILL_MS (CHAT-003). */
export const CHAT_BURST = 5;
export const CHAT_REFILL_MS = 2000;
/** Chat lines kept and replayed to a joining socket; older lines fall off (bounds the per-socket replay). */
export const CHAT_KEEP = 100;
const LOG_KEEP = 400;
/** Reactions arriving up to this much early still count (network jitter against the client's own cooldown). */
const REACTION_GRACE_MS = 300;
/** Events that change the ledger: a LEDGER frame follows the next broadcast. */
const LEDGER_EVENTS = new Set(["SEAT_TAKEN", "SEATS_SHUFFLED", "REBUY", "STACK_ADJUSTED", "HAND_CLOSED", "JACKPOT_DROP", "JACKPOT_PAID", "JACKPOT_RETURNED", "SEAT_LEFT", "SESSION_ENDED", "SEAT_REQUESTED", "BOUNTY_PAID", "BLINDS_UP", "HIGH_HAND_SET", "SETTLEMENT_MARKED", ...SETTLEMENT_EVENTS]);
export const TIMEOUTS_BEFORE_SIT_OUT = 2;
export const TIME_BANK_TOPUP_SEC = 5;

/**
 * Event-log size limits (owner, 2026-12-27). The table ends gracefully when its stored events reach
 * MAX_EVENTS_PER_TABLE: the current hand finishes and the results save first, a session is never cut mid-hand. A
 * single participant's at-will events (rebuys, seat requests, settings and host controls) are capped at
 * PARTICIPANT_EVENT_SHARE, so one spammer is limited instead of ending the game for everyone; hand actions are never
 * refused, so they always finish the hand. Both are overridable per table through TableDeps.caps (tests set them low).
 */
export const MAX_EVENTS_PER_TABLE = 100_000;
export const PARTICIPANT_EVENT_SHARE = 10_000;
/** Intents refused once a participant reaches their share: optional only, never a hand action, and never moderation
 * (removing or muting must always work, even at a full table; owner, 2026-12-28). */
const OPTIONAL_WHEN_FULL = new Set<string>(["REBUY", "REQUEST_SEAT", ...HOST_CONFIG_INTENTS]);

/** One engine step. Every hand is paced (game-rules.md §10.4): the engine holds on each moment, the table times it. */
const step = (state: HandState, input: HandInput) => apply(state, input, { paced: true });

type Outcome = { ok: true } | { ok: false; code: ErrorCode; message: string };
const ok: Outcome = { ok: true };
const no = (code: ErrorCode, message: string): Outcome => ({ ok: false, code, message });

const ENGINE_TO_WIRE: Record<RuleErrorCode, ErrorCode> = {
  NOT_YOUR_TURN: "NOT_YOUR_TURN",
  ILLEGAL_ACTION: "ILLEGAL_ACTION",
  BAD_AMOUNT: "BAD_AMOUNT",
  BAD_CARD: "ILLEGAL_ACTION",
  HAND_COMPLETE: "STALE_HAND",
  HAND_IN_PROGRESS: "HAND_IN_PROGRESS",
  UNKNOWN_SEAT: "NOT_SEATED",
  NOT_OFFERED: "ILLEGAL_ACTION",
  ALREADY_DONE: "NO_CHANGE",
};

export class Table {
  readonly participants = new Map<string, Participant>();
  readonly settings: { -readonly [K in keyof TableSettings]: TableSettings[K] };
  private readonly seats: (string | null)[];
  private hand: HandState | null = null;
  /**
   * Who was dealt into the current hand: alias → seat. Private cards (hole cards, discards) and hand inputs go by
   * this, never by the seat a participant holds now (SEC-01): a closed hand stays here while the game is paused, and
   * someone else may take that seat number by then.
   */
  private dealt = new Map<string, number>();
  private handNumber = 0;
  /** Snapshot deltas (D6): per connection, the last table view sent and its seq. A copy, so later changes can't hide. */
  private readonly sentViews = new WeakMap<Connection, { seq: number; view: TableView }>();
  /** How many ledger timeline entries each connection has received, so later ones are sent as deltas (owner, 2026-12-28). */
  private readonly sentLedger = new WeakMap<Connection, number>();
  /** Connections that asked for ledger deltas in HELLO; the rest always get the whole ledger. */
  private readonly ledgerDeltaConns = new WeakSet<Connection>();
  /** The hand in play's commitments (verifiable shuffle on). */
  private fairness: FairnessCommitView | null = null;
  /** A hand of this session was dealt without the verifiable shuffle (FAIRNESS was off then), so it can't be checked. */
  private uncheckableHand = false;
  /**
   * Shuffle phase 2 (verifiable-shuffle.md §7): the next hand's server seed, committed to before any player seed, and
   * the players' commits and reveals for it. Reveals stay here (and then in a restricted event) until the session ends.
   */
  private nextFair: { hand: number; seed: Buffer; serverCommit: string; commits: Map<string, string>; reveals: Map<string, Buffer>; closedAt: number | null } | null = null;
  private closeCommitsTimer: unknown = null;
  private revealWaitTimer: unknown = null;
  private button: number | null = null;
  private started = false;
  private paused = false;
  private pausePending = false;
  /** Server time the pause took effect (null while not paused), so every client can show "paused 2:14 ago". */
  private pausedAt: number | null = null;
  /** Why the game is paused (QA-07). */
  private pauseReason: "HOST" | "RESTART" | "RESTART_HAND_CANCELLED" | null = null;
  private ended = false;
  private endPending = false;
  /** Events this process has stored for the table, against maxTableEvents (owner, 2026-12-27). */
  private storedEvents = 0;
  private readonly maxTableEvents: number;
  private readonly participantShare: number;
  /** Participants already told about (so the host log line fires once each when a share is reached). */
  private readonly shareWarned = new Set<string>();
  private turnDeadline: number | null = null;
  private turnTimer: unknown = null;
  /** The acting player's normal timer ran out and their time bank is running. */
  private turnUsesBank = false;
  private bankStartedAt = 0;
  private nextHandTimer: unknown = null;
  private nextHandAt: number | null = null;
  private seq = 0;
  /** The seq of the last snapshot broadcast (tests wait for clients to reach it). */
  get broadcastSeq(): number {
    return this.seq;
  }
  /** Cues for the next broadcast only (the change that is about to be shown). */
  private pendingCues: Cue[] = [];
  private reactionSeq = 0;
  private readonly sessionStream: string;
  /** Session ledger, folded from every recorded event (a projection of the log, LEDG-007). */
  private readonly ledger: LedgerState = emptyLedger();
  private ledgerDirty = true;
  /** Chat and system notices: live state only, never logged, cleared at session end (CHAT-004). */
  private chat: ChatMessage[] = [];
  private chatSeq = 0;
  /** Game settings saved during a hand: applied when the next hand starts. */
  private pendingSettings: SettingsPatch | null = null;
  /** Rising blind levels: play time counted so far (paused time does not count) and since when it is running. */
  private levelElapsedMs = 0;
  private levelRunningSince: number | null = null;
  private level = 0;
  private bombPotNext = false;
  private ritDeadline: number | null = null;
  private discardDeadline: number | null = null;
  /** Session bad beat jackpot: chips held for players and whose drops they were (LEDG-006). */
  private jackpotBalance = 0;
  private readonly jackpotFrom = new Map<string, number>();
  private jackpotPayout: { alias: string; amount: number }[] | null = null;
  /** The jackpot paid on the hand just played, shown to everyone until the next hand starts (H9). */
  private jackpotHit: TableView["jackpotHit"] = null;
  private highHand: { nickname: string; handName: string; cards: string[]; handNumber: number; value: number } | null = null;
  /** Live log lines from public events (sent only while the setting is on). */
  private logBuffer: LogLine[] = [];
  private logSeq = 0;
  /** What a hand in progress changed that a snapshot must leave out (the hand is voided on restore). */
  private preHand: { button: number | null; bombPotNext: boolean; jackpotBalance: number; jackpotFrom: [string, number][]; highHand: Table["highHand"]; needsBigBlind: string[] } | null = null;
  // Durable writes (ADR 0005): this tick's events, whether the session changed (a snapshot is due), and chip events.
  private unsaved: StoredEvent[] = [];
  /** P4 rows that go with this tick's settle-up events (projections, written in the same batch). */
  private unsavedRows: { results: SessionResultRow[]; settlements: SettlementRow[]; payments: PaymentRow[] } = { results: [], settlements: [], payments: [] };
  private readonly paymentLimiter: RateLimiter;
  private readonly rebuyMinute: RateLimiter;
  private readonly rebuyHour: RateLimiter;
  private readonly hostConfigBucket: TokenBucket;
  private readonly moderationBucket: TokenBucket;
  private readonly seatInMinute: RateLimiter;
  private readonly seatInHour: RateLimiter;
  private persistQueued = false;
  private snapshotDue = false;
  private chipsDue = false;
  private endSaved = false;
  /** When database writes were first seen failing (this table's clock), else null; drives DB_STALL_MS (owner, 2026-12-29). */
  private dbUnhealthySince: number | null = null;
  /** Re-check timer while the next hand is held back for the database, else null. */
  private dbStallTimer: unknown = null;
  private dbStallAnnounced = false;
  private holds = 0;
  private holdWaiters: (() => void)[] = [];
  private deferredBroadcast = false;
  /**
   * The table's timers (BUG-1): every one it sets is tracked, dispose() clears them all, and a disposed table sets no
   * new ones. A retired server's tables belong to the next server; a timer left behind could deal a hand there.
   */
  private readonly timers: Timers;
  private readonly liveTimers = new Set<unknown>();
  private disposed = false;

  constructor(
    readonly id: string,
    readonly name: string,
    readonly config: TableConfig,
    private readonly deps: TableDeps,
    settings: Partial<TableSettings> = {},
    /** Rebuilding a table after a restart (restore()): its events are already in the log. */
    restoring = false,
  ) {
    this.timers = {
      setTimeout: (fn, ms) => {
        if (this.disposed) return null;
        const handle = deps.timers.setTimeout(() => {
          this.liveTimers.delete(handle);
          fn();
        }, ms);
        this.liveTimers.add(handle);
        return handle;
      },
      clearTimeout: (handle) => {
        this.liveTimers.delete(handle);
        deps.timers.clearTimeout(handle);
      },
    };
    this.paymentLimiter = new RateLimiter(PAYMENTS_PER_MINUTE, 60_000, deps.clock);
    this.rebuyMinute = new RateLimiter(deps.caps?.rebuysPerMinute ?? REBUYS_PER_MINUTE, 60_000, deps.clock);
    this.rebuyHour = new RateLimiter(deps.caps?.rebuysPerHour ?? REBUYS_PER_HOUR, 3_600_000, deps.clock);
    this.hostConfigBucket = new TokenBucket(HOST_BUCKET_CAPACITY, HOST_BUCKET_REFILL_MS, deps.clock);
    this.moderationBucket = new TokenBucket(HOST_BUCKET_CAPACITY, HOST_BUCKET_REFILL_MS, deps.clock);
    this.seatInMinute = new RateLimiter(deps.caps?.seatInPerMinute ?? SEAT_IN_PER_MINUTE, 60_000, deps.clock);
    this.seatInHour = new RateLimiter(deps.caps?.seatInPerHour ?? SEAT_IN_PER_HOUR, 3_600_000, deps.clock);
    this.maxTableEvents = deps.caps?.tableEvents ?? MAX_EVENTS_PER_TABLE;
    this.participantShare = deps.caps?.participantEvents ?? PARTICIPANT_EVENT_SHARE;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    if (!ENABLED_VARIANTS.includes(this.settings.variant)) this.settings.variant = "NLHE";
    this.seats = new Array<string | null>(config.maxSeats).fill(null);
    this.sessionStream = `${id}:session`;
    if (!restoring) {
      this.record(this.sessionStream, [{ type: "SESSION_STARTED", visibility: "PUBLIC", payload: { tableId: id, name, config: { ...config, variant: "NLHE" }, settings: { ...this.settings } } }]);
      // The no-hand clock runs from creation (owner, 2026-12-26), so a never-used table does not stay open forever.
      this.resetNoHandEnd();
    }
  }

  // ------------------------------------------------------------ participants and connections

  addParticipant(nickname: string, isHost: boolean, account = false): string {
    const alias = newId("sp");
    this.participants.set(alias, {
      alias,
      nickname,
      isHost,
      account,
      isCohost: false,
      muted: false,
      removed: false,
      chatTokens: CHAT_BURST,
      chatRefilledAt: this.deps.clock.now(),
      seat: null,
      request: null,
      stack: 0,
      sittingOut: false,
      sitOutAfterHand: false,
      sitOutReason: null,
      leaveAfterHand: false,
      removeAfterHand: false,
      removeAfterHandBy: null,
      needsBigBlind: false,
      consecutiveTimeouts: 0,
      pendingChips: 0,
      pendingAdjust: null,
      chipRequest: null,
      pendingRebuys: [],
      timeBank: this.settings.timeBankSec,
      handsSinceRefill: 0,
      events: 0,
      lastReactionAt: Number.NEGATIVE_INFINITY,
      offlineSince: null,
      cohostSince: null,
      seatedSince: null,
      lastRequestEndAt: Number.NEGATIVE_INFINITY,
      sockets: new Set(),
      intents: new Map(),
    });
    this.record(this.sessionStream, [{ type: "PLAYER_JOINED", visibility: "PUBLIC", payload: { alias, isHost } }]);
    this.armIdleEnd(); // a table nobody ever opens ends too
    this.broadcast();
    return alias;
  }

  /** Taken if it looks like someone else's name: case, accents and look-alike letters fold together (SEC-06). */
  nicknameTaken(nickname: string, except?: string): boolean {
    const n = nameSkeleton(nickname);
    return [...this.participants.values()].some((p) => p.alias !== except && p.nickname !== "" && nameSkeleton(p.nickname) === n);
  }

  get hostNickname(): string {
    return [...this.participants.values()].find((p) => p.isHost)?.nickname ?? "";
  }

  /** Host or co-host (and not removed). */
  canManage(alias: string): boolean {
    const p = this.participants.get(alias);
    return Boolean(p && !p.removed && manages(p));
  }

  get isEnded(): boolean {
    return this.ended;
  }

  /** Events this process holds in memory for the table — for the open-table memory budget (owner, 2026-12-28). */
  get eventCount(): number {
    return this.storedEvents;
  }

  /** The session will end once the current hand finishes (a cap or a control close is pending). */
  get isEnding(): boolean {
    return this.endPending;
  }

  /** Any participant has a live socket: an on-demand ended session with viewers is kept in memory (ADR 0005). */
  get anyConnected(): boolean {
    for (const p of this.participants.values()) if (p.sockets.size > 0) return true;
    return false;
  }

  /** Participants who weren't removed. */
  get participantCount(): number {
    let n = 0;
    for (const p of this.participants.values()) if (!p.removed) n++;
    return n;
  }

  get freeSeats(): number {
    return this.seats.filter((s) => s === null).length;
  }

  connect(alias: string, conn: Connection, ledgerDeltas = false): void {
    const p = this.participants.get(alias);
    if (!p) return;
    // Only a connection that said so in HELLO is sent ledger deltas; every other one gets the whole ledger each time.
    if (ledgerDeltas) this.ledgerDeltaConns.add(conn);
    if (p.removed) {
      conn.send({ type: "ERROR", code: "REMOVED", message: "The host removed you from this table." });
      conn.close?.();
      return;
    }
    if (p.sockets.size >= MAX_SOCKETS_PER_PARTICIPANT) {
      // One person, a few tabs or devices at most (SEC-02): each socket gets every snapshot.
      conn.send({ type: "ERROR", code: "TOO_MANY_CONNECTIONS", message: "This table is open in too many tabs." });
      conn.close?.();
      return;
    }
    p.sockets.add(conn);
    this.cancelIdleEnd();
    p.offlineSince = null;
    if (p.isHost) this.clearHostAwayTimer();
    conn.send({ type: "WELCOME", you: { alias, nickname: p.nickname, isHost: p.isHost } });
    this.sendLedgerTo(conn, ledgerView(this.ledger));
    conn.send({ type: "CHAT", messages: [...this.chat], replace: true });
    if (this.settings.liveLog) conn.send({ type: "LOG", lines: [...this.logBuffer], replace: true });
    this.broadcast();
  }

  disconnect(alias: string, conn: Connection): void {
    const p = this.participants.get(alias);
    if (!p) return;
    p.sockets.delete(conn);
    if (p.sockets.size === 0) {
      p.offlineSince = this.deps.clock.now();
      if (p.isHost) this.armHostAway(p);
      // A phone switching networks is back within seconds: only then do others see "disconnected".
      this.timers.setTimeout(() => this.broadcast(), OFFLINE_GRACE_MS);
    }
    this.armIdleEnd();
    this.broadcast();
  }

  /** Connected, or dropped less than OFFLINE_GRACE_MS ago. */
  private online(p: Participant): boolean {
    return p.sockets.size > 0 || (p.offlineSince !== null && this.deps.clock.now() - p.offlineSince < OFFLINE_GRACE_MS);
  }

  private idleTimer: unknown = null;

  /**
   * Ends a session nobody has been connected to for IDLE_END_MS (owner, 2026-12-09; SEC-12): results and the settle-up
   * are saved as usual. Any connection cancels it.
   */
  private armIdleEnd(): void {
    if (this.ended || this.idleTimer !== null) return;
    for (const q of this.participants.values()) if (q.sockets.size > 0) return;
    this.idleTimer = this.timers.setTimeout(() => {
      this.idleTimer = null;
      if (this.ended || [...this.participants.values()].some((q) => q.sockets.size > 0)) return;
      this.system("The session ended after 2 hours with nobody at the table. The results are saved.");
      if (this.handRunning()) this.endPending = true;
      else this.finishSession();
      this.broadcast();
    }, IDLE_END_MS);
  }

  private cancelIdleEnd(): void {
    if (this.idleTimer !== null) this.timers.clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private noHandTimer: unknown = null;
  private noSeatTimer: unknown = null;

  /** True while at least one seat is taken (a seat held by a disconnected player still counts). */
  private seatsTaken(): boolean {
    return this.seats.some((s) => s !== null);
  }

  /**
   * A session that plays no hand for NO_HAND_END_MS ends on its own (owner, 2026-12-26): results are saved as usual.
   * The clock runs from the table's creation and is reset at every hand, so a never-used table does not stay open
   * forever even while someone is connected.
   */
  private resetNoHandEnd(): void {
    if (this.noHandTimer !== null) this.timers.clearTimeout(this.noHandTimer);
    this.noHandTimer = null;
    if (this.ended) return;
    this.noHandTimer = this.timers.setTimeout(() => {
      this.noHandTimer = null;
      if (this.ended || this.handRunning()) return;
      this.system("The session ended after 2 hours without a hand. The results are saved.");
      this.finishSession();
      this.broadcast();
    }, NO_HAND_END_MS);
  }

  /**
   * A session with nobody in a seat for NO_SEAT_END_MS ends on its own (owner, 2026-12-26). Armed when the last seat
   * empties; cancelled when someone takes a seat. A seat held by a disconnected player still counts as taken, so this
   * is separate from the nobody-connected rule (SEC-12).
   */
  private refreshNoSeatEnd(): void {
    if (this.seatsTaken()) {
      if (this.noSeatTimer !== null) this.timers.clearTimeout(this.noSeatTimer);
      this.noSeatTimer = null;
      return;
    }
    if (this.ended || this.noSeatTimer !== null) return;
    this.noSeatTimer = this.timers.setTimeout(() => {
      this.noSeatTimer = null;
      if (this.ended || this.seatsTaken()) return;
      this.system("The session ended after 1 hour with nobody in a seat. The results are saved.");
      this.finishSession();
      this.broadcast();
    }, NO_SEAT_END_MS);
  }

  private cancelLifetimeTimers(): void {
    if (this.noHandTimer !== null) this.timers.clearTimeout(this.noHandTimer);
    if (this.noSeatTimer !== null) this.timers.clearTimeout(this.noSeatTimer);
    this.noHandTimer = null;
    this.noSeatTimer = null;
  }

  // ------------------------------------------------------------ intents

  /** Handles one client intent; replies ACK or REJECT. Same intentId → same reply, applied once (security.md §7). */
  handle(alias: string, msg: IntentMessage): ServerMessage {
    const p = this.participants.get(alias);
    if (!p) return { type: "REJECT", intentId: msg.intentId, code: "UNAUTHENTICATED", message: "Unknown player." };
    const seen = p.intents.get(msg.intentId);
    if (seen) return seen;
    const seqBefore = this.seq;
    const evBefore = this.storedEvents;
    const outcome = this.dispatch(p, msg);
    // Attribute the events this intent stored to the participant, for PARTICIPANT_EVENT_SHARE (owner, 2026-12-27).
    p.events += this.storedEvents - evBefore;
    const reply: ServerMessage = outcome.ok
      ? { type: "ACK", intentId: msg.intentId }
      : { type: "REJECT", intentId: msg.intentId, code: outcome.code, message: outcome.message };
    p.intents.set(msg.intentId, reply);
    if (p.intents.size > MAX_REMEMBERED_INTENTS) p.intents.delete(p.intents.keys().next().value!);
    if (outcome.ok && this.seq === seqBefore) this.broadcast();
    // Event-log cap: over budget and between hands, end the session now; a running hand ends in closeAndContinue.
    if (!this.ended && this.storedEvents >= this.maxTableEvents && !this.handRunning()) {
      this.finishSession();
      this.broadcast();
    }
    return reply;
  }

  /**
   * A guest signed in and confirmed (RQ-7, security.md §4.4): from now on this session's seat, buy-ins, ledger rows
   * and hands belong to the account. Recorded as GUEST_LINKED_ACCOUNT (the alias only), so the log still explains it.
   */
  linkAccount(alias: string): Outcome {
    const p = this.participants.get(alias);
    if (!p || p.removed) return { ok: false, code: "UNAUTHENTICATED", message: "Unknown player." };
    if (p.account) return { ok: false, code: "ALREADY_LINKED", message: "This seat already belongs to an account." };
    p.account = true;
    this.record(this.sessionStream, [{ type: "GUEST_LINKED_ACCOUNT", visibility: "PUBLIC", payload: { alias } }]);
    this.broadcast();
    return { ok: true };
  }

  private dispatch(p: Participant, msg: IntentMessage): Outcome {
    // Past their share, a participant's optional intents are refused; hand actions never are (owner, 2026-12-27).
    if (OPTIONAL_WHEN_FULL.has(msg.type) && p.events >= this.participantShare) {
      if (!this.shareWarned.has(p.alias)) {
        this.shareWarned.add(p.alias);
        this.system(`${p.nickname || "A player"} reached this table's limit for rebuys, seat changes and settings.`);
      }
      return no("RATE_LIMITED", "You've reached this table's limit for rebuys, seat changes and settings. You can still finish the hand.");
    }
    if (HOST_CONFIG_INTENTS.has(msg.type) && !this.hostConfigBucket.take(p.alias)) return no("RATE_LIMITED", "Slow down a little and try again.");
    // Moderation has its own bucket, so a flood of settings changes can never block removing or muting (owner, 2026-12-28).
    if (MODERATION_INTENTS.has(msg.type) && !this.moderationBucket.take(p.alias)) return no("RATE_LIMITED", "Slow down a little and try again.");
    // Only taking a seat and sitting back in are limited (each writes the latest-state row and can be spammed); leaving a
    // seat and sitting out are never refused. Minute first, so a minute-refused attempt doesn't also spend the hour's
    // budget. A host moving someone away goes through MARK_AWAY, and approving a request through ANSWER_SEAT_REQUEST.
    if (LIMITED_SEAT_INTENTS.has(msg.type) && !(this.seatInMinute.take(p.alias) && this.seatInHour.take(p.alias))) return no("RATE_LIMITED", "Slow down a little and try again.");
    switch (msg.type) {
      case "REQUEST_SEAT":
        return this.requestSeat(p, msg.seat, msg.nickname, msg.stack, msg.away);
      case "CANCEL_SEAT_REQUEST":
        return this.cancelRequest(p);
      case "ANSWER_SEAT_REQUEST":
        return this.answerRequest(p, msg.alias, msg.accept, msg.stack, msg.autoApprove);
      case "ANSWER_CHIPS_REQUEST":
        return this.answerChips(p, msg.alias, msg.accept);
      case "SHUFFLE_SEATS":
        return this.shuffleSeats(p);
      case "START":
        return this.start(p);
      case "PAUSE":
        return this.pause(p);
      case "RESUME":
        return this.resume(p);
      case "END_SESSION":
        return this.endSession(p);
      case "ACTION":
        return this.act(p, msg.handNumber, msg.action, msg.amount);
      case "SIT_OUT":
        return this.sitOut(p);
      case "MARK_AWAY":
        return this.markAway(p, msg.alias);
      case "RECORD_PAYMENT":
        return this.recordPayment(p, msg.settlementId, msg.amount, false);
      case "REVERSE_PAYMENT":
        return this.reversePayment(p, msg.paymentId, false);
      case "SIT_IN":
        return this.sitIn(p);
      case "LEAVE_SEAT":
        return this.leaveSeat(p);
      case "REBUY":
        return this.rebuy(p, msg.amount);
      case "ADJUST_STACK":
        return this.adjustStack(p, msg.alias, msg.stack, msg.reason);
      case "SET_COHOST":
        return this.setCohost(p, msg.alias, msg.on);
      case "TRANSFER_HOST":
        return this.transferHost(p, msg.alias);
      case "REMOVE_PLAYER":
        return this.removePlayer(p, msg.alias);
      case "MUTE":
        return this.mute(p, msg.alias, msg.on);
      case "CHAT":
        return this.sendChat(p, msg.text);
      case "UPDATE_SETTINGS":
        return this.updateSettings(p, msg.settings);
      case "RIT_VOTE":
        return this.handInput(p, msg.handNumber, (seat) => ({ type: "RIT_VOTE", seat, vote: msg.vote }));
      case "SHOW_CARDS":
        return this.handInput(p, msg.handNumber, (seat) => ({ type: "SHOW_CARDS", seat, cards: msg.cards as Card[] }));
      case "RABBIT_HUNT":
        return this.handInput(p, msg.handNumber, (seat) => ({ type: "RABBIT_HUNT", seat }));
      case "TRIGGER_BOMB_POT":
        return this.triggerBombPot(p, msg.on);
      case "DISCARD":
        return this.handInput(p, msg.handNumber, (seat) => ({ type: "DISCARD", seat, card: msg.card as Card }));
    }
  }

  private inLiveHand(p: Participant): boolean {
    if (!this.hand || this.hand.status === "CLOSED") return false;
    return this.dealtSeat(p) !== null;
  }

  /** The seat this participant was dealt into in the current hand, or null if they weren't dealt in (SEC-01). */
  private dealtSeat(p: Participant): number | null {
    if (!this.hand) return null;
    const seat = this.dealt.get(p.alias);
    return seat !== undefined && this.hand.seats.some((s) => s.seat === seat) ? seat : null;
  }

  private handRunning(): boolean {
    return this.hand !== null && this.hand.status !== "CLOSED";
  }

  // ------------------------------------------------------------ seats and seat requests

  private requestSeat(p: Participant, seat: number, nickname: string, stack: number, away: boolean): Outcome {
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    if (p.seat !== null) return no("ALREADY_SEATED", "You already have a seat.");
    if (p.request) return no("REQUEST_PENDING", "You already asked for a seat. Cancel it to pick another.");
    if (seat < 1 || seat > this.config.maxSeats) return no("VALIDATION", "That seat does not exist.");
    const askedByOther = [...this.participants.values()].some((q) => q.request?.seat === seat);
    if (this.seats[seat - 1] !== null || askedByOther) return no("SEAT_TAKEN", "Someone already has or asked for that seat.");
    if (stack < this.settings.minBuyIn) return no("BUY_IN_TOO_SMALL", `Bring at least ${this.settings.minBuyIn}.`);
    const limit = this.chipLimit(p, stack, 0);
    if (limit) return limit;
    if (this.nicknameTaken(nickname, p.alias)) return no("NICKNAME_TAKEN", "Someone at this table already uses that nickname.");
    if (!p.isHost && this.deps.clock.now() - p.lastRequestEndAt < SEAT_REQUEST_COOLDOWN_MS) return no("RATE_LIMITED", "Wait a few seconds before asking for a seat again.");
    p.nickname = nickname;
    if (p.isHost || this.settings.autoApprove) {
      this.seatPlayer(p, seat, stack, away, p.isHost ? "HOST" : "AUTO");
      return ok;
    }
    // Kept in memory until the host answers (SEC-02): a request cancelled by the player never reaches the
    // append-only log. A restart drops waiting requests; the player asks again.
    p.request = { seat, stack, away };
    return ok;
  }

  /** The request goes into the log when the host or co-host answers it (or auto-approve seats it). */
  private recordRequest(p: Participant, req: SeatRequest): void {
    this.record(this.sessionStream, [{ type: "SEAT_REQUESTED", visibility: "PUBLIC", payload: { alias: p.alias, nickname: p.nickname, seat: req.seat, stack: req.stack } }]);
  }

  private cancelRequest(p: Participant): Outcome {
    if (!p.request) return no("NO_REQUEST", "There is no seat request to cancel.");
    p.request = null;
    p.lastRequestEndAt = this.deps.clock.now();
    return ok;
  }

  private answerRequest(host: Participant, alias: string, accept: boolean, stack: number | undefined, autoApprove: boolean | undefined): Outcome {
    if (!manages(host)) return no("NOT_HOST", "Only the host or a co-host can answer seat requests.");
    const target = this.participants.get(alias);
    if (!target?.request) return no("NO_REQUEST", "That request is no longer waiting.");
    if (stack !== undefined && stack < this.settings.minBuyIn) return no("BUY_IN_TOO_SMALL", `The stack must be at least ${this.settings.minBuyIn}.`);
    if (accept) {
      const limit = this.chipLimit(target, stack ?? target.request.stack, 0);
      if (limit) return limit;
    }
    const req = target.request;
    target.request = null;
    this.recordRequest(target, req);
    if (accept) {
      this.seatPlayer(target, req.seat, stack ?? req.stack, req.away, "HOST");
    } else {
      target.lastRequestEndAt = this.deps.clock.now();
      this.record(this.sessionStream, [{ type: "SEAT_REQUEST_REJECTED", visibility: "PUBLIC", payload: { alias } }]);
      this.notify(target, "The host declined your seat request.", "warn");
    }
    if (autoApprove === true) this.setAutoApprove(true);
    return ok;
  }

  /** Turns auto-approve on and seats everyone still waiting. */
  setAutoApprove(on: boolean): void {
    this.settings.autoApprove = on;
    this.record(this.sessionStream, [{ type: "SETTINGS_CHANGED", visibility: "PUBLIC", payload: { autoApprove: on } }]);
    this.seatWaiting();
  }

  private seatWaiting(): void {
    if (!this.settings.autoApprove) return;
    for (const q of this.participants.values()) {
      if (q.request) {
        const r = q.request;
        q.request = null;
        this.recordRequest(q, r);
        this.seatPlayer(q, r.seat, r.stack, r.away, "AUTO");
      }
    }
  }

  private seatPlayer(p: Participant, seat: number, stack: number, away: boolean, approvedBy: "HOST" | "AUTO"): void {
    this.seats[seat - 1] = p.alias;
    Object.assign(p, { seat, stack, sittingOut: away, sitOutReason: away ? "self" : null, sitOutAfterHand: false, leaveAfterHand: false, removeAfterHand: false, removeAfterHandBy: null, consecutiveTimeouts: 0, request: null, seatedSince: this.deps.clock.now() });
    p.needsBigBlind = this.started && this.handNumber > 0;
    this.record(this.sessionStream, [{ type: "SEAT_TAKEN", visibility: "PUBLIC", payload: { alias: p.alias, nickname: p.nickname, seat, buyIn: stack, away, approvedBy } }]);
    this.maybeResume();
  }

  /** Host only, before the game starts: re-seats the seated players at random among their seats (server CSPRNG). */
  private shuffleSeats(p: Participant): Outcome {
    if (!manages(p)) return no("NOT_HOST", "Only the host or a co-host can shuffle seats.");
    if (this.started || this.handRunning()) return no("GAME_STARTED", "Seats can only be shuffled before the game starts.");
    const taken = this.seats.map((a, i) => (a ? i + 1 : 0)).filter((s) => s > 0);
    if (taken.length < 2) return no("NOT_ENOUGH_PLAYERS", "Seat at least two players first.");
    const players = taken.map((s) => this.seats[s - 1]!);
    const order = shuffle(this.deps.rng, players);
    taken.forEach((s, i) => {
      this.seats[s - 1] = order[i]!;
      this.participants.get(order[i]!)!.seat = s;
    });
    this.record(this.sessionStream, [{ type: "SEATS_SHUFFLED", visibility: "PUBLIC", payload: { seats: taken.map((s) => ({ seat: s, alias: this.seats[s - 1] })) } }]);
    return ok;
  }

  // ------------------------------------------------------------ host: start, pause, end

  private start(p: Participant): Outcome {
    if (!manages(p)) return no("NOT_HOST", "Only the host or a co-host can start the game.");
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    if (this.handRunning()) return no("HAND_IN_PROGRESS", "A hand is already in progress.");
    if (this.eligible().length < 2) return no("NOT_ENOUGH_PLAYERS", "At least two seated players with chips are needed.");
    this.started = true;
    this.paused = false;
    this.pausedAt = null;
    this.runLevelClock(true);
    this.cancelNextHand();
    this.startHand();
    return ok;
  }

  /** Pause takes effect between hands (RQ-30): during a hand it is queued until the hand ends. */
  private pause(p: Participant): Outcome {
    if (!manages(p)) return no("NOT_HOST", "Only the host or a co-host can pause the game.");
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    if (this.handRunning()) {
      this.pausePending = true; // applied when the hand closes (also during the post-hand pause)
    } else {
      this.paused = true;
      this.pausedAt = this.deps.clock.now();
      this.pauseReason = "HOST";
      this.runLevelClock(false);
      this.cancelNextHand();
    }
    this.record(this.sessionStream, [{ type: "TABLE_PAUSED", visibility: "PUBLIC", payload: { pending: this.pausePending } }]);
    return ok;
  }

  private resume(p: Participant): Outcome {
    if (!manages(p)) return no("NOT_HOST", "Only the host or a co-host can resume the game.");
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    this.paused = false;
    this.pausePending = false;
    this.pausedAt = null;
    if (this.started) this.runLevelClock(true);
    this.record(this.sessionStream, [{ type: "TABLE_RESUMED", visibility: "PUBLIC", payload: {} }]);
    this.maybeResume();
    return ok;
  }

  /** Minimal session end (RQ-46): the current hand finishes, then no more hands are dealt. */
  private endSession(p: Participant): Outcome {
    if (!p.isHost) return no("NOT_HOST", "Only the host can end the session.");
    if (this.ended) return no("SESSION_ENDED", "This session has already ended.");
    if (this.handRunning()) {
      this.endPending = true;
      return ok;
    }
    this.finishSession();
    return ok;
  }

  /**
   * End the session on an owner control read from the database (no player involved), the same way the host's End
   * session does: a hand in play finishes first and its results are saved, then the session ends. Idempotent.
   */
  closeByControl(): void {
    if (this.ended) return;
    if (this.handRunning()) this.endPending = true;
    else this.finishSession();
  }

  private finishSession(): void {
    this.ended = true;
    this.endPending = false;
    this.cancelLifetimeTimers();
    this.runLevelClock(false);
    this.cancelNextHand();
    this.clearTurnTimer();
    this.returnJackpot();
    for (const q of this.participants.values()) q.request = null;
    // Chat is deleted at session end (CHAT-004); system notices about the table stay readable.
    this.chat = this.chat.filter((m) => m.system);
    this.sendAll({ type: "CHAT", messages: [...this.chat], replace: true });
    this.record(this.sessionStream, [
      { type: "SESSION_ENDED", visibility: "PUBLIC", payload: { stacks: [...this.participants.values()].filter((q) => q.seat !== null).map((q) => ({ alias: q.alias, stack: q.stack })) } },
    ]);
    this.planSettlement();
  }

  // ------------------------------------------------------------ playing

  private act(p: Participant, handNumber: number, action: ActionType, amount: number | undefined): Outcome {
    if (p.seat === null) return no("NOT_SEATED", "Take a seat first.");
    if (!this.hand || this.hand.status !== "BETTING") return no("NO_HAND", "There is no hand to act in.");
    if (handNumber !== this.handNumber) return no("STALE_HAND", "That action was for a previous hand.");
    const seat = this.dealtSeat(p);
    if (seat === null) return no("NOT_SEATED", "You were not dealt in.");
    const input: HandInput = amount === undefined ? { type: "ACTION", seat, action } : { type: "ACTION", seat, action, amount };
    const r = step(this.hand, input);
    if (!r.ok) return no(ENGINE_TO_WIRE[r.error.code], r.error.message);
    if (this.turnUsesBank && this.hand.toAct === seat) this.spendBank(p);
    p.consecutiveTimeouts = 0;
    this.commit(r.state, r.events);
    return ok;
  }

  private spendBank(p: Participant): void {
    const used = Math.ceil((this.deps.clock.now() - this.bankStartedAt) / 1000);
    p.timeBank = Math.max(0, p.timeBank - used);
  }

  private sitOut(p: Participant, reason: SitOutReason = "self"): Outcome {
    if (p.seat === null) return no("NOT_SEATED", "Take a seat first.");
    // Sitting out is never rate-limited, so a redundant one must write nothing (owner, 2026-12-28): already out, or
    // already due to sit out after the hand — no change, nothing to store.
    if (p.sittingOut || p.sitOutAfterHand) return ok;
    p.sitOutReason = reason;
    if (this.inLiveHand(p)) p.sitOutAfterHand = true;
    else p.sittingOut = true;
    this.record(this.sessionStream, [{ type: "SAT_OUT", visibility: "PUBLIC", payload: { alias: p.alias } }]);
    return ok;
  }

  // ------------------------------------------------------------ settle up (P4)

  /**
   * A payment from the lifetime ledger (REST, P4): only the payer or the payee, whatever the window. Everyone on the
   * session's results page sees it at once.
   */
  ledgerPayment(alias: string, msg: { type: "RECORD_PAYMENT"; settlementId: string; amount: number } | { type: "REVERSE_PAYMENT"; paymentId: string }): Outcome {
    const p = this.participants.get(alias);
    if (!p) return no("NOT_HOST", "Only the two players can record this here.");
    const seqBefore = this.seq;
    const out = msg.type === "RECORD_PAYMENT" ? this.recordPayment(p, msg.settlementId, msg.amount, true) : this.reversePayment(p, msg.paymentId, true);
    if (out.ok && this.seq === seqBefore) this.broadcast();
    return out;
  }

  /**
   * Who may record or reverse a payment on a settlement (P4 §3): the payer and the payee always; the host and
   * co-hosts too, on the session's own results page, while the results window is open (30 days, OQ-3).
   */
  private paymentGate(by: Participant, t: { from: string; to: string }, partiesOnly: boolean): Outcome {
    if (by.alias === t.from || by.alias === t.to) return ok;
    if (partiesOnly) return no("NOT_HOST", "Only the two players can record this here.");
    if (!manages(by)) return no("NOT_HOST", "Only the two players, the host or a co-host can record this.");
    if (!withinResultsWindow(this.ledger.endedAt!, this.deps.clock.now())) return no("NOT_HOST", "The results window has closed: only the two players can record this now.");
    return ok;
  }

  private settled(): { id: string; from: string; to: string; amount: number }[] | null {
    return this.ledger.final && this.ledger.planned ? this.ledger.planned : null;
  }

  /** L3: chips paid against a settlement, all or part of what is left. Only after the session ends. */
  private recordPayment(by: Participant, settlementId: string, amount: number, partiesOnly: boolean): Outcome {
    const list = this.settled();
    if (!list) return no("VALIDATION", "Payments are recorded after the session ends.");
    const t = list.find((x) => x.id === settlementId);
    if (!t) return no("NO_REQUEST", "That payment isn't part of this session's settle-up.");
    const gate = this.paymentGate(by, t, partiesOnly);
    if (!gate.ok) return gate;
    if (!this.paymentLimiter.take(by.alias)) return no("RATE_LIMITED", "Slow down a little and try again.");
    const mine = this.ledger.payments.filter((x) => x.settlementId === t.id);
    const left = t.amount - paidOf(mine);
    if (left <= 0) return no("NO_CHANGE", "This is already paid in full.");
    if (!Number.isInteger(amount) || amount < 1) return no("BAD_AMOUNT", "Enter a whole number of chips, at least 1.");
    if (amount > left) return no("BAD_AMOUNT", `That's more than the ${left} left.`);
    return this.addPayment(by, t.id, amount, null, mine);
  }

  /** L5: a reversal cancels one payment with a new entry; both stay in the history. */
  private reversePayment(by: Participant, paymentId: string, partiesOnly: boolean): Outcome {
    const list = this.settled();
    if (!list) return no("VALIDATION", "Payments are recorded after the session ends.");
    const original = this.ledger.payments.find((x) => x.id === paymentId);
    const t = original && list.find((x) => x.id === original.settlementId);
    if (!original || !t) return no("NO_REQUEST", "That payment isn't part of this session's settle-up.");
    const gate = this.paymentGate(by, t, partiesOnly);
    if (!gate.ok) return gate;
    if (original.amount < 0) return no("VALIDATION", "A reversal can't be reversed. Record a new payment instead.");
    if (this.ledger.payments.some((x) => x.reverses === original.id)) return no("NO_CHANGE", "That payment was already reversed.");
    if (!this.paymentLimiter.take(by.alias)) return no("RATE_LIMITED", "Slow down a little and try again.");
    return this.addPayment(by, t.id, -original.amount, original.id, this.ledger.payments.filter((x) => x.settlementId === t.id));
  }

  private addPayment(by: Participant, settlementId: string, amount: number, reverses: string | null, existing: readonly PaymentRow[]): Outcome {
    const t = this.ledger.planned!.find((x) => x.id === settlementId)!;
    // The database refuses anything else (the migration's trigger): check the same rule first, never queue a write it would refuse.
    if (paymentProblem(t.amount, existing, { amount, reverses })) return no("BAD_AMOUNT", "That amount doesn't fit this payment.");
    const paymentId = newId("pay");
    const payload = { paymentId, settlementId, amount, ...(reverses ? { reverses } : {}), by: by.alias, byNickname: by.nickname };
    const at = new Date(this.deps.clock.now()).toISOString();
    this.unsavedRows.payments.push({ id: paymentId, settlementId, amount, reverses, recordedBy: by.alias, recordedAt: at });
    this.record(this.sessionStream, [{ type: reverses ? "SETTLEMENT_PAYMENT_REVERSED" : "SETTLEMENT_PAYMENT_RECORDED", visibility: "PUBLIC", payload }]);
    return ok;
  }

  /**
   * At session end (P4): the final settle-up list gets ids and is fixed (SETTLEMENT_PLANNED), and each player's
   * result and the list are written to the lifetime ledger's tables in the same batch.
   */
  private planSettlement(): void {
    const view = ledgerView(this.ledger);
    const endedAt = this.ledger.endedAt ?? new Date(this.deps.clock.now()).toISOString();
    this.unsavedRows.results.push(
      ...view.rows.map((r) => ({ alias: r.alias, nickname: r.nickname, buyIn: r.buyIn, rebuys: r.rebuys.amount, adjustments: r.adjustments, cashOut: r.cashOut, net: r.net, endedAt })),
    );
    // No list when the chips don't balance (a session jackpot still held): results are kept, nothing to settle.
    if (!view.settlement) return;
    const transfers = view.settlement.map((t) => ({ id: newId("stl"), from: t.from, to: t.to, amount: t.amount }));
    this.unsavedRows.settlements.push(...transfers.map((t) => ({ id: t.id, fromAlias: t.from, toAlias: t.to, amount: t.amount, createdAt: endedAt })));
    this.record(this.sessionStream, [{ type: "SETTLEMENT_PLANNED", visibility: "PUBLIC", payload: { transfers } }]);
  }

  /** Mark away (P5, NEW): the host or a co-host sits a player out, like the player's own "Sit out". */
  private markAway(by: Participant, alias: string): Outcome {
    if (!manages(by)) return no("NOT_HOST", "Only the host or a co-host can mark a player away.");
    const target = this.participants.get(alias);
    if (!target || target.removed || target.seat === null) return no("NOT_SEATED", "That player is not seated.");
    if (target.isHost || target === by) return no("VALIDATION", "Pick another player.");
    if (target.sittingOut || target.sitOutAfterHand) return no("NO_CHANGE", "Already away.");
    const r = this.sitOut(target, "host");
    if (r === ok) this.system(`${by.nickname || "The host"} marked ${target.nickname} away.`);
    return r;
  }

  private sitIn(p: Participant): Outcome {
    if (p.seat === null) return no("NOT_SEATED", "Take a seat first.");
    // Already fully in: nothing to change, nothing to store (the client only offers "sit in" when out, so this is a
    // redundant or spammed call).
    if (!p.sittingOut && !p.sitOutAfterHand) return ok;
    const wasOut = p.sittingOut;
    Object.assign(p, { sittingOut: false, sitOutAfterHand: false, sitOutReason: null, consecutiveTimeouts: 0 });
    if (wasOut) p.needsBigBlind = this.started && this.handNumber > 0;
    this.record(this.sessionStream, [{ type: "SAT_IN", visibility: "PUBLIC", payload: { alias: p.alias } }]);
    this.maybeResume();
    return ok;
  }

  private leaveSeat(p: Participant): Outcome {
    if (p.seat === null) return no("NOT_SEATED", "You are not seated.");
    const ds = this.dealtSeat(p);
    const live = this.hand?.status === "BETTING" && ds !== null ? this.hand.seats.find((s) => s.seat === ds) : undefined;
    if (live && !live.folded) {
      p.leaveAfterHand = true;
      if (this.hand!.toAct === ds) this.autoFold(ds!);
      return ok;
    }
    if (this.inLiveHand(p)) {
      p.leaveAfterHand = true; // folded or settled: freed when the hand closes
      return ok;
    }
    this.vacate(p);
    return ok;
  }

  /**
   * Adds chips: any number of times, any amount at or above the min buy-in, within the chip maximums (chipLimit).
   * Between hands the chips are added at once; during a hand they are queued and added when it closes.
   */
  private rebuy(p: Participant, amount: number): Outcome {
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    if (p.seat === null) return no("NOT_SEATED", "Take a seat first.");
    if (!this.settings.allowRebuys) return no("REBUYS_OFF", "The host turned rebuys off.");
    if (amount < this.settings.minBuyIn) return no("BUY_IN_TOO_SMALL", `Add at least ${this.settings.minBuyIn}.`);
    const limit = this.chipLimit(p, amount, this.liveStack(p));
    if (limit) return limit;
    // The limit guards database writes, so it counts only a rebuy that will write (a request or a grant), not one
    // already refused above (owner, 2026-12-28). Minute first, so a minute-refused attempt doesn't spend the hour's.
    if (!(this.rebuyMinute.take(p.alias) && this.rebuyHour.take(p.alias))) return no("RATE_LIMITED", "Slow down a little and try again.");
    if (this.settings.approveAddedChips && !manages(p)) {
      // Waits for the host or a co-host; a new ask replaces an earlier one.
      p.chipRequest = amount;
      this.record(this.sessionStream, [{ type: "CHIPS_REQUESTED", visibility: "PUBLIC", payload: { alias: p.alias, amount } }]);
      return ok;
    }
    return this.grantChips(p, amount);
  }

  /** Approve added chips (owner decision): the host or a co-host answers a waiting request. */
  private answerChips(by: Participant, alias: string, accept: boolean): Outcome {
    if (!manages(by)) return no("NOT_HOST", "Only the host or a co-host can approve added chips.");
    const target = this.participants.get(alias);
    if (!target || target.chipRequest === null) return no("NO_REQUEST", "That request is no longer waiting.");
    const amount = target.chipRequest;
    target.chipRequest = null;
    this.record(this.sessionStream, [{ type: "CHIPS_ANSWERED", visibility: "PUBLIC", payload: { alias, amount, accept, by: by.alias } }]);
    if (!accept) return ok;
    if (target.seat === null) return no("NOT_SEATED", "That player is no longer seated.");
    return this.grantChips(target, amount, by.nickname || "The host");
  }

  /**
   * Chip maximums (owner, 2026-12-09; SEC-04): a stack stays at or under LIMITS.stack.max, and a player's buy-ins and
   * rebuys in one session at or under LIMITS.sessionChips.max. Null when `amount` more chips fit.
   */
  private chipLimit(p: Participant, amount: number, stack: number): Outcome | null {
    if (stack + p.pendingChips + amount > LIMITS.stack.max) return no("CHIP_LIMIT", `A stack can't go over ${LIMITS.stack.max.toLocaleString("en")} chips.`);
    const row = this.ledger.rows.get(p.alias);
    const inSoFar = (row ? row.buyIn + row.rebuyAmount : 0) + p.pendingChips;
    if (inSoFar + amount > LIMITS.sessionChips.max) return no("CHIP_LIMIT", `One player can bring at most ${LIMITS.sessionChips.max.toLocaleString("en")} chips in a session.`);
    return null;
  }

  /** The player's stack now: the engine's during a hand they are in. */
  private liveStack(p: Participant): number {
    const ds = this.dealtSeat(p);
    return this.inLiveHand(p) && ds !== null ? this.hand!.seats.find((s) => s.seat === ds)!.stack : p.stack;
  }

  /** Adds chips now between hands, or queues them for the end of the hand the player is in. */
  private grantChips(p: Participant, amount: number, approvedBy?: string): Outcome {
    const limit = this.chipLimit(p, amount, this.liveStack(p));
    if (limit) return limit;
    if (this.inLiveHand(p)) {
      p.pendingChips += amount;
      p.pendingRebuys.push({ amount, by: approvedBy ?? null });
      this.record(this.sessionStream, [{ type: "REBUY_QUEUED", visibility: "PUBLIC", payload: { alias: p.alias, amount } }]);
      return ok;
    }
    this.addChips(p, amount, approvedBy);
    this.maybeResume();
    return ok;
  }

  /**
   * Host stack adjustment with a mandatory reason (HOST-005, RQ-28): sets a seated player's stack. It counts as a
   * buy-in correction so the ledger stays zero-sum, and everyone is told. For a player in the running hand it is
   * applied when the hand closes (E32), as the same change in chips.
   */
  private adjustStack(by: Participant, alias: string, stack: number, reason: string): Outcome {
    if (!manages(by)) return no("NOT_HOST", "Only the host or a co-host can change stacks.");
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    const target = this.participants.get(alias);
    if (!target || target.seat === null) return no("NOT_SEATED", "That player is not seated.");
    const live = this.inLiveHand(target) ? this.hand!.seats.find((s) => s.seat === this.dealtSeat(target))!.stack : target.stack;
    const delta = stack - live;
    if (delta === 0) return no("NO_CHANGE", "That is already their stack.");
    const byNickname = by.nickname || "Host";
    if (this.inLiveHand(target)) {
      const prev = target.pendingAdjust?.delta ?? 0;
      target.pendingAdjust = { delta: prev + delta, reason, byNickname };
      this.system(`${byNickname} will set ${target.nickname}'s stack to ${stack} after this hand (${reason}).`, true);
      return ok;
    }
    this.applyAdjust(target, delta, reason, byNickname);
    return ok;
  }

  private applyAdjust(target: Participant, delta: number, reason: string, byNickname: string): void {
    const from = target.stack;
    const to = Math.max(0, from + delta);
    if (to === from) return;
    target.stack = to;
    this.record(this.sessionStream, [
      { type: "STACK_ADJUSTED", visibility: "PUBLIC", payload: { alias: target.alias, nickname: target.nickname, byNickname, from, to, delta: to - from, reason } },
    ]);
    if (from === 0 && to > 0) {
      Object.assign(target, { consecutiveTimeouts: 0 });
      target.needsBigBlind = this.started && this.handNumber > 0;
    }
    this.system(`${byNickname} set ${target.nickname}'s stack from ${from} to ${to} (${reason}).`, true);
    this.maybeResume();
  }

  // ------------------------------------------------------------ co-hosts, removal, chat, settings

  /** The host hands the table to another signed-in participant (HOST-008). The old host stays as a player. */
  private transferHost(by: Participant, alias: string): Outcome {
    if (!by.isHost) return no("NOT_HOST", "Only the host can hand over the table.");
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    const target = this.participants.get(alias);
    if (!target || target.removed || target === by) return no("VALIDATION", "Pick another player.");
    if (!target.account) return no("ACCOUNT_REQUIRED", "Only a signed-in player can be the host.");
    this.handOver(by, target, "HOST");
    return ok;
  }

  /** Makes `to` the host in place of `from`; a co-host who becomes host stops being a co-host. */
  private handOver(from: Participant, to: Participant, reason: "HOST" | "AWAY"): void {
    from.isHost = false;
    Object.assign(to, { isHost: true, isCohost: false, cohostSince: null });
    this.clearHostAwayTimer();
    this.record(this.sessionStream, [{ type: "HOST_TRANSFERRED", visibility: "PUBLIC", payload: { from: from.alias, to: to.alias, reason } }]);
    const name = (q: Participant) => q.nickname || "A player";
    this.system(reason === "HOST" ? `${name(from)} made ${name(to)} the host.` : `${name(from)} has been disconnected for 5 minutes: ${name(to)} is the host now.`, true);
    this.persistNow();
  }

  /**
   * Who takes over from a host who has gone (owner, 2026-12-09): the co-host who has been one longest, else the
   * signed-in player seated longest, else another signed-in participant (by joining order). Only accounts can host
   * (RQ-83), and only someone connected now; null when nobody fits, and host-only actions wait.
   */
  private successor(host: Participant): Participant | null {
    const eligible = [...this.participants.values()].filter((q) => q !== host && !q.removed && q.account && q.sockets.size > 0);
    const byTime = (key: "cohostSince" | "seatedSince") => eligible.filter((q) => q[key] !== null && (key === "cohostSince" ? q.isCohost : q.seat !== null)).sort((a, b) => a[key]! - b[key]!)[0];
    return byTime("cohostSince") ?? byTime("seatedSince") ?? eligible[0] ?? null;
  }

  private hostAwayTimer: unknown = null;

  private clearHostAwayTimer(): void {
    if (this.hostAwayTimer !== null) this.timers.clearTimeout(this.hostAwayTimer);
    this.hostAwayTimer = null;
  }

  /** A host disconnected for HOST_AWAY_MS hands the table to the successor, if there is one (QA-06). */
  private armHostAway(host: Participant): void {
    this.clearHostAwayTimer();
    if (this.ended) return;
    this.hostAwayTimer = this.timers.setTimeout(() => {
      this.hostAwayTimer = null;
      if (!host.isHost || host.sockets.size > 0 || this.ended) return;
      const next = this.successor(host);
      if (next) {
        this.handOver(host, next, "AWAY");
        this.broadcast();
      }
    }, HOST_AWAY_MS);
  }

  /** Host only (RQ-47): co-hosts get every host power except ending the session and appointing co-hosts. */
  private setCohost(by: Participant, alias: string, on: boolean): Outcome {
    if (!by.isHost) return no("NOT_HOST", "Only the host can make co-hosts.");
    const target = this.participants.get(alias);
    if (!target || target.removed || target.isHost) return no("VALIDATION", "Pick another player.");
    if (target.nickname === "") return no("VALIDATION", "That player has no nickname yet.");
    if (target.isCohost === on) return no("NO_CHANGE", on ? "Already a co-host." : "Not a co-host.");
    target.isCohost = on;
    target.cohostSince = on ? this.deps.clock.now() : null;
    this.record(this.sessionStream, [{ type: "COHOST_SET", visibility: "PUBLIC", payload: { alias, on } }]);
    this.system(on ? `${target.nickname} is now a co-host.` : `${target.nickname} is no longer a co-host.`);
    return ok;
  }

  /**
   * Removes a player (HOST-006): out of the hand at once if it is their turn, cashed out when the hand ends, and this
   * tab can no longer connect. The host cannot be removed, and nobody removes themselves (that is Leave seat).
   */
  private removePlayer(by: Participant, alias: string): Outcome {
    if (!manages(by)) return no("NOT_HOST", "Only the host or a co-host can remove players.");
    const target = this.participants.get(alias);
    if (!target || target.removed || target.removeAfterHand) return no("VALIDATION", "That player is not here.");
    if (target.isHost) return no("NOT_HOST", "The host cannot be removed.");
    if (target === by) return no("VALIDATION", "Use Leave seat instead.");
    // A host must not end another player's hand (owner, 2026-12-28). If the target is in the live hand, defer the whole
    // removal to hand end: they keep their seat, their cards, their normal action timer, and may act and reconnect
    // until then. Co-host and any pending seat request are dropped at once (neither affects their current hand).
    if (this.inLiveHand(target)) {
      target.removeAfterHand = true;
      target.removeAfterHandBy = by.nickname || "Host";
      target.isCohost = false;
      target.request = null;
      this.system(`${by.nickname || "The host"} will remove ${target.nickname || "a guest"} after this hand.`);
      // Make the pending removal durable now: the "will remove" chat isn't stored, so without this a crash before the
      // hand ends would lose it. Persist a snapshot (which carries removeAfterHand) so a restart still removes them.
      this.snapshotDue = true;
      this.persistNow();
      return ok;
    }
    this.finishRemove(target, by.nickname || "Host");
    return ok;
  }

  /** Carries out a removal: vacates the seat (no fold — only ever called between hands or at hand end), records it,
   *  and closes the player's sockets. See removePlayer for why a live hand defers to here. */
  private finishRemove(target: Participant, byNickname: string): void {
    target.removed = true;
    target.isCohost = false;
    target.request = null;
    target.removeAfterHand = false;
    target.removeAfterHandBy = null;
    if (target.seat !== null) this.vacate(target);
    this.record(this.sessionStream, [{ type: "PLAYER_REMOVED", visibility: "PUBLIC", payload: { alias: target.alias, byNickname } }]);
    this.system(`${byNickname} removed ${target.nickname || "a guest"} from the table.`);
    for (const conn of [...target.sockets]) {
      conn.send({ type: "ERROR", code: "REMOVED", message: "The host removed you from this table." });
      conn.close?.();
    }
    target.sockets.clear();
  }

  private mute(by: Participant, alias: string, on: boolean): Outcome {
    if (!manages(by)) return no("NOT_HOST", "Only the host or a co-host can mute players.");
    const target = this.participants.get(alias);
    if (!target || target.removed || target.isHost) return no("VALIDATION", "Pick another player.");
    if (target.muted === on) return no("NO_CHANGE", on ? "Already muted." : "Not muted.");
    target.muted = on;
    this.system(on ? `${target.nickname || "A guest"} was muted in chat.` : `${target.nickname || "A guest"} can chat again.`);
    return ok;
  }

  private chatBlock(p: Participant): Outcome {
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    if (!this.settings.chatEnabled) return no("CHAT_OFF", "The host turned chat off.");
    if (!this.settings.guestChat && !manages(p)) return no("CHAT_OFF", "Only the host and co-hosts can chat at this table.");
    // Spectators, waiting seat requests included, can't chat unless the host allows it (SEC-06: no posting under a
    // name without a seat).
    if (p.seat === null && !manages(p) && !this.settings.spectatorChat) return no("CHAT_OFF", "Only seated players can chat at this table.");
    if (p.muted) return no("MUTED", "The host muted you in chat.");
    if (p.nickname === "") return no("VALIDATION", "Pick a nickname first: ask for a seat.");
    return ok;
  }

  /** Chat (CHAT-001…005): plain text, rate limited, live state only. */
  private sendChat(p: Participant, text: string): Outcome {
    const blocked = this.chatBlock(p);
    if (!blocked.ok) return blocked;
    const now = this.deps.clock.now();
    const refill = Math.floor((now - p.chatRefilledAt) / CHAT_REFILL_MS);
    if (refill > 0) {
      p.chatTokens = Math.min(CHAT_BURST, p.chatTokens + refill);
      p.chatRefilledAt += refill * CHAT_REFILL_MS;
    }
    if (p.chatTokens <= 0) return no("RATE_LIMITED", "Slow down a little.");
    if (p.chatTokens === CHAT_BURST) p.chatRefilledAt = now;
    p.chatTokens -= 1;
    this.pushChat({ id: `c${++this.chatSeq}`, at: now, alias: p.alias, nickname: p.nickname, text, system: false });
    return ok;
  }

  private pushChat(m: ChatMessage): void {
    this.chat.push(m);
    if (this.chat.length > CHAT_KEEP) this.chat.splice(0, this.chat.length - CHAT_KEEP);
    this.sendAll({ type: "CHAT", messages: [m], replace: false });
  }

  /** A system notice in the chat feed (and a toast for everyone when `toast`). Never hand information (CHAT-005). */
  private system(text: string, toast = false): void {
    this.pushChat({ id: `c${++this.chatSeq}`, at: this.deps.clock.now(), alias: null, nickname: "Table", text, system: true });
    if (toast) this.notifyAll(text);
  }

  /**
   * Settings from the settings window. Table management settings apply at once; game settings apply from the next
   * hand: during a hand they wait in pendingSettings ("Update on next hand"). Every change is a notice to all.
   */
  private updateSettings(by: Participant, asked: SettingsPatch): Outcome {
    if (!manages(by)) return no("NOT_HOST", "Only the host or a co-host can change settings.");
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    // A house rule the game doesn't play (owner, 2026-12-21): asking for it is refused; when the game changes to one
    // without it, it is turned off in the same change, so it doesn't come back on its own with another game later.
    const before = { ...this.settings, ...this.pendingSettings };
    const variant = asked.variant ?? before.variant;
    const unplayed = unplayedRule({ variant, runItTwice: asked.runItTwice === true, bounty72: asked.bounty72 ?? 0 });
    if (unplayed) return no("VALIDATION", unplayed);
    const played = withPlayedRules({ variant, runItTwice: asked.runItTwice ?? before.runItTwice, bounty72: asked.bounty72 ?? before.bounty72 });
    const patch: SettingsPatch = {
      ...asked,
      ...(played.runItTwice !== (asked.runItTwice ?? before.runItTwice) ? { runItTwice: false } : {}),
      ...(played.bounty72 !== (asked.bounty72 ?? before.bounty72) ? { bounty72: 0 } : {}),
    };
    const target = { ...this.settings, ...this.pendingSettings, ...patch };
    const invalid = crossCheck(target);
    if (invalid) return no("VALIDATION", invalid);
    const keys = (Object.keys(patch) as (keyof TableSettings)[]).filter((k) => patch[k] !== undefined);
    const now = keys.filter((k) => IMMEDIATE_SETTINGS.includes(k) && patch[k] !== this.settings[k]);
    const later = keys.filter((k) => !IMMEDIATE_SETTINGS.includes(k) && patch[k] !== (this.pendingSettings?.[k] ?? this.settings[k]));
    if (now.length === 0 && later.length === 0) return no("NO_CHANGE", "Nothing changed.");
    const who = by.nickname || "The host";
    const set = <K extends keyof TableSettings>(k: K, v: TableSettings[K]) => (this.settings[k] = v);
    for (const k of now) set(k, patch[k]!);
    if (now.length) {
      this.record(this.sessionStream, [{ type: "SETTINGS_CHANGED", visibility: "PUBLIC", payload: Object.fromEntries(now.map((k) => [k, this.settings[k]])) }]);
      for (const k of now) this.system(`${who} ${settingText(k, this.settings[k])}.`);
    }
    if (later.length) {
      const queued = Object.fromEntries(later.map((k) => [k, patch[k]])) as SettingsPatch;
      if (this.handRunning()) {
        this.pendingSettings = { ...this.pendingSettings, ...queued };
        this.system(`${who} changed the game settings. They apply from the next hand.`);
      } else {
        this.applyGameSettings(queued, who);
      }
    }
    if (now.includes("liveLog")) this.sendAll({ type: "LOG", lines: this.settings.liveLog ? [...this.logBuffer] : [], replace: true });
    if (now.includes("autoApprove")) this.seatWaiting();
    return ok;
  }

  /** Applies game settings between hands (from "Update on next hand" or straight away when no hand is running). */
  private applyGameSettings(patch: SettingsPatch, who: string): void {
    const keys = (Object.keys(patch) as (keyof TableSettings)[]).filter((k) => patch[k] !== undefined && patch[k] !== this.settings[k]);
    if (keys.length === 0) return;
    const set = <K extends keyof TableSettings>(k: K, v: TableSettings[K]) => (this.settings[k] = v);
    for (const k of keys) set(k, patch[k]!);
    this.record(this.sessionStream, [{ type: "SETTINGS_CHANGED", visibility: "PUBLIC", payload: Object.fromEntries(keys.map((k) => [k, this.settings[k]])) }]);
    for (const k of keys) this.system(`${who} ${settingText(k, this.settings[k])}.`);
    // A new time bank length gives everyone the new length; new base blinds or level length restart the levels.
    if (keys.includes("timeBankSec")) for (const q of this.participants.values()) q.timeBank = this.settings.timeBankSec;
    if (keys.some((k) => k === "blindLevels" || k === "blindLevelMinutes" || k === "smallBlind" || k === "bigBlind" || k === "ante")) {
      this.levelElapsedMs = 0;
      this.level = 0;
      if (this.levelRunningSince !== null) this.levelRunningSince = this.deps.clock.now();
    }
  }

  /** Host or co-host: a bomb pot for the next hand (HOST-010), or cancel it. */
  private triggerBombPot(by: Participant, on: boolean): Outcome {
    if (!manages(by)) return no("NOT_HOST", "Only the host or a co-host can call a bomb pot.");
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    if (this.bombPotNext === on) return no("NO_CHANGE", on ? "A bomb pot is already set for the next hand." : "No bomb pot is set.");
    this.bombPotNext = on;
    this.record(this.sessionStream, [{ type: "BOMB_POT_SCHEDULED", visibility: "PUBLIC", payload: { on } }]);
    this.system(on ? `${by.nickname || "The host"} called a bomb pot for the next hand.` : `${by.nickname || "The host"} cancelled the bomb pot.`);
    return ok;
  }

  /** Run-it-twice votes, show cards and rabbit hunt: inputs for the current hand from a seat that is in it. */
  private handInput(p: Participant, handNumber: number, make: (seat: number) => HandInput): Outcome {
    if (p.seat === null) return no("NOT_SEATED", "Take a seat first.");
    if (!this.hand || this.hand.status === "CLOSED") return no("NO_HAND", "There is no hand for that.");
    if (handNumber !== this.handNumber) return no("STALE_HAND", "That was for a previous hand.");
    const seat = this.dealtSeat(p);
    if (seat === null) return no("NOT_SEATED", "You were not dealt in.");
    const r = step(this.hand, make(seat));
    if (!r.ok) return no(ENGINE_TO_WIRE[r.error.code], r.error.message);
    this.commit(r.state, r.events);
    return ok;
  }

  private sendAll(msg: ServerMessage): void {
    for (const q of this.participants.values()) for (const s of q.sockets) s.send(msg);
  }

  private addChips(p: Participant, amount: number, approvedBy?: string): void {
    const wasBusted = p.stack === 0;
    p.stack += amount;
    if (wasBusted) {
      Object.assign(p, { sittingOut: false, consecutiveTimeouts: 0 });
      p.needsBigBlind = this.started && this.handNumber > 0;
    }
    this.record(this.sessionStream, [{ type: "REBUY", visibility: "PUBLIC", payload: { alias: p.alias, amount, ...(approvedBy ? { byNickname: approvedBy } : {}) } }]);
  }

  private vacate(p: Participant): void {
    if (p.seat !== null) this.seats[p.seat - 1] = null;
    this.record(this.sessionStream, [{ type: "SEAT_LEFT", visibility: "PUBLIC", payload: { alias: p.alias, stack: p.stack } }]);
    Object.assign(p, { seat: null, seatedSince: null, stack: 0, pendingChips: 0, pendingRebuys: [], pendingAdjust: null, chipRequest: null, leaveAfterHand: false, removeAfterHand: false, removeAfterHandBy: null, sitOutAfterHand: false, sittingOut: false, sitOutReason: null, needsBigBlind: false });
  }

  // ------------------------------------------------------------ hand lifecycle

  /** Seated players with chips who will be dealt in. Away players too when "deal to away players" is on (RQ-56). */
  private eligible(): Participant[] {
    const seated = [...this.participants.values()].filter((p) => p.seat !== null && p.stack > 0 && !p.leaveAfterHand && !p.removeAfterHand);
    const present = seated.filter((p) => !p.sittingOut);
    // Never deal a hand with nobody actually at the table.
    if (this.settings.dealToAway && present.length > 0) return seated;
    return present;
  }

  /**
   * A player whose turn is taken for them this hand — sitting out but dealt in anyway (RQ-56), leaving the table, or
   * sitting out by their own choice (or after repeated timeouts) from this hand on. It deliberately does NOT include a
   * player a host marked away mid-hand (`sitOutAfterHand` with reason "host") or removed mid-hand (`removeAfterHand`):
   * those take effect only after the hand, and until then that player keeps their normal action timer (owner,
   * 2026-12-28) — a host can't end another player's hand, though a player can always end their own by leaving.
   */
  private isAway(p: Participant | undefined): boolean {
    if (!p) return false;
    return p.sittingOut || p.leaveAfterHand || (p.sitOutAfterHand && p.sitOutReason !== "host");
  }

  /** Starts or stops the play clock behind rising blind levels (paused time does not count). */
  private runLevelClock(on: boolean): void {
    const now = this.deps.clock.now();
    if (on && this.levelRunningSince === null) this.levelRunningSince = now;
    if (!on && this.levelRunningSince !== null) {
      this.levelElapsedMs += now - this.levelRunningSince;
      this.levelRunningSince = null;
    }
  }

  private levelElapsed(): number {
    return this.levelElapsedMs + (this.levelRunningSince === null ? 0 : this.deps.clock.now() - this.levelRunningSince);
  }

  /** Blinds for the next hand: the table's blinds, raised by level when rising blinds are on. */
  private currentBlinds(): Blinds & { level: number } {
    const base = { smallBlind: this.settings.smallBlind, bigBlind: this.settings.bigBlind, ante: this.settings.ante };
    const level = this.settings.blindLevels ? levelAt(this.levelElapsed(), this.settings.blindLevelMinutes) : 0;
    return { ...blindsAtLevel(base, level), level };
  }

  /** After the host's first Start, deal again automatically whenever two players are ready (unless paused or ended). */
  private maybeResume(): void {
    if (this.paused || this.ended || this.handRunning()) return;
    if (this.started && this.nextHandTimer === null && this.eligible().length >= 2) this.scheduleNextHand();
  }

  private startHand(): void {
    if (this.paused || this.ended) {
      this.broadcast();
      return;
    }
    // Event-log cap (owner, 2026-12-27): don't start another hand once the table is over budget; end gracefully.
    if (this.storedEvents >= this.maxTableEvents) {
      this.finishSession();
      this.broadcast();
      return;
    }
    // Database down (owner, 2026-12-29): once writes have been failing DB_STALL_MS, deal no new hand until they work
    // again, so nothing played would be lost. The current hand already finished; here we only hold the next one back.
    if (this.dbStalled()) {
      this.hand = null;
      if (!this.dbStallAnnounced) {
        this.dbStallAnnounced = true;
        this.system("Saving to the server is failing; the next hand will start once it is working again.", true);
      }
      if (this.dbStallTimer === null) this.dbStallTimer = this.timers.setTimeout(() => ((this.dbStallTimer = null), this.startHand()), DB_RECHECK_MS);
      this.broadcast();
      return;
    }
    if (this.dbStallTimer !== null) {
      this.timers.clearTimeout(this.dbStallTimer);
      this.dbStallTimer = null;
    }
    this.dbStallAnnounced = false;
    // Players' seeds: close commits (if the countdown hasn't) and give reveals up to the window to arrive.
    if (this.deps.fairness && this.awaitingReveals()) return;
    if (this.pendingSettings) {
      const patch = this.pendingSettings;
      this.pendingSettings = null;
      this.applyGameSettings(patch, "The host");
    }
    const st = this.settings;
    const variant = VARIANTS[st.variant];
    const blindsNow = this.currentBlinds();
    if (blindsNow.level !== this.level) {
      this.level = blindsNow.level;
      this.record(this.sessionStream, [{ type: "BLINDS_UP", visibility: "PUBLIC", payload: { level: blindsNow.level, smallBlind: blindsNow.smallBlind, bigBlind: blindsNow.bigBlind, ante: blindsNow.ante } }]);
      this.system(`Blinds are up: ${blindsNow.smallBlind}/${blindsNow.bigBlind}${blindsNow.ante ? `, ante ${blindsNow.ante}` : ""} (level ${blindsNow.level + 1}).`);
    }
    // A bomb pot has no blinds to post, so players waiting to post a big blind sit it out (§15.2). Run it only if at
    // least two others can; otherwise hold it over (set bombPotNext) and deal a normal hand meanwhile — a scheduled
    // bomb (every N hands) must be held over too, not skipped, or too few non-waiters would both skip the bomb and, as
    // happened before, freeze the table (owner, 2026-12-28).
    const wantBomb = this.bombPotNext || (st.bombPotEvery > 0 && (this.handNumber + 1) % st.bombPotEvery === 0);
    const allEligible = this.eligible().sort((a, b) => a.seat! - b.seat!);
    const bomb = wantBomb && allEligible.filter((p) => !p.needsBigBlind).length >= 2;
    if (wantBomb && !bomb) this.bombPotNext = true;
    const players = bomb ? allEligible.filter((p) => !p.needsBigBlind) : allEligible;
    if (players.length < 2) {
      this.hand = null;
      this.broadcast();
      return;
    }
    const seatNums = players.map((p) => p.seat!);
    const button = nextButton(seatNums, this.button);
    const order = [...seatNums.filter((s) => s > button), ...seatNums.filter((s) => s <= button)];
    const blinds = seatNums.length === 2 ? new Set([button, order[0]]) : new Set([order[0], order[1]]);
    const extra = bomb ? [] : players.filter((p) => p.needsBigBlind && !blinds.has(p.seat!)).map((p) => p.seat!);
    const mods: { -readonly [K in keyof HandModifiers]: HandModifiers[K] } = {
      extraBlindPosts: extra,
      // Never in a game that doesn't play it, whatever a table saved before 2026-12-21 says.
      ritAllowed: st.runItTwice && playsRunItTwice(st.variant),
      rabbitHunt: st.rabbitHunt,
      showCards: st.showCards,
      revealAllIn: st.revealAllIn,
    };
    if (bomb) {
      mods.bombPot = { amount: st.bombPotBB * blindsNow.bigBlind };
      if (st.bombPotDoubleBoard) mods.boards = 2;
    }
    // Never run twice on two boards (owner, 2026-12-21): Double Board Omaha, or a double-board bomb pot in any game.
    if ((mods.boards ?? variant.boards) > 1) mods.ritAllowed = false;
    if (st.bounty72 > 0 && variant.bountyEligible && playsBounty(st.variant)) mods.bounty72 = { amount: st.bounty72 };
    if (st.jackpot && !bomb) {
      const room = st.jackpotCapBB * blindsNow.bigBlind - this.jackpotBalance;
      const drop = Math.min(st.jackpotDropBB * blindsNow.bigBlind, room);
      if (drop > 0) mods.jackpotDrop = { amount: drop };
      // Hands that could be the bad beat are always shown, so the jackpot doesn't depend on showdown order (QA-01).
      mods.badBeat = { minValue: BAD_BEAT_QUALIFIERS[st.badBeatQualifier], minDealtIn: st.jackpotMinDealtIn };
    }
    const before = { button: this.button, bombPotNext: this.bombPotNext, jackpotBalance: this.jackpotBalance, jackpotFrom: [...this.jackpotFrom.entries()], highHand: this.highHand, needsBigBlind: players.filter((p) => p.needsBigBlind).map((p) => p.alias) };
    // Verifiable shuffle: the deck comes from a fresh server seed, committed to before anything is dealt.
    const fair = this.deps.fairness ? this.fairDeck(this.handNumber + 1, players) : null;
    const r = newHand(
      { variant: st.variant, smallBlind: blindsNow.smallBlind, bigBlind: blindsNow.bigBlind, ante: blindsNow.ante },
      mods,
      players.map((p) => ({ seat: p.seat!, stack: p.stack })),
      button,
      fair ? keyedRng(fair.key) : this.deps.rng,
    );
    if (r.ok && bomb) this.bombPotNext = false;
    if (!r.ok) {
      this.deps.logger(`[vegas] table ${this.id}: could not start hand (${r.error.code})`);
      this.hand = null;
      this.broadcast();
      return;
    }
    this.preHand = before;
    this.button = button;
    this.handNumber += 1;
    for (const p of players) p.needsBigBlind = false;
    this.hand = null;
    this.dealt = new Map(players.map((p) => [p.alias, p.seat!]));
    if (fair) {
      if (r.state.deck.join("") !== fair.deck.join("")) this.deps.logger(`[vegas] table ${this.id}: fairness deck mismatch on hand ${this.handNumber}`);
      this.fairness = { fairnessVersion: FAIRNESS_VERSION, hand: this.handNumber, serverCommit: fair.serverCommit, deckCommit: fair.deckCommit, clientCommits: fair.commits.map((c) => ({ seat: c.seat, commit: c.commit })) };
      // Before the engine's events: the commitments come first in the hand's history. The seeds are restricted (stored
      // encrypted, never sent) until the session's reveal.
      this.record(this.handStream(), [
        { type: "FAIRNESS_COMMITTED", visibility: "PUBLIC", payload: { fairnessVersion: FAIRNESS_VERSION, hand: this.handNumber, serverCommit: fair.serverCommit, deckCommit: fair.deckCommit, dealt: players.map((p) => ({ seat: p.seat!, alias: p.alias })), clientCommits: fair.commits, missing: fair.missing } },
        { type: "FAIRNESS_SEED", visibility: "SYSTEM_RESTRICTED", payload: { hand: this.handNumber, serverSeed: fair.seed, clientSeeds: fair.clientSeeds } },
      ]);
      // The next hand's round opens at once, so players commit during this hand (no wait at the next deal).
      this.nextFair = null;
      this.ensureNextFair();
    } else {
      this.fairness = null;
      this.uncheckableHand = true;
    }
    this.commit(r.state, r.events);
  }

  /**
   * A hand's key and commitments (verifiable shuffle): the server seed committed to before the round, plus the revealed
   * seed of every seat dealt in (phase 2). A seat that committed but didn't reveal is "missing".
   */
  private fairDeck(hand: number, players: readonly Participant[]) {
    this.ensureNextFair();
    const round = this.nextFair!.hand === hand ? this.nextFair! : null;
    const seed = round ? round.seed : this.deps.fairness!.seed();
    const commits: { seat: number; alias: string; commit: string }[] = [];
    const clients: { seat: number; alias: string; seed: Buffer }[] = [];
    const missing: number[] = [];
    for (const p of players) {
      const commit = round?.commits.get(p.alias);
      if (!commit) continue;
      commits.push({ seat: p.seat!, alias: p.alias, commit });
      const revealed = round!.reveals.get(p.alias);
      if (revealed) clients.push({ seat: p.seat!, alias: p.alias, seed: revealed });
      else missing.push(p.seat!);
    }
    const key = deckKey(this.id, hand, seed, clients);
    const deck = deckFor(key);
    return {
      key,
      seed: seed.toString("hex"),
      deck,
      serverCommit: serverCommit(this.id, hand, seed).toString("hex"),
      deckCommit: deckCommit(this.id, hand, deck).toString("hex"),
      commits,
      clientSeeds: clients.map((c) => ({ seat: c.seat, alias: c.alias, seed: c.seed.toString("hex") })),
      missing,
    };
  }

  /** The next hand's round (phase 2): a fresh server seed, committed to now, before any player seed for that hand. */
  private ensureNextFair(): void {
    if (!this.deps.fairness || this.ended) return;
    const hand = this.handNumber + 1;
    if (this.nextFair?.hand === hand) return;
    const seed = this.deps.fairness.seed();
    this.nextFair = { hand, seed, serverCommit: serverCommit(this.id, hand, seed).toString("hex"), commits: new Map(), reveals: new Map(), closedAt: null };
  }

  /** Closes the round's commits: from now on its seeds may be revealed (and no more commits are taken). */
  private closeCommits(): void {
    this.closeCommitsTimer = null;
    this.ensureNextFair();
    const round = this.nextFair;
    if (!round || round.closedAt !== null) return;
    round.closedAt = this.deps.clock.now();
    // Only committed players have anything to send; without commits there's nothing to announce.
    if (round.commits.size > 0) this.broadcast();
  }

  /**
   * At the deal: true while committed seeds are still due (then the deal waits, at most FAIRNESS_REVEAL_MS after the
   * close). Commits closed by the countdown 2 s earlier have normally all been revealed by now, so there's no wait.
   */
  private awaitingReveals(): boolean {
    if (this.revealWaitTimer !== null) return true;
    this.ensureNextFair();
    const round = this.nextFair;
    if (!round) return false;
    if (round.closedAt === null) this.closeCommits();
    const due = [...round.commits.keys()].some((alias) => !round.reveals.has(alias));
    const left = round.closedAt! + this.revealMs() - this.deps.clock.now();
    if (!due || left <= 0) return false;
    this.revealWaitTimer = this.timers.setTimeout(() => {
      this.revealWaitTimer = null;
      this.startHand();
    }, left);
    return true;
  }

  private revealMs(): number {
    return this.deps.fairness?.revealMs ?? FAIRNESS_REVEAL_MS;
  }

  /** SEED_COMMIT (phase 2): a seated player's commitment to its seed for the open round. Quietly ignored otherwise. */
  seedCommit(alias: string, hand: number, commit: string): void {
    const p = this.participants.get(alias);
    this.ensureNextFair();
    const round = this.nextFair;
    if (!p || p.seat === null || !round || round.hand !== hand || round.closedAt !== null || round.commits.has(alias)) return;
    round.commits.set(alias, commit);
  }

  /** SEED_REVEAL (phase 2): the seed, once commits are closed; kept only if it matches the commit. Never relayed. */
  seedReveal(alias: string, hand: number, seedHex: string): void {
    const round = this.nextFair;
    const commit = round?.commits.get(alias);
    if (!round || round.hand !== hand || round.closedAt === null || !commit || round.reveals.has(alias)) return;
    const seed = Buffer.from(seedHex, "hex");
    if (clientCommit(this.id, hand, alias, seed).toString("hex") !== commit) return;
    round.reveals.set(alias, seed);
    // Everyone due has revealed: deal now instead of waiting out the window.
    if (this.revealWaitTimer !== null && [...round.commits.keys()].every((a) => round.reveals.has(a))) {
      this.timers.clearTimeout(this.revealWaitTimer);
      this.revealWaitTimer = null;
      this.startHand();
    }
  }

  /** The open round as players see it: the server commitment, and the commits by seat once closed. */
  private nextFairView(): FairnessNextView {
    const r = this.nextFair!;
    const commits: { seat: number; commit: string }[] = [];
    if (r.closedAt !== null) {
      for (const [alias, commit] of r.commits) {
        const seat = this.participants.get(alias)?.seat;
        if (seat !== null && seat !== undefined) commits.push({ seat, commit });
      }
      commits.sort((a, b) => a.seat - b.seat);
    }
    return { hand: r.hand, serverCommit: r.serverCommit, reveal: r.closedAt !== null, commits };
  }

  /**
   * The session's reveal (security.md §5.7): after the session ends, to a participant dealt into at least one hand.
   * null when the session is still on, the viewer was never dealt in, or the table never used the verifiable shuffle.
   */
  /** The hands and dealt-in seats of the session's reveal, computed once and reused (owner, 2026-12-23): the whole
   * session's reveal is identical for everyone, so repeated verify requests do not re-read the log. */
  // Each entry carries the hand's reveal and the aliases dealt into it, so a reveal returns only the requester's own
  // hands (owner, 2026-12-27): a player dealt into one hand must not receive the seeds of hands they never played.
  private revealCache: { entries: { hand: FairnessReveal["hands"][number]; dealt: ReadonlySet<string> }[] } | null = null;

  fairnessReveal(alias: string): FairnessReveal | null {
    if (!this.ended) return null;
    if (!this.revealCache) {
      const entries: { hand: FairnessReveal["hands"][number]; dealt: ReadonlySet<string> }[] = [];
      for (let n = 1; n <= this.handNumber; n++) {
        const events = this.deps.log.read(`${this.id}:hand:${n}`);
        const committed = events.find((e) => e.type === "FAIRNESS_COMMITTED");
        const seed = events.find((e) => e.type === "FAIRNESS_SEED");
        if (!committed || !seed) continue;
        const dealt = new Set<string>((committed.payload as { dealt: { alias: string }[] }).dealt.map((d) => d.alias));
        entries.push({ hand: revealedHand(n, committed.payload, seed.payload), dealt });
      }
      this.revealCache = { entries };
    }
    const hands = this.revealCache.entries.filter((e) => e.dealt.has(alias)).map((e) => e.hand);
    return hands.length > 0 ? { fairnessVersion: FAIRNESS_VERSION, tableId: this.id, hands } : null;
  }

  private handStream(): string {
    return `${this.id}:hand:${this.handNumber}`;
  }

  /** This table's pace, or null when a test turned pacing off. */
  private get pace(): { readonly name: Pace; readonly times: PaceTimes } | null {
    if (this.deps.pacing === false) return null;
    const name = this.settings.pace ?? "NORMAL";
    return { name, times: PACE_TIMES[name] };
  }

  /** How long the table rests on a held moment, from now (game-rules.md §10.4). 0: it goes on at once. */
  private restMs(state: HandState, cues: readonly Cue[], playing: number): number {
    const t = this.pace?.times;
    if (!t || !state.held) return 0;
    if (state.held.kind === "BOARD") return playing + t.lastCard;
    // Hands that were already face up (revealed at the all-in) have nothing new to show: the result follows at once.
    if (state.held.kind === "SHOWDOWN") return cues.some((c) => c.kind === "REVEAL") ? playing + t.result : 0;
    const a = cues.findLast((c) => c.kind === "ACTION");
    if (!a) return 0;
    return a.allIn || a.action === "BET" || a.action === "RAISE" ? t.raise : a.action === "CALL" ? t.call : a.action === "CHECK" ? t.check : t.fold;
  }

  /** Persists engine events (append before ACK, NFR-005), installs the new state and re-arms timers. */
  private commit(state: HandState, events: readonly DomainEvent[]): void {
    const before = this.hand;
    this.record(this.handStream(), events);
    this.appendLog(state, events);
    this.hand = state;
    if (state.status !== "DISCARD") this.discardDeadline = null;
    const cues = cuesFrom(events).filter((c) => c.kind !== "REVEAL" || !before?.seats.find((s) => s.seat === c.seat)?.shown);
    this.pendingCues.push(...cues);
    this.clearTurnTimer();
    // What the browsers are about to play (chips, cards): no clock runs until it is over.
    const playing = this.pace ? cuesMs(cues, before?.seats.filter((s) => s.streetContribution > 0).length ?? 0, this.pace.name) : 0;
    if (state.held) {
      const rest = this.restMs(state, cues, playing);
      const goOn = () => {
        const r = step(state, { type: "CONTINUE" });
        if (r.ok) this.commit(r.state, r.events);
      };
      if (rest === 0) return goOn();
      this.turnTimer = this.timers.setTimeout(() => {
        this.turnTimer = null;
        if (this.hand === state) goOn();
      }, rest);
      this.broadcast();
      return;
    }
    if (state.status === "BETTING" && state.toAct !== null) {
      const seat = state.toAct;
      const actor = this.participantAt(seat);
      if (actor?.leaveAfterHand) {
        this.autoFold(seat);
        return;
      }
      // Dealt in while away (RQ-56): check or fold at once.
      if (actor && this.isAway(actor)) {
        const t = step(state, { type: "TIMEOUT", seat });
        if (t.ok) {
          this.commit(t.state, t.events);
          return;
        }
      }
      this.armTimer(seat, playing + this.settings.actionTimeoutSec * 1000, false);
    } else if (state.status === "RIT_DECISION") {
      // Away or leaving players answer no at once; everyone else has RIT_VOTE_SEC (no answer = no).
      for (const pend of pendingInputs(state)) {
        if (this.isAway(this.participantAt(pend.seat))) {
          const t = step(state, { type: "TIMEOUT", seat: pend.seat });
          if (t.ok) {
            this.commit(t.state, t.events);
            return;
          }
        }
      }
      this.armRitTimer(playing);
    } else if (state.status === "DISCARD") {
      // Away or leaving players discard at once (the third card dealt); everyone else has the decision time.
      for (const pend of pendingInputs(state)) {
        if (this.isAway(this.participantAt(pend.seat))) {
          const t = step(state, { type: "TIMEOUT", seat: pend.seat });
          if (t.ok) {
            this.commit(t.state, t.events);
            return;
          }
        }
      }
      if (this.discardDeadline === null || events.some((e) => e.type === "DISCARD_STARTED")) this.armDiscardTimer(playing);
      else this.rearmDiscardTimer();
    } else if (state.status === "RUNOUT") {
      this.armRunoutTimer(events.some((e) => e.type === "RUNOUT_STARTED"), playing);
    } else if (state.status === "POST_HAND") {
      if (events.some((e) => e.type === "HAND_SETTLED")) this.afterSettle(state);
      // Always show the result; a pending pause or end applies when the hand closes.
      if (this.nextHandTimer === null) this.scheduleNextHand(this.afterHandMs(state, cues));
    }
    this.broadcast();
  }

  /** Turns the public events into live-log lines; sends them only while the live log is on (amended INV-9). */
  private appendLog(state: HandState, events: readonly DomainEvent[]): void {
    const ctx = { handNumber: this.handNumber, boards: state.boardsCount, name: (seat: number) => this.participantAt(seat)?.nickname || `Seat ${seat}` };
    const lines = events.flatMap((e) => logLines(e, ctx)).map((text) => ({ id: ++this.logSeq, handNumber: this.handNumber, text }));
    if (lines.length === 0) return;
    this.logBuffer.push(...lines);
    if (this.logBuffer.length > LOG_KEEP) this.logBuffer.splice(0, this.logBuffer.length - LOG_KEEP);
    if (this.settings.liveLog) this.sendAll({ type: "LOG", lines, replace: false });
  }

  /** One shared deadline for the simultaneous discards; whoever has not discarded by then discards the third card dealt. */
  private armDiscardTimer(playing: number): void {
    this.discardDeadline = this.deps.clock.now() + playing + this.settings.actionTimeoutSec * 1000;
    this.rearmDiscardTimer();
  }

  private rearmDiscardTimer(): void {
    const handNumber = this.handNumber;
    const ms = Math.max(0, this.discardDeadline! - this.deps.clock.now());
    this.turnTimer = this.timers.setTimeout(() => {
      this.turnTimer = null;
      for (;;) {
        if (!this.hand || this.handNumber !== handNumber || this.hand.status !== "DISCARD") return;
        const pend = pendingInputs(this.hand)[0];
        if (!pend) return;
        const r = step(this.hand, { type: "TIMEOUT", seat: pend.seat });
        if (!r.ok) return;
        this.commit(r.state, r.events);
      }
    }, ms);
  }

  /** What the pause after a hand adds to betweenHandsSec: the pace's own pause (its values are for the default 5 s). */
  private afterHandMs(state: HandState, cues: readonly Cue[]): number {
    const t = this.pace?.times;
    if (!t) return postHandExtraMs(cues);
    return (state.result?.endedBy === "FOLD" ? t.nextFold : t.next) - PACE_TIMES.NORMAL.next;
  }

  /**
   * Betting is closed: the next street comes after a pause, the same moment for everyone. The engine holds no undealt
   * card in any view, and the next hand, run it twice and the rabbit hunt wait for the runout's end.
   */
  private armRunoutTimer(first: boolean, playing: number): void {
    const handNumber = this.handNumber;
    const t = this.pace?.times;
    const ms = t ? (first ? playing + t.firstStreet : t.street) : RUNOUT_PAUSE_MS;
    this.turnTimer = this.timers.setTimeout(() => {
      this.turnTimer = null;
      if (!this.hand || this.handNumber !== handNumber || this.hand.status !== "RUNOUT") return;
      const r = step(this.hand, { type: "RUNOUT_NEXT" });
      if (r.ok) this.commit(r.state, r.events);
    }, ms);
  }

  private armRitTimer(playing: number): void {
    const ms = playing + RIT_VOTE_SEC * 1000;
    this.ritDeadline = this.deps.clock.now() + ms;
    const handNumber = this.handNumber;
    this.turnTimer = this.timers.setTimeout(() => {
      this.turnTimer = null;
      if (!this.hand || this.handNumber !== handNumber || this.hand.status !== "RIT_DECISION") return;
      // No answer counts as no: the first timeout decides on one run.
      const pend = pendingInputs(this.hand)[0];
      if (!pend) return;
      const r = step(this.hand, { type: "TIMEOUT", seat: pend.seat });
      if (r.ok) this.commit(r.state, r.events);
    }, ms);
  }

  /**
   * After a hand settles: the jackpot drop joins the session jackpot, a qualifying bad beat is paid when the hand
   * closes (so the ledger sees it after the hand's final stacks), and a better high hand is announced.
   */
  private afterSettle(state: HandState): void {
    const result = state.result!;
    const aliasAt = (seat: number) => this.seats[seat - 1] ?? "";
    if (result.jackpotDrop) {
      this.jackpotBalance += result.jackpotDrop.amount;
      for (const sh of result.jackpotDrop.shares) {
        const a = aliasAt(sh.seat);
        this.jackpotFrom.set(a, (this.jackpotFrom.get(a) ?? 0) + sh.amount);
      }
    }
    if (this.settings.jackpot && this.jackpotBalance > 0) {
      const q = qualifiesBadBeat(state, { minDealtIn: this.settings.jackpotMinDealtIn, minLosingValue: BAD_BEAT_QUALIFIERS[this.settings.badBeatQualifier] });
      if (q) {
        const others = state.seats.map((x) => x.seat).filter((x) => x !== q.loser && x !== q.winner);
        const shares = badBeatShares(this.jackpotBalance, q.loser, q.winner, others);
        this.jackpotPayout = shares.map((x) => ({ alias: aliasAt(x.seat), amount: x.amount }));
        const at = (seat: number) => shares.find((x) => x.seat === seat)?.amount ?? 0;
        const each = others.length ? at(others[0]!) : 0;
        this.jackpotHit = {
          handNumber: this.handNumber,
          total: this.jackpotBalance,
          loser: { seat: q.loser, amount: at(q.loser) },
          winner: { seat: q.winner, amount: at(q.winner) },
          table: { seats: each > 0 ? others : [], each, amount: each * others.length },
        };
        const name = (seat: number) => this.participantAt(seat)?.nickname ?? `Seat ${seat}`;
        this.system(`Bad beat jackpot! ${name(q.loser)} lost with ${result.reveals.find((x) => x.seat === q.loser)!.handNames[0]!.toLowerCase()}: ${this.jackpotBalance} chips are shared out when the hand ends.`, true);
      }
    }
    if (this.settings.highHand) {
      const hh = highHandCandidate(state);
      if (hh && (!this.highHand || hh.value > this.highHand.value)) {
        const nickname = this.participantAt(hh.seat)?.nickname ?? `Seat ${hh.seat}`;
        this.highHand = { nickname, handName: describeHand(hh.value), cards: hh.cards, handNumber: this.handNumber, value: hh.value };
        this.record(this.sessionStream, [{ type: "HIGH_HAND_SET", visibility: "PUBLIC", payload: { alias: this.seats[hh.seat - 1] ?? "", nickname, handName: describeHand(hh.value) } }]);
        // Announced from a full house up (owner, 2026-12-09; QA-08); the session's best hand is recorded either way.
        if (hh.value >= HIGH_HAND_ANNOUNCE_MIN) this.system(`New high hand: ${nickname}, ${describeHand(hh.value).toLowerCase()}.`);
      }
    }
  }

  /** Pays a qualifying bad beat out of the session jackpot once the hand has closed. */
  private payJackpot(): void {
    const shares = this.jackpotPayout;
    this.jackpotPayout = null;
    if (!shares) return;
    for (const sh of shares) {
      const p = this.participants.get(sh.alias);
      if (p && p.seat !== null) p.stack += sh.amount;
    }
    this.record(this.sessionStream, [{ type: "JACKPOT_PAID", visibility: "PUBLIC", payload: { shares } }]);
    this.jackpotBalance -= shares.reduce((a, x) => a + x.amount, 0);
    this.jackpotFrom.clear();
  }

  /** Session end: the session jackpot goes back to the players whose drops built it, pro rata (LEDG-006, RQ-46). */
  private returnJackpot(): void {
    if (this.jackpotBalance <= 0) return;
    const shares = proRata(this.jackpotBalance, [...this.jackpotFrom].map(([id, amount]) => ({ id, amount }))).map((x) => ({ alias: x.id, amount: x.amount }));
    for (const sh of shares) {
      const p = this.participants.get(sh.alias);
      if (p && p.seat !== null) p.stack += sh.amount;
    }
    this.record(this.sessionStream, [{ type: "JACKPOT_RETURNED", visibility: "PUBLIC", payload: { shares } }]);
    this.jackpotBalance = 0;
    this.jackpotFrom.clear();
    this.system("The session jackpot was returned to the players who paid into it.");
  }

  private armTimer(seat: number, ms: number, bank: boolean): void {
    this.turnUsesBank = bank;
    if (bank) this.bankStartedAt = this.deps.clock.now();
    this.turnDeadline = this.deps.clock.now() + ms;
    const handNumber = this.handNumber;
    this.turnTimer = this.timers.setTimeout(() => this.onTimeout(handNumber, seat), ms);
  }

  private autoFold(seat: number): void {
    if (!this.hand) return;
    const r = step(this.hand, { type: "ACTION", seat, action: "FOLD" });
    if (r.ok) this.commit(r.state, r.events);
  }

  /** The normal timer ran out: use the time bank if any is left, otherwise check or fold (ENG-026). */
  private onTimeout(handNumber: number, seat: number): void {
    this.turnTimer = null;
    if (!this.hand || handNumber !== this.handNumber || this.hand.toAct !== seat) return;
    const p = this.participantAt(seat);
    if (p && !this.turnUsesBank && p.timeBank > 0) {
      this.armTimer(seat, p.timeBank * 1000, true);
      this.broadcast();
      return;
    }
    if (p) {
      if (this.turnUsesBank) p.timeBank = 0;
      p.consecutiveTimeouts += 1;
      if (p.consecutiveTimeouts >= TIMEOUTS_BEFORE_SIT_OUT) Object.assign(p, { sitOutAfterHand: true, sitOutReason: "timeouts" });
    }
    const r = step(this.hand, { type: "TIMEOUT", seat });
    if (r.ok) this.commit(r.state, r.events);
  }

  private scheduleNextHand(extraMs = 0): void {
    this.cancelNextHand();
    const ms = this.config.betweenHandsSec * 1000 + extraMs;
    this.nextHandAt = this.deps.clock.now() + ms;
    this.nextHandTimer = this.timers.setTimeout(() => this.closeAndContinue(), ms);
    // Players' seeds: commits close inside the countdown, so their reveals are in before the deal.
    if (this.deps.fairness && ms > this.revealMs()) this.closeCommitsTimer = this.timers.setTimeout(() => this.closeCommits(), ms - this.revealMs());
  }

  private cancelNextHand(): void {
    if (this.nextHandTimer !== null) this.timers.clearTimeout(this.nextHandTimer);
    if (this.closeCommitsTimer !== null) this.timers.clearTimeout(this.closeCommitsTimer);
    this.closeCommitsTimer = null;
    this.nextHandTimer = null;
    this.nextHandAt = null;
  }

  private closeAndContinue(): void {
    this.nextHandTimer = null;
    this.nextHandAt = null;
    if (this.hand && this.hand.status === "POST_HAND") {
      const dealt = new Set(this.hand.seats.map((s) => s.seat));
      const r = step(this.hand, { type: "CLOSE_HAND" });
      if (r.ok) {
        this.record(this.handStream(), r.events);
        // Marks where the hand closed in the session stream, so the ledger can be rebuilt in order (LEDG-007).
        this.record(this.sessionStream, [{ type: "HAND_ENDED", visibility: "PUBLIC", payload: { handNumber: this.handNumber } }]);
        this.hand = r.state;
        for (const s of r.state.seats) {
          const p = this.participantAt(s.seat);
          if (p) p.stack = s.stack;
        }
        this.payJackpot();
        this.preHand = null;
      }
      for (const p of this.participants.values()) {
        if (p.seat === null || !dealt.has(p.seat)) continue;
        p.handsSinceRefill += 1;
        if (p.handsSinceRefill >= this.settings.timeBankRefillHands) {
          p.timeBank = Math.min(this.settings.timeBankSec, p.timeBank + TIME_BANK_TOPUP_SEC);
          p.handsSinceRefill = 0;
        }
      }
    }
    for (const p of this.participants.values()) {
      if (p.pendingAdjust && p.seat !== null) {
        const a = p.pendingAdjust;
        p.pendingAdjust = null;
        this.applyAdjust(p, a.delta, a.reason, a.byNickname);
      }
      if (p.pendingChips > 0 && p.seat !== null && !p.leaveAfterHand && !p.removeAfterHand) {
        for (const r of p.pendingRebuys) this.addChips(p, r.amount, r.by ?? undefined);
        p.pendingChips = 0;
        p.pendingRebuys = [];
      }
      // A host removal deferred during the hand (removeAfterHand) now lands: the player played this hand out on their
      // normal timer, and only here are they vacated, marked removed and disconnected.
      if (p.removeAfterHand) this.finishRemove(p, p.removeAfterHandBy || "Host");
      else if (p.leaveAfterHand) this.vacate(p);
      else if (p.sitOutAfterHand) {
        p.sittingOut = true;
        p.sitOutAfterHand = false;
      }
    }
    // Event-log cap (owner, 2026-12-27): the hand has finished and results are saved; end now if over budget.
    if (!this.ended && this.storedEvents >= this.maxTableEvents) this.endPending = true;
    if (this.endPending) {
      this.finishSession();
      this.broadcast();
      return;
    }
    if (this.pausePending) {
      this.paused = true;
      this.pausePending = false;
      this.pausedAt = this.deps.clock.now();
      this.pauseReason = "HOST";
      this.runLevelClock(false);
      this.broadcast();
      return;
    }
    this.startHand();
  }

  private clearTurnTimer(): void {
    if (this.turnTimer !== null) this.timers.clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnDeadline = null;
    this.ritDeadline = null;
    this.turnUsesBank = false;
  }

  private participantAt(seat: number): Participant | undefined {
    const alias = this.seats[seat - 1];
    return alias ? this.participants.get(alias) : undefined;
  }

  private record(streamId: string, events: readonly NewEvent[]): void {
    if (events.length === 0) return;
    const stored = this.deps.log.append(streamId, this.deps.log.lastSeq(streamId), events, new Date(this.deps.clock.now()).toISOString());
    this.storedEvents += stored.length;
    for (const ev of stored) {
      foldLedger(this.ledger, ev);
      if (LEDGER_EVENTS.has(ev.type)) this.ledgerDirty = true;
      // Table-lifetime timers (owner, 2026-12-26): a hand resets the no-hand clock; a seat change re-evaluates no-seat.
      if (ev.type === "HAND_STARTED") this.resetNoHandEnd();
      else if (ev.type === "SEAT_TAKEN" || ev.type === "SEAT_LEFT") this.refreshNoSeatEnd();
    }
    if (!this.deps.durable) {
      this.unsavedRows = { results: [], settlements: [], payments: [] };
      return;
    }
    this.unsaved.push(...stored);
    // A snapshot follows every change to the session, and every hand start and close (button, hand number, started).
    if (streamId === this.sessionStream || stored.some((e) => e.type === "HAND_STARTED" || e.type === "HAND_CLOSED")) this.snapshotDue = true;
    if (stored.some((e) => CHIP_EVENTS.has(e.type))) this.chipsDue = true;
    if (!this.persistQueued) {
      this.persistQueued = true;
      // At the end of this tick, once the change is complete: one batch, with a snapshot if the session changed.
      queueMicrotask(() => this.persist());
    }
  }

  /**
   * Queues this tick's events (and a snapshot when the session changed) as one batch. When it holds chip events,
   * broadcasts and acknowledgements wait until it is stored (bounded), unless the database is already failing.
   */
  /** Notes when database writes started failing, by this table's clock, so dbStalled can measure how long (owner, 2026-12-29). */
  private sampleDb(): void {
    const durable = this.deps.durable;
    if (!durable) return;
    if (durable.healthy()) this.dbUnhealthySince = null;
    else if (this.dbUnhealthySince === null) this.dbUnhealthySince = this.deps.clock.now();
  }

  /** True when writes have been failing at least DB_STALL_MS — long enough to stop dealing new hands. */
  private dbStalled(): boolean {
    this.sampleDb();
    return this.dbUnhealthySince !== null && this.deps.clock.now() - this.dbUnhealthySince >= DB_STALL_MS;
  }

  private persist(): void {
    this.persistQueued = false;
    const durable = this.deps.durable;
    this.sampleDb();
    if (!durable || (this.unsaved.length === 0 && !this.snapshotDue)) return;
    const endedAt = this.ended && !this.endSaved ? new Date(this.deps.clock.now()).toISOString() : undefined;
    if (endedAt) this.endSaved = true;
    const rows = this.unsavedRows;
    this.unsavedRows = { results: [], settlements: [], payments: [] };
    const batch = {
      events: this.unsaved,
      ...(rows.results.length ? { results: rows.results } : {}),
      ...(rows.settlements.length ? { settlements: rows.settlements } : {}),
      ...(rows.payments.length ? { payments: rows.payments } : {}),
      ...(this.snapshotDue ? { snapshot: { handNumber: this.handNumber, sessionSeq: this.deps.log.lastSeq(this.sessionStream), state: this.snapshotState() as unknown as Record<string, unknown> } } : {}),
      ...(endedAt ? { endedAt } : {}),
    };
    this.unsaved = [];
    this.snapshotDue = false;
    const write = durable.write(this.id, batch);
    if (this.chipsDue) {
      this.chipsDue = false;
      if (durable.healthy()) this.hold(write);
    }
  }

  private hold(write: Promise<void>): void {
    this.holds += 1;
    let done = false;
    const release = () => {
      if (done) return;
      done = true;
      this.timers.clearTimeout(timer);
      this.holds -= 1;
      if (this.holds > 0) return;
      for (const w of this.holdWaiters.splice(0)) w();
      if (this.deferredBroadcast) {
        this.deferredBroadcast = false;
        this.broadcast();
      }
    };
    const timer = this.timers.setTimeout(() => {
      this.deps.logger(`[vegas] table ${this.id}: the database is slow; carrying on without waiting`);
      release();
    }, STORE_WAIT_MS);
    void write.then(release, release);
  }

  /** Writes this tick's changes now instead of at the end of the tick (the registry, before it replies). */
  persistNow(): void {
    if (this.persistQueued || this.unsaved.length > 0 || this.snapshotDue) this.persist();
  }

  /** Resolves once the chip-moving changes made so far are stored (or the bounded wait is over). */
  whenStored(): Promise<void> {
    return this.holds === 0 ? Promise.resolve() : new Promise((resolve) => this.holdWaiters.push(resolve));
  }

  /** The table's live state with any hand in progress left out: restoring it voids that hand (RQ-87). */
  private snapshotState(): TableSnapshotState {
    const pre = this.preHand;
    const needsBB = new Set(pre?.needsBigBlind ?? []);
    return {
      v: SNAPSHOT_VERSION,
      handNumber: this.handNumber,
      button: pre ? pre.button : this.button,
      started: this.started,
      paused: this.paused,
      pausedAt: this.pausedAt,
      pauseReason: this.pauseReason,
      ended: this.ended,
      endPending: this.endPending,
      settings: { ...this.settings },
      pendingSettings: this.pendingSettings,
      seats: [...this.seats],
      levelElapsedMs: this.levelElapsed(),
      level: this.level,
      bombPotNext: pre ? pre.bombPotNext : this.bombPotNext,
      jackpotBalance: pre ? pre.jackpotBalance : this.jackpotBalance,
      jackpotFrom: pre ? pre.jackpotFrom : [...this.jackpotFrom.entries()],
      highHand: pre ? pre.highHand : this.highHand,
      counters: { seq: this.seq, chatSeq: this.chatSeq, logSeq: this.logSeq, reactionSeq: this.reactionSeq },
      participants: [...this.participants.values()].map((p) => {
        const { sockets: _s, intents: _i, chatTokens: _c, chatRefilledAt: _r, lastReactionAt: _l, offlineSince: _o, lastRequestEndAt: _q, events: _e, ...rest } = p;
        return { ...rest, needsBigBlind: p.needsBigBlind || needsBB.has(p.alias) };
      }),
    };
  }

  /**
   * After a restart (RQ-87): the snapshot's state, the ledger rebuilt from the log, and every hand that never closed
   * voided with stacks as they were before it. A running game comes back paused, so nobody is timed out before
   * they reconnect; the host resumes.
   */
  restore(state: TableSnapshotState, voided: readonly number[]): void {
    // A table saved before 2026-12-21 may have a house rule on in a game that doesn't play it: it comes back off.
    Object.assign(this.settings, withPlayedRules({ ...this.settings, ...state.settings }));
    this.handNumber = Math.max(state.handNumber, ...voided);
    // Seed the event count from what is already stored, so a restart doesn't reset the per-table cap (owner, 2026-12-27).
    this.storedEvents = this.deps.log.read(this.sessionStream).length;
    for (let n = 1; n <= this.handNumber; n++) {
      const handEvents = this.deps.log.read(`${this.id}:hand:${n}`);
      this.storedEvents += handEvents.length;
      if (!this.uncheckableHand) this.uncheckableHand = !handEvents.some((e) => e.type === "FAIRNESS_COMMITTED");
    }
    this.button = state.button;
    this.started = state.started;
    this.ended = state.ended;
    this.endSaved = state.ended;
    this.endPending = false;
    this.pendingSettings = state.pendingSettings;
    state.seats.forEach((a, i) => (this.seats[i] = a));
    this.levelElapsedMs = state.levelElapsedMs;
    this.levelRunningSince = null;
    this.level = state.level;
    this.bombPotNext = state.bombPotNext;
    this.jackpotBalance = state.jackpotBalance;
    for (const [a, n] of state.jackpotFrom) this.jackpotFrom.set(a, n);
    this.highHand = state.highHand;
    this.seq = state.counters.seq;
    this.chatSeq = state.counters.chatSeq;
    this.logSeq = state.counters.logSeq;
    this.reactionSeq = state.counters.reactionSeq;
    const now = this.deps.clock.now();
    for (const p of state.participants) {
      // Snapshots from before a field existed lack it: each gets its default (queued rebuys, QA-10).
      const pendingRebuys = p.pendingRebuys ? p.pendingRebuys.map((r) => ({ ...r })) : p.pendingChips > 0 ? [{ amount: p.pendingChips, by: null }] : [];
      this.participants.set(p.alias, { ...p, account: p.account ?? false, removeAfterHand: p.removeAfterHand ?? false, removeAfterHandBy: p.removeAfterHandBy ?? null, request: p.request ? { ...p.request } : null, pendingAdjust: p.pendingAdjust ? { ...p.pendingAdjust } : null, pendingRebuys, chatTokens: CHAT_BURST, chatRefilledAt: now, events: 0, lastReactionAt: Number.NEGATIVE_INFINITY, lastRequestEndAt: Number.NEGATIVE_INFINITY, offlineSince: null, cohostSince: p.cohostSince ?? (p.isCohost ? 0 : null), seatedSince: p.seatedSince ?? (p.seat !== null ? 0 : null), sockets: new Set(), intents: new Map() });
    }
    // A removal the host had deferred to hand end, caught mid-hand by this restart (which voids that hand): carry it
    // out now, before the ledger is rebuilt, so the removal still happens and the player is never dealt back in
    // (owner, 2026-12-29). The snapshot persisted when the host asked carries removeAfterHand.
    for (const p of [...this.participants.values()]) if (p.removeAfterHand) this.finishRemove(p, p.removeAfterHandBy || "Host");
    Object.assign(this.ledger, rebuildLedger(this.deps.log, this.id));
    this.ledgerDirty = true;
    for (const n of voided) this.record(this.sessionStream, [{ type: "HAND_VOIDED", visibility: "PUBLIC", payload: { handNumber: n, reason: "SERVER_RESTART" } }]);
    if (this.started && !this.ended) {
      this.paused = true;
      this.pausePending = false;
      this.pausedAt = state.paused && state.pausedAt !== null ? state.pausedAt : now;
      // A table the host had paused stays the host's pause; otherwise the restart paused it.
      this.pauseReason = state.paused ? (state.pauseReason ?? "HOST") : voided.length > 0 ? "RESTART_HAND_CANCELLED" : "RESTART";
      this.system(voided.length > 0 ? "The game server restarted. The hand in progress was cancelled and every stack is back to where it was before it. The host can resume the game." : "The game server restarted. The host can resume the game.");
    } else {
      this.paused = state.paused;
      this.pausedAt = state.pausedAt;
      this.pauseReason = state.paused ? (state.pauseReason ?? "HOST") : null;
    }
    // Nobody is connected right after a restart.
    this.armIdleEnd();
    // The table-lifetime clocks start again from the restart (owner, 2026-12-26): the no-hand clock always, the no-seat
    // clock only when nobody is seated.
    if (!this.ended) {
      this.resetNoHandEnd();
      this.refreshNoSeatEnd();
    }
    // Nobody is connected after a restart: a host who doesn't come back hands over like one who disconnected.
    const host = [...this.participants.values()].find((q) => q.isHost);
    if (host && !this.ended) this.armHostAway(host);
  }

  /** The current ledger (also sent to everyone as a LEDGER frame whenever it changes). */
  ledgerSnapshot() {
    return ledgerView(this.ledger);
  }

  private notifyAll(text: string): void {
    for (const q of this.participants.values()) this.notify(q, text, "info");
  }

  private notify(p: Participant, text: string, tone: "info" | "warn"): void {
    for (const s of p.sockets) s.send({ type: "NOTICE", text, tone });
  }

  // ------------------------------------------------------------ views

  /** Everything a participant may see, and nothing more (INV-2, INV-3, INV-9). */
  snapshotFor(alias: string): TableView | null {
    const p = this.participants.get(alias);
    if (!p) return null;
    const hand = this.hand;
    const viewerSeat = this.dealtSeat(p);
    const handView = hand ? viewFor(hand, viewerSeat) : null;
    const seats: SeatSlot[] = this.seats.map((a, i) => {
      const seat = i + 1;
      const occ = a ? this.participants.get(a) : undefined;
      if (!occ) return { seat, player: null };
      const inHand = this.dealtSeat(occ) === seat ? handView?.seats.find((s) => s.seat === seat) : undefined;
      const stack = inHand && hand!.status !== "CLOSED" ? inHand.stack : occ.stack;
      const status = occ.sittingOut ? "SITTING_OUT" : stack === 0 && !inHand ? "BUSTED" : "ACTIVE";
      return { seat, player: { alias: occ.alias, nickname: occ.nickname, stack, status, connected: this.online(occ), isHost: occ.isHost, isCohost: occ.isCohost, inHand: Boolean(inHand) } };
    });
    const turn =
      hand && hand.status === "BETTING" && hand.toAct !== null && this.turnDeadline !== null ? { seat: hand.toAct, deadline: this.turnDeadline, timeBank: this.turnUsesBank } : null;
    let legal: LegalView | null = null;
    if (turn && turn.seat === viewerSeat) {
      const la = legalActions(hand!, viewerSeat);
      if (la) legal = { canCheck: la.canCheck, callAmount: la.callAmount, raise: la.raise, allInTo: la.allInTo, presets: raisePresets(la) };
    }
    // Own made hand only (amended INV-8): computed from the viewer's own cards and the public board.
    let handLabel: string | null = null;
    let handBest: (Card[] | null)[] | null = null;
    if (this.settings.showHandStrength && hand && viewerSeat !== null && hand.status !== "CLOSED") {
      const own = hand.seats.find((s) => s.seat === viewerSeat)!;
      if (!own.folded) {
        // Fixed width, set only by the public board count, so a pocket pair and a seven-deuce are the same size on the
        // wire; the "no made hand yet" case becomes all-blank, not null, so its presence never reveals a hand either.
        handLabel = maskHandLabel(handLabelFor(hand, own.holeCards), hand.boards.length);
        handBest = handBestFor(hand, own.holeCards);
      }
    }
    const bankLeft = turn?.timeBank && turn.seat === viewerSeat ? Math.max(0, Math.ceil((turn.deadline - this.deps.clock.now()) / 1000)) : p.timeBank;
    const requests: SeatRequestView[] = manages(p)
      ? [...this.participants.values()].filter((q) => q.request).map((q) => ({ alias: q.alias, nickname: q.nickname, seat: q.request!.seat, stack: q.request!.stack, away: q.request!.away }))
      : [];
    const chipRequests = manages(p)
      ? [...this.participants.values()].filter((q) => q.chipRequest !== null && q.seat !== null).map((q) => ({ alias: q.alias, nickname: q.nickname, seat: q.seat!, amount: q.chipRequest! }))
      : [];
    const idle = !this.handRunning();
    return {
      ...(this.fairness && hand ? { fairness: this.fairness } : {}),
      ...(this.nextFair && this.nextFair.hand === this.handNumber + 1 && !this.ended ? { fairnessNext: this.nextFairView() } : {}),
      // A claim about the whole session ("each of these decks was locked"), so every hand must have used it: not just
      // the setting now, which may have been turned on or off since (owner, 2026-12-16: keep the claims honest).
      ...(!this.uncheckableHand && (this.deps.fairness || (this.ended && this.handNumber > 0)) ? { shuffleVerifiable: true as const } : {}),
      protocolVersion: PROTOCOL_VERSION,
      tableId: this.id,
      name: this.name,
      config: { ...this.config, ...this.settings },
      availableVariants: [...ENABLED_VARIANTS],
      pendingSettings: this.pendingSettings,
      blinds: this.blindsView(),
      rit: hand && hand.status === "RIT_DECISION" && this.ritDeadline !== null ? { votes: hand.ritVotes!.map((v) => ({ ...v })), deadline: this.ritDeadline } : null,
      discard: hand && hand.status === "DISCARD" && this.discardDeadline !== null ? { waiting: pendingInputs(hand).map((x) => x.seat), deadline: this.discardDeadline } : null,
      bombPotNext: this.bombPotNext,
      jackpot: this.settings.jackpot || this.jackpotBalance > 0 ? { balance: this.jackpotBalance } : null,
      jackpotHit: this.jackpotHit && this.jackpotHit.handNumber === this.handNumber ? this.jackpotHit : null,
      highHand: this.settings.highHand && this.highHand && this.highHand.value >= HIGH_HAND_ANNOUNCE_MIN ? { nickname: this.highHand.nickname, handName: this.highHand.handName, cards: this.highHand.cards, handNumber: this.highHand.handNumber } : null,
      status: this.handRunning() ? "RUNNING" : "WAITING",
      started: this.started,
      handNumber: this.handNumber,
      nextHandAt: this.paused || this.ended || this.pausePending || this.endPending ? null : this.nextHandAt,
      you: {
        alias: p.alias,
        nickname: p.nickname,
        isHost: p.isHost,
        account: p.account,
        seat: p.seat,
        pendingChips: p.pendingChips,
        chipRequest: p.chipRequest,
        request: p.request ? { seat: p.request.seat, stack: p.request.stack } : null,
        handLabel,
        handBest,
        timeBankSec: bankLeft,
        isCohost: p.isCohost,
        canManage: manages(p),
        muted: p.muted,
        canChat: this.chatBlock(p).ok,
        discardPending: Boolean(viewerSeat !== null && hand?.status === "DISCARD" && pendingInputs(hand).some((x) => x.seat === viewerSeat)),
        ritPending: Boolean(viewerSeat !== null && hand?.status === "RIT_DECISION" && hand.ritVotes!.some((v) => v.seat === viewerSeat && v.vote === null)),
        sitOutReason: p.sitOutReason,
        canShow: Boolean(viewerSeat !== null && hand?.status === "POST_HAND" && hand.modifiers.showCards && canStillShow(hand, viewerSeat)),
        canRabbit: Boolean(viewerSeat !== null && hand?.status === "POST_HAND" && hand.modifiers.rabbitHunt && !hand.rabbit && rabbitAvailable(hand)),
      },
      players: manages(p) ? this.playerList(seats) : [],
      requests,
      chipRequests,
      paused: this.paused,
      pausedAt: this.paused ? this.pausedAt : null,
      pauseReason: this.paused ? this.pauseReason : null,
      pausePending: this.pausePending,
      ended: this.ended,
      canShuffle: manages(p) && !this.started && idle && this.seats.filter((s) => s !== null).length >= 2,
      seats,
      hand: handView
        ? {
            variant: handView.variant,
            street: handView.street,
            status: handView.status,
            button: handView.button,
            sbSeat: handView.sbSeat,
            bbSeat: handView.bbSeat,
            boards: handView.boards,
            currentBet: handView.currentBet,
            potTotal: handView.potTotal,
            pots: handView.pots,
            toAct: handView.toAct,
            acted: handView.acted,
            seats: handView.seats,
            result: handView.result,
            secondRun: handView.secondRun,
            rabbit: handView.rabbit,
            bombPot: handView.bombPot,
            bounty: handView.bounty,
          }
        : null,
      turn,
      legal,
      canStart: manages(p) && idle && !this.paused && !this.ended && this.nextHandTimer === null && this.eligible().length >= 2,
      cues: this.pendingCues,
    };
  }

  private blindsView(): TableView["blinds"] {
    const b = this.currentBlinds();
    const minutes = this.settings.blindLevelMinutes * 60_000;
    const nextLevelAt = this.settings.blindLevels && this.levelRunningSince !== null && !this.ended ? this.deps.clock.now() + (minutes - (this.levelElapsed() % minutes)) : null;
    return { level: b.level + 1, smallBlind: b.smallBlind, bigBlind: b.bigBlind, ante: b.ante, nextLevelAt };
  }

  private playerList(seats: readonly SeatSlot[]): ParticipantView[] {
    const out: ParticipantView[] = [];
    for (const q of this.participants.values()) {
      if (q.removed) continue;
      const slot = q.seat !== null ? seats[q.seat - 1]?.player : null;
      const status: ParticipantView["status"] = slot ? (slot.status === "SITTING_OUT" ? "AWAY" : slot.status === "BUSTED" ? "BUSTED" : "PLAYING") : q.request ? "REQUESTED" : "WATCHING";
      out.push({ alias: q.alias, nickname: q.nickname, seat: q.seat, stack: slot?.stack ?? 0, status, connected: this.online(q), isHost: q.isHost, isCohost: q.isCohost, muted: q.muted, account: q.account });
    }
    return out.sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99));
  }

  broadcast(): void {
    // Players' seeds: the next hand's round is open (its server commitment shown) before anyone can commit to it.
    this.ensureNextFair();
    // Chip-moving changes are announced only once stored (bounded wait, decision D2).
    if (this.chipsDue) this.persist();
    if (this.holds > 0) {
      this.deferredBroadcast = true;
      return;
    }
    // The ledger goes first: a client holding snapshot N then also holds the ledger as of N. (Compressed messages
    // are unpacked asynchronously, so two messages no longer land in the same tick; the order is what's kept.)
    if (this.ledgerDirty) {
      this.ledgerDirty = false;
      const view = ledgerView(this.ledger);
      for (const p of this.participants.values()) for (const s of p.sockets) this.sendLedgerTo(s, view);
    }
    this.seq += 1;
    const serverNow = this.deps.clock.now();
    for (const p of this.participants.values()) {
      if (p.sockets.size === 0) continue;
      const table = this.snapshotFor(p.alias)!;
      for (const s of p.sockets) this.sendView(s, table, serverNow);
    }
    this.pendingCues = [];
  }

  /**
   * Sends the ledger to one connection: the whole thing the first time, then only the timeline entries added since
   * (owner, 2026-12-28). The timeline is append-only, so a connection that already holds N entries needs only those
   * after N; every other field is small and resent whole.
   */
  private sendLedgerTo(conn: Connection, view: LedgerView): void {
    const have = this.sentLedger.get(conn) ?? 0;
    if (this.ledgerDeltaConns.has(conn) && have > 0 && have <= view.timeline.length) {
      conn.send({ type: "LEDGER_DELTA", from: have, ledger: { ...view, timeline: view.timeline.slice(have) } });
    } else {
      conn.send({ type: "LEDGER", ledger: view });
    }
    this.sentLedger.set(conn, view.timeline.length);
  }

  /**
   * Sends a connection the table: only what changed since its last snapshot (SNAPSHOT_DIFF), or the whole view the first
   * time, after RESYNC, or when most of it changed (a delta that big saves nothing).
   */
  private sendView(s: Connection, table: TableView, serverNow: number): void {
    const last = this.sentViews.get(s);
    let ops = last ? diffJson(last.view, table) : null;
    // Fairness (security.md §3.4): a player's own hand label and best five must not reveal their cards through the size
    // or the presence of their delta op. So the decision to resend them is driven only by PUBLIC state — the hand's
    // number, street and board, and the viewer's own (public) discard action, the same for everyone — never by the
    // player's own label changing. On a public change both are resent whole at their fixed width (and never
    // compressed); between public changes neither is sent. A private label change never reaches the wire on its own.
    // The one deliberate exception is a Pineapple discard (see publicHandSig): the whole table discards, so refreshing
    // the label then is both correct and safe. The label is otherwise constant within a street, so the client is never
    // left stale across one.
    if (ops) {
      ops = ops.filter((op) => !(op[0][0] === "you" && (op[0][1] === "handLabel" || op[0][1] === "handBest")));
      if (table.you.handLabel !== null && (!last || publicHandSig(last.view) !== publicHandSig(table))) {
        ops.push([["you", "handLabel"], table.you.handLabel], [["you", "handBest"], table.you.handBest ?? null]);
      }
    }
    if (last && ops && ops.length <= MAX_DIFF_OPS) s.send({ type: "SNAPSHOT_DIFF", seq: this.seq, base: last.seq, serverNow, ops });
    else s.send({ type: "SNAPSHOT", seq: this.seq, serverNow, table });
    this.sentViews.set(s, { seq: this.seq, view: structuredClone(table) });
  }

  /** RESYNC: this connection's view (or its ledger) is out of step; it gets the whole table and the whole ledger now. */
  resync(alias: string, s: Connection): void {
    this.sentViews.delete(s);
    this.sentLedger.delete(s); // the next ledger it gets is the whole thing, not a delta it can't attach
    this.sendLedgerTo(s, ledgerView(this.ledger));
    const table = this.snapshotFor(alias);
    if (table) this.sendView(s, table, this.deps.clock.now());
  }

  /**
   * Emoji reaction or quick phrase (P12, NEW): seated players only, fixed sets, one per REACTION_COOLDOWN_MS. Not
   * logged (like chat).
   */
  react(alias: string, r: { emoji: Reaction } | { phrase: QuickPhrase }): Outcome {
    const p = this.participants.get(alias);
    if (!p || p.seat === null) return no("NOT_SEATED", "Take a seat to react.");
    const now = this.deps.clock.now();
    if (now - p.lastReactionAt < REACTION_COOLDOWN_MS - REACTION_GRACE_MS) return no("RATE_LIMITED", "One reaction every 2 seconds.");
    p.lastReactionAt = now;
    const id = `r${++this.reactionSeq}`;
    this.sendAll("phrase" in r ? { type: "REACTION", id, seat: p.seat, phrase: r.phrase } : { type: "REACTION", id, seat: p.seat, emoji: r.emoji });
    return ok;
  }

  /** Stops every timer for good (server shutdown or retirement, tests): the table does nothing more. */
  dispose(): void {
    this.disposed = true;
    for (const handle of this.liveTimers) this.deps.timers.clearTimeout(handle);
    this.liveTimers.clear();
    this.turnTimer = null;
    this.nextHandTimer = null;
    this.closeCommitsTimer = null;
    this.revealWaitTimer = null;
    this.idleTimer = null;
    this.hostAwayTimer = null;
    this.noHandTimer = null;
    this.noSeatTimer = null;
    this.dbStallTimer = null;
  }
}

/** Host or co-host. */
function manages(p: Participant): boolean {
  return p.isHost || p.isCohost;
}

const onOff = (v: unknown) => (v ? "on" : "off");
const LABEL: Record<keyof TableSettings, string> = {
  autoApprove: "auto-approve for seat requests",
  showHandStrength: '"show my hand strength"',
  chatEnabled: "chat",
  guestChat: "guest chat",
  spectatorChat: "spectator chat",
  liveLog: "the live log",
  allowRebuys: "rebuys",
  approveAddedChips: "approval for added chips",
  variant: "the game",
  smallBlind: "the small blind",
  bigBlind: "the big blind",
  ante: "the ante",
  minBuyIn: "the minimum buy-in",
  actionTimeoutSec: "the decision time",
  timeBankSec: "the time bank",
  timeBankRefillHands: "the time bank refill",
  pace: "the pace",
  dealToAway: "dealing to away players",
  runItTwice: "run it twice",
  rabbitHunt: "rabbit hunting",
  showCards: "show cards",
  revealAllIn: "revealing hands at an all-in",
  bounty72: "the 7-2 bounty",
  bombPotEvery: "automatic bomb pots",
  bombPotBB: "the bomb pot size",
  bombPotDoubleBoard: "double-board bomb pots",
  jackpot: "the bad beat jackpot",
  jackpotDropBB: "the jackpot drop",
  jackpotCapBB: "the jackpot cap",
  badBeatQualifier: "the bad beat qualifier",
  jackpotMinDealtIn: "the bad beat minimum players",
  highHand: "the high hand",
  blindLevels: "rising blinds",
  blindLevelMinutes: "the blind level length",
};
const QUALIFIER_TEXT = { ACES_FULL: "aces full or better", QUAD_EIGHTS: "four eights or better", STRAIGHT_FLUSH: "a straight flush or better" } as const;

/** Notice text for a settings change, e.g. "turned run it twice on", "set the big blind to 4". */
function settingText<K extends keyof TableSettings>(k: K, v: TableSettings[K]): string {
  if (k === "guestChat") return v ? "let everyone chat" : "limited chat to the host and co-hosts";
  if (k === "spectatorChat") return v ? "let spectators chat" : "limited chat to seated players";
  if (typeof v === "boolean") return `turned ${LABEL[k]} ${onOff(v)}`;
  if (k === "bounty72" || k === "bombPotEvery") return v === 0 ? `turned ${LABEL[k]} off` : k === "bounty72" ? `set the 7-2 bounty to ${v}` : `set a bomb pot every ${v} hands`;
  if (k === "badBeatQualifier") return `set the bad beat qualifier to ${QUALIFIER_TEXT[v as keyof typeof QUALIFIER_TEXT]}`;
  if (k === "pace") return `set the pace to ${String(v).charAt(0)}${String(v).slice(1).toLowerCase()}`;
  const unit = k === "actionTimeoutSec" || k === "timeBankSec" ? " s" : k === "blindLevelMinutes" ? " minutes" : k === "bombPotBB" || k === "jackpotDropBB" || k === "jackpotCapBB" ? " BB" : k === "timeBankRefillHands" ? " hands" : "";
  return `set ${LABEL[k]} to ${String(v)}${unit}`;
}

/** Cross-field rules the per-key ranges cannot express. Returns an error message or null. */
export function crossCheck(t: TableSettings): string | null {
  if (t.bigBlind < t.smallBlind) return "The big blind must be at least the small blind.";
  if (t.ante > t.bigBlind) return "The ante cannot be more than the big blind.";
  if (t.minBuyIn < t.bigBlind) return "The minimum buy-in must be at least the big blind.";
  if (!ENABLED_VARIANTS.includes(t.variant)) return "That game is not available yet.";
  return null;
}

/** The viewer's own made hand (amended INV-8), by the variant's hand-use rule; one label per board. */
/**
 * A signature of a view's PUBLIC hand state — the hand number, its street/status, each board's length and whether it is
 * a bomb pot — all of which every player sees alike. sendView resends a player's own hand label and best five only when
 * this changes, so the timing of those ops never depends on the player's own cards (security.md §3.4).
 *
 * The viewer's own discard-pending flag is part of it too: a Pineapple discard changes the viewer's own label (three
 * cards become two), and it must refresh the instant they discard, not wait for the flop. That is safe to key on
 * because discarding is a public action the whole table takes — the waiting list shrinks for everyone to see — so when
 * a label op is sent reveals nothing a player's own cards do not already; only the label's length would, and the mask
 * holds that fixed.
 */
function publicHandSig(view: TableView): string {
  const h = view.hand;
  const disc = view.you.discardPending ? ":d" : "";
  return h ? `${view.handNumber}:${h.status}:${h.boards.map((b) => b.length).join("-")}:${h.bombPot}${disc}` : `${view.handNumber}:none`;
}

function handLabelFor(hand: HandState, hole: readonly Card[]): string | null {
  const labels = hand.boards.map((b) => madeHandName(hand.handUse, hole, b));
  if (hand.boards.length === 1) return labels[0] ?? null;
  if (labels.every((l) => l === null)) return null;
  return labels.map((l, i) => `Board ${i + 1}: ${l ?? "—"}`).join(" · ");
}

/** The five cards that make the viewer's own hand, per board (same rule as handLabelFor); null before the flop. */
function handBestFor(hand: HandState, hole: readonly Card[]): (Card[] | null)[] | null {
  if (hand.boards.every((b) => b.length < 3)) return null;
  return hand.boards.map((b) => (b.length < 3 ? null : bestFive(hand.handUse, hole, b)));
}

function canStillShow(hand: HandState, seat: number): boolean {
  const st = hand.seats.find((s) => s.seat === seat);
  return Boolean(st && !st.shown && st.holeCards.some((c) => !st.shownCards.includes(c)));
}

function rabbitAvailable(hand: HandState): boolean {
  return hand.result?.endedBy === "FOLD" && hand.boards[0]!.length < 5;
}
