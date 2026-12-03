/**
 * Table Service for one table (architecture.md §1): seats and seat requests, hand lifecycle, timers and time bank,
 * pause and session end, reconnect, fan-out.
 * Server authoritative (INV-1): every hand transition goes through the engine; every client-bound hand state
 * comes from viewFor (INV-3). Frames carry per-session aliases only (security.md §7).
 */
import {
  apply,
  type ActionType,
  legalActions,
  madeHandName,
  newHand,
  nextButton,
  raisePresets,
  shuffle,
  viewFor,
  type DomainEvent,
  type HandInput,
  type HandState,
  type Rng,
  type RuleErrorCode,
} from "@vegas/engine";
import type { Cue, ErrorCode, IntentMessage, LegalView, Reaction, SeatRequestView, SeatSlot, ServerMessage, TableView } from "@vegas/protocol";
import { PROTOCOL_VERSION, REACTION_COOLDOWN_MS } from "@vegas/protocol";
import { cuesFrom, postHandExtraMs } from "./cues";
import type { Clock, Timers } from "./clock";
import type { EventLog, NewEvent } from "./eventlog";
import { emptyLedger, foldLedger, ledgerView, type LedgerState } from "./ledger";
import { newId } from "./tokens";

export interface TableConfig {
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly maxSeats: number;
  readonly minBuyIn: number;
  readonly actionTimeoutSec: number;
  readonly betweenHandsSec: number;
  /** Time bank per player and its cap, in seconds (SEAT-004); +TIME_BANK_TOPUP_SEC every `timeBankRefillHands` hands played. */
  readonly timeBankSec: number;
  readonly timeBankRefillHands: number;
}

/** Host-changeable table settings (more arrive with the settings panel). */
export interface TableSettings {
  autoApprove: boolean;
  showHandStrength: boolean;
}

export interface Connection {
  send(msg: ServerMessage): void;
}

export interface TableDeps {
  readonly rng: Rng;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly log: EventLog;
  readonly logger: (line: string) => void;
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
  readonly isHost: boolean;
  seat: number | null;
  request: SeatRequest | null;
  /** Stack between hands; during a hand the engine state is authoritative. */
  stack: number;
  sittingOut: boolean;
  sitOutAfterHand: boolean;
  leaveAfterHand: boolean;
  needsBigBlind: boolean;
  consecutiveTimeouts: number;
  /** Rebuys requested during a hand, added when it closes (RQ-44). */
  pendingChips: number;
  /** Host stack adjustments asked for during a hand this player is in: applied when it closes (E32). */
  pendingAdjust: { delta: number; reason: string; byNickname: string } | null;
  /** Seconds left in this player's time bank. */
  timeBank: number;
  handsSinceRefill: number;
  lastReactionAt: number;
  readonly sockets: Set<Connection>;
  readonly intents: Map<string, ServerMessage>;
}

const MAX_REMEMBERED_INTENTS = 200;
/** Events that change the ledger: a LEDGER frame follows the next broadcast. */
const LEDGER_EVENTS = new Set(["SEAT_TAKEN", "SEATS_SHUFFLED", "REBUY", "STACK_ADJUSTED", "HAND_CLOSED", "JACKPOT_DROP", "JACKPOT_PAID", "JACKPOT_RETURNED", "SEAT_LEFT", "SESSION_ENDED"]);
export const TIMEOUTS_BEFORE_SIT_OUT = 2;
export const TIME_BANK_TOPUP_SEC = 5;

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
};

export class Table {
  readonly participants = new Map<string, Participant>();
  readonly settings: TableSettings;
  private readonly seats: (string | null)[];
  private hand: HandState | null = null;
  private handNumber = 0;
  private button: number | null = null;
  private started = false;
  private paused = false;
  private pausePending = false;
  private ended = false;
  private endPending = false;
  private turnDeadline: number | null = null;
  private turnTimer: unknown = null;
  /** The acting player's normal timer ran out and their time bank is running. */
  private turnUsesBank = false;
  private bankStartedAt = 0;
  private nextHandTimer: unknown = null;
  private nextHandAt: number | null = null;
  private seq = 0;
  /** Cues for the next broadcast only (the change that is about to be shown). */
  private pendingCues: Cue[] = [];
  private reactionSeq = 0;
  private readonly sessionStream: string;
  /** Session ledger, folded from every recorded event (a projection of the log, LEDG-007). */
  private readonly ledger: LedgerState = emptyLedger();
  private ledgerDirty = true;

  constructor(
    readonly id: string,
    readonly name: string,
    readonly config: TableConfig,
    private readonly deps: TableDeps,
    settings: Partial<TableSettings> = {},
  ) {
    this.settings = { autoApprove: false, showHandStrength: true, ...settings };
    this.seats = new Array<string | null>(config.maxSeats).fill(null);
    this.sessionStream = `${id}:session`;
    this.record(this.sessionStream, [{ type: "SESSION_STARTED", visibility: "PUBLIC", payload: { tableId: id, name, config: { ...config, variant: "NLHE" }, settings: { ...this.settings } } }]);
  }

  // ------------------------------------------------------------ participants and connections

  addParticipant(nickname: string, isHost: boolean): string {
    const alias = newId("sp");
    this.participants.set(alias, {
      alias,
      nickname,
      isHost,
      seat: null,
      request: null,
      stack: 0,
      sittingOut: false,
      sitOutAfterHand: false,
      leaveAfterHand: false,
      needsBigBlind: false,
      consecutiveTimeouts: 0,
      pendingChips: 0,
      pendingAdjust: null,
      timeBank: this.config.timeBankSec,
      handsSinceRefill: 0,
      lastReactionAt: Number.NEGATIVE_INFINITY,
      sockets: new Set(),
      intents: new Map(),
    });
    this.record(this.sessionStream, [{ type: "PLAYER_JOINED", visibility: "PUBLIC", payload: { alias, isHost } }]);
    this.broadcast();
    return alias;
  }

  nicknameTaken(nickname: string, except?: string): boolean {
    const n = nickname.toLocaleLowerCase();
    return [...this.participants.values()].some((p) => p.alias !== except && p.nickname !== "" && p.nickname.toLocaleLowerCase() === n);
  }

  get hostNickname(): string {
    return [...this.participants.values()].find((p) => p.isHost)?.nickname ?? "";
  }

  get freeSeats(): number {
    return this.seats.filter((s) => s === null).length;
  }

  connect(alias: string, conn: Connection): void {
    const p = this.participants.get(alias);
    if (!p) return;
    p.sockets.add(conn);
    conn.send({ type: "WELCOME", you: { alias, nickname: p.nickname, isHost: p.isHost } });
    conn.send({ type: "LEDGER", ledger: ledgerView(this.ledger) });
    this.broadcast();
  }

  disconnect(alias: string, conn: Connection): void {
    const p = this.participants.get(alias);
    if (!p) return;
    p.sockets.delete(conn);
    this.broadcast();
  }

  // ------------------------------------------------------------ intents

  /** Handles one client intent; replies ACK or REJECT. Same intentId → same reply, applied once (security.md §7). */
  handle(alias: string, msg: IntentMessage): ServerMessage {
    const p = this.participants.get(alias);
    if (!p) return { type: "REJECT", intentId: msg.intentId, code: "UNAUTHENTICATED", message: "Unknown player." };
    const seen = p.intents.get(msg.intentId);
    if (seen) return seen;
    const seqBefore = this.seq;
    const outcome = this.dispatch(p, msg);
    const reply: ServerMessage = outcome.ok
      ? { type: "ACK", intentId: msg.intentId }
      : { type: "REJECT", intentId: msg.intentId, code: outcome.code, message: outcome.message };
    p.intents.set(msg.intentId, reply);
    if (p.intents.size > MAX_REMEMBERED_INTENTS) p.intents.delete(p.intents.keys().next().value!);
    if (outcome.ok && this.seq === seqBefore) this.broadcast();
    return reply;
  }

  private dispatch(p: Participant, msg: IntentMessage): Outcome {
    switch (msg.type) {
      case "REQUEST_SEAT":
        return this.requestSeat(p, msg.seat, msg.nickname, msg.stack, msg.away);
      case "CANCEL_SEAT_REQUEST":
        return this.cancelRequest(p);
      case "ANSWER_SEAT_REQUEST":
        return this.answerRequest(p, msg.alias, msg.accept, msg.stack, msg.autoApprove);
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
      case "SIT_IN":
        return this.sitIn(p);
      case "LEAVE_SEAT":
        return this.leaveSeat(p);
      case "REBUY":
        return this.rebuy(p, msg.amount);
      case "ADJUST_STACK":
        return this.adjustStack(p, msg.alias, msg.stack, msg.reason);
    }
  }

  private inLiveHand(p: Participant): boolean {
    if (!this.hand || p.seat === null || this.hand.status === "CLOSED") return false;
    return this.hand.seats.some((s) => s.seat === p.seat);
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
    if (stack < this.config.minBuyIn) return no("BUY_IN_TOO_SMALL", `Bring at least ${this.config.minBuyIn}.`);
    if (this.nicknameTaken(nickname, p.alias)) return no("NICKNAME_TAKEN", "Someone at this table already uses that nickname.");
    p.nickname = nickname;
    if (p.isHost || this.settings.autoApprove) {
      this.seatPlayer(p, seat, stack, away, p.isHost ? "HOST" : "AUTO");
      return ok;
    }
    p.request = { seat, stack, away };
    this.record(this.sessionStream, [{ type: "SEAT_REQUESTED", visibility: "PUBLIC", payload: { alias: p.alias, nickname, seat, stack } }]);
    return ok;
  }

  private cancelRequest(p: Participant): Outcome {
    if (!p.request) return no("NO_REQUEST", "There is no seat request to cancel.");
    p.request = null;
    this.record(this.sessionStream, [{ type: "SEAT_REQUEST_CANCELLED", visibility: "PUBLIC", payload: { alias: p.alias } }]);
    return ok;
  }

  private answerRequest(host: Participant, alias: string, accept: boolean, stack: number | undefined, autoApprove: boolean | undefined): Outcome {
    if (!host.isHost) return no("NOT_HOST", "Only the host can answer seat requests.");
    const target = this.participants.get(alias);
    if (!target?.request) return no("NO_REQUEST", "That request is no longer waiting.");
    if (stack !== undefined && stack < this.config.minBuyIn) return no("BUY_IN_TOO_SMALL", `The stack must be at least ${this.config.minBuyIn}.`);
    const req = target.request;
    target.request = null;
    if (accept) {
      this.seatPlayer(target, req.seat, stack ?? req.stack, req.away, "HOST");
    } else {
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
    if (!on) return;
    for (const q of this.participants.values()) {
      if (q.request) {
        const r = q.request;
        q.request = null;
        this.seatPlayer(q, r.seat, r.stack, r.away, "AUTO");
      }
    }
  }

  private seatPlayer(p: Participant, seat: number, stack: number, away: boolean, approvedBy: "HOST" | "AUTO"): void {
    this.seats[seat - 1] = p.alias;
    Object.assign(p, { seat, stack, sittingOut: away, sitOutAfterHand: false, leaveAfterHand: false, consecutiveTimeouts: 0, request: null });
    p.needsBigBlind = this.started && this.handNumber > 0;
    this.record(this.sessionStream, [{ type: "SEAT_TAKEN", visibility: "PUBLIC", payload: { alias: p.alias, nickname: p.nickname, seat, buyIn: stack, away, approvedBy } }]);
    this.maybeResume();
  }

  /** Host only, before the game starts: re-seats the seated players at random among their seats (server CSPRNG). */
  private shuffleSeats(p: Participant): Outcome {
    if (!p.isHost) return no("NOT_HOST", "Only the host can shuffle seats.");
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
    if (!p.isHost) return no("NOT_HOST", "Only the host can start the game.");
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    if (this.handRunning()) return no("HAND_IN_PROGRESS", "A hand is already in progress.");
    if (this.eligible().length < 2) return no("NOT_ENOUGH_PLAYERS", "At least two seated players with chips are needed.");
    this.started = true;
    this.paused = false;
    this.cancelNextHand();
    this.startHand();
    return ok;
  }

  /** Pause takes effect between hands (RQ-30): during a hand it is queued until the hand ends. */
  private pause(p: Participant): Outcome {
    if (!p.isHost) return no("NOT_HOST", "Only the host can pause the game.");
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    if (this.handRunning()) {
      this.pausePending = true; // applied when the hand closes (also during the post-hand pause)
    } else {
      this.paused = true;
      this.cancelNextHand();
    }
    this.record(this.sessionStream, [{ type: "TABLE_PAUSED", visibility: "PUBLIC", payload: { pending: this.pausePending } }]);
    return ok;
  }

  private resume(p: Participant): Outcome {
    if (!p.isHost) return no("NOT_HOST", "Only the host can resume the game.");
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    this.paused = false;
    this.pausePending = false;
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

  private finishSession(): void {
    this.ended = true;
    this.endPending = false;
    this.cancelNextHand();
    this.clearTurnTimer();
    for (const q of this.participants.values()) q.request = null;
    this.record(this.sessionStream, [
      { type: "SESSION_ENDED", visibility: "PUBLIC", payload: { stacks: [...this.participants.values()].filter((q) => q.seat !== null).map((q) => ({ alias: q.alias, stack: q.stack })) } },
    ]);
  }

  // ------------------------------------------------------------ playing

  private act(p: Participant, handNumber: number, action: ActionType, amount: number | undefined): Outcome {
    if (p.seat === null) return no("NOT_SEATED", "Take a seat first.");
    if (!this.hand || this.hand.status !== "BETTING") return no("NO_HAND", "There is no hand to act in.");
    if (handNumber !== this.handNumber) return no("STALE_HAND", "That action was for a previous hand.");
    const input: HandInput = amount === undefined ? { type: "ACTION", seat: p.seat, action } : { type: "ACTION", seat: p.seat, action, amount };
    const r = apply(this.hand, input);
    if (!r.ok) return no(ENGINE_TO_WIRE[r.error.code], r.error.message);
    if (this.turnUsesBank && this.hand.toAct === p.seat) this.spendBank(p);
    p.consecutiveTimeouts = 0;
    this.commit(r.state, r.events);
    return ok;
  }

  private spendBank(p: Participant): void {
    const used = Math.ceil((this.deps.clock.now() - this.bankStartedAt) / 1000);
    p.timeBank = Math.max(0, p.timeBank - used);
  }

  private sitOut(p: Participant): Outcome {
    if (p.seat === null) return no("NOT_SEATED", "Take a seat first.");
    if (this.inLiveHand(p)) p.sitOutAfterHand = true;
    else p.sittingOut = true;
    this.record(this.sessionStream, [{ type: "SAT_OUT", visibility: "PUBLIC", payload: { alias: p.alias } }]);
    return ok;
  }

  private sitIn(p: Participant): Outcome {
    if (p.seat === null) return no("NOT_SEATED", "Take a seat first.");
    const wasOut = p.sittingOut;
    Object.assign(p, { sittingOut: false, sitOutAfterHand: false, consecutiveTimeouts: 0 });
    if (wasOut) p.needsBigBlind = this.started && this.handNumber > 0;
    this.record(this.sessionStream, [{ type: "SAT_IN", visibility: "PUBLIC", payload: { alias: p.alias } }]);
    this.maybeResume();
    return ok;
  }

  private leaveSeat(p: Participant): Outcome {
    if (p.seat === null) return no("NOT_SEATED", "You are not seated.");
    const live = this.hand?.status === "BETTING" ? this.hand.seats.find((s) => s.seat === p.seat) : undefined;
    if (live && !live.folded) {
      p.leaveAfterHand = true;
      if (this.hand!.toAct === p.seat) this.autoFold(p.seat);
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
   * Adds chips: any number of times, any amount at or above the min buy-in, no maximum (RQ-44).
   * Between hands the chips are added at once; during a hand they are queued and added when it closes.
   */
  private rebuy(p: Participant, amount: number): Outcome {
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    if (p.seat === null) return no("NOT_SEATED", "Take a seat first.");
    if (amount < this.config.minBuyIn) return no("BUY_IN_TOO_SMALL", `Add at least ${this.config.minBuyIn}.`);
    if (this.inLiveHand(p)) {
      p.pendingChips += amount;
      this.record(this.sessionStream, [{ type: "REBUY_QUEUED", visibility: "PUBLIC", payload: { alias: p.alias, amount } }]);
      return ok;
    }
    this.addChips(p, amount);
    this.maybeResume();
    return ok;
  }

  /**
   * Host stack adjustment with a mandatory reason (HOST-005, RQ-28): sets a seated player's stack. It counts as a
   * buy-in correction so the ledger stays zero-sum, and everyone is told. For a player in the running hand it is
   * applied when the hand closes (E32), as the same change in chips.
   */
  private adjustStack(by: Participant, alias: string, stack: number, reason: string): Outcome {
    if (!by.isHost) return no("NOT_HOST", "Only the host can change stacks.");
    if (this.ended) return no("SESSION_ENDED", "This session has ended.");
    const target = this.participants.get(alias);
    if (!target || target.seat === null) return no("NOT_SEATED", "That player is not seated.");
    const live = this.inLiveHand(target) ? this.hand!.seats.find((s) => s.seat === target.seat)!.stack : target.stack;
    const delta = stack - live;
    if (delta === 0) return no("NO_CHANGE", "That is already their stack.");
    const byNickname = by.nickname || "Host";
    if (this.inLiveHand(target)) {
      const prev = target.pendingAdjust?.delta ?? 0;
      target.pendingAdjust = { delta: prev + delta, reason, byNickname };
      this.notifyAll(`${byNickname} will set ${target.nickname}'s stack to ${stack} after this hand (${reason}).`);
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
    this.notifyAll(`${byNickname} set ${target.nickname}'s stack from ${from} to ${to} (${reason}).`);
    this.maybeResume();
  }

  private addChips(p: Participant, amount: number): void {
    const wasBusted = p.stack === 0;
    p.stack += amount;
    if (wasBusted) {
      Object.assign(p, { sittingOut: false, consecutiveTimeouts: 0 });
      p.needsBigBlind = this.started && this.handNumber > 0;
    }
    this.record(this.sessionStream, [{ type: "REBUY", visibility: "PUBLIC", payload: { alias: p.alias, amount } }]);
  }

  private vacate(p: Participant): void {
    if (p.seat !== null) this.seats[p.seat - 1] = null;
    this.record(this.sessionStream, [{ type: "SEAT_LEFT", visibility: "PUBLIC", payload: { alias: p.alias, stack: p.stack } }]);
    Object.assign(p, { seat: null, stack: 0, pendingChips: 0, pendingAdjust: null, leaveAfterHand: false, sitOutAfterHand: false, sittingOut: false, needsBigBlind: false });
  }

  // ------------------------------------------------------------ hand lifecycle

  private eligible(): Participant[] {
    return [...this.participants.values()].filter((p) => p.seat !== null && p.stack > 0 && !p.sittingOut && !p.leaveAfterHand);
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
    const players = this.eligible().sort((a, b) => a.seat! - b.seat!);
    if (players.length < 2) {
      this.hand = null;
      this.broadcast();
      return;
    }
    const seatNums = players.map((p) => p.seat!);
    const button = nextButton(seatNums, this.button);
    const order = [...seatNums.filter((s) => s > button), ...seatNums.filter((s) => s <= button)];
    const blinds = seatNums.length === 2 ? new Set([button, order[0]]) : new Set([order[0], order[1]]);
    const extra = players.filter((p) => p.needsBigBlind && !blinds.has(p.seat!)).map((p) => p.seat!);
    const r = newHand(
      { variant: "NLHE", smallBlind: this.config.smallBlind, bigBlind: this.config.bigBlind, ante: 0 },
      { extraBlindPosts: extra },
      players.map((p) => ({ seat: p.seat!, stack: p.stack })),
      button,
      this.deps.rng,
    );
    if (!r.ok) {
      this.deps.logger(`[vegas] table ${this.id}: could not start hand (${r.error.code})`);
      this.hand = null;
      this.broadcast();
      return;
    }
    this.button = button;
    this.handNumber += 1;
    for (const p of players) p.needsBigBlind = false;
    this.hand = null;
    this.commit(r.state, r.events);
  }

  private handStream(): string {
    return `${this.id}:hand:${this.handNumber}`;
  }

  /** Persists engine events (append before ACK, NFR-005), installs the new state and re-arms timers. */
  private commit(state: HandState, events: readonly DomainEvent[]): void {
    this.record(this.handStream(), events);
    this.hand = state;
    const cues = cuesFrom(events);
    this.pendingCues.push(...cues);
    this.clearTurnTimer();
    if (state.status === "BETTING" && state.toAct !== null) {
      const seat = state.toAct;
      const actor = this.participantAt(seat);
      if (actor?.leaveAfterHand) {
        this.autoFold(seat);
        return;
      }
      this.armTimer(seat, this.config.actionTimeoutSec * 1000, false);
    } else if (state.status === "POST_HAND") {
      // Always show the result; a pending pause or end applies when the hand closes.
      this.scheduleNextHand(postHandExtraMs(cues));
    }
    this.broadcast();
  }

  private armTimer(seat: number, ms: number, bank: boolean): void {
    this.turnUsesBank = bank;
    if (bank) this.bankStartedAt = this.deps.clock.now();
    this.turnDeadline = this.deps.clock.now() + ms;
    const handNumber = this.handNumber;
    this.turnTimer = this.deps.timers.setTimeout(() => this.onTimeout(handNumber, seat), ms);
  }

  private autoFold(seat: number): void {
    if (!this.hand) return;
    const r = apply(this.hand, { type: "ACTION", seat, action: "FOLD" });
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
      if (p.consecutiveTimeouts >= TIMEOUTS_BEFORE_SIT_OUT) p.sitOutAfterHand = true;
    }
    const r = apply(this.hand, { type: "TIMEOUT", seat });
    if (r.ok) this.commit(r.state, r.events);
  }

  private scheduleNextHand(extraMs = 0): void {
    this.cancelNextHand();
    const ms = this.config.betweenHandsSec * 1000 + extraMs;
    this.nextHandAt = this.deps.clock.now() + ms;
    this.nextHandTimer = this.deps.timers.setTimeout(() => this.closeAndContinue(), ms);
  }

  private cancelNextHand(): void {
    if (this.nextHandTimer !== null) this.deps.timers.clearTimeout(this.nextHandTimer);
    this.nextHandTimer = null;
    this.nextHandAt = null;
  }

  private closeAndContinue(): void {
    this.nextHandTimer = null;
    this.nextHandAt = null;
    if (this.hand && this.hand.status === "POST_HAND") {
      const dealt = new Set(this.hand.seats.map((s) => s.seat));
      const r = apply(this.hand, { type: "CLOSE_HAND" });
      if (r.ok) {
        this.record(this.handStream(), r.events);
        // Marks where the hand closed in the session stream, so the ledger can be rebuilt in order (LEDG-007).
        this.record(this.sessionStream, [{ type: "HAND_ENDED", visibility: "PUBLIC", payload: { handNumber: this.handNumber } }]);
        this.hand = r.state;
        for (const s of r.state.seats) {
          const p = this.participantAt(s.seat);
          if (p) p.stack = s.stack;
        }
      }
      for (const p of this.participants.values()) {
        if (p.seat === null || !dealt.has(p.seat)) continue;
        p.handsSinceRefill += 1;
        if (p.handsSinceRefill >= this.config.timeBankRefillHands) {
          p.timeBank = Math.min(this.config.timeBankSec, p.timeBank + TIME_BANK_TOPUP_SEC);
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
      if (p.pendingChips > 0 && p.seat !== null && !p.leaveAfterHand) {
        this.addChips(p, p.pendingChips);
        p.pendingChips = 0;
      }
      if (p.leaveAfterHand) this.vacate(p);
      else if (p.sitOutAfterHand) {
        p.sittingOut = true;
        p.sitOutAfterHand = false;
      }
    }
    if (this.endPending) {
      this.finishSession();
      this.broadcast();
      return;
    }
    if (this.pausePending) {
      this.paused = true;
      this.pausePending = false;
      this.broadcast();
      return;
    }
    this.startHand();
  }

  private clearTurnTimer(): void {
    if (this.turnTimer !== null) this.deps.timers.clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnDeadline = null;
    this.turnUsesBank = false;
  }

  private participantAt(seat: number): Participant | undefined {
    const alias = this.seats[seat - 1];
    return alias ? this.participants.get(alias) : undefined;
  }

  private record(streamId: string, events: readonly NewEvent[]): void {
    if (events.length === 0) return;
    const stored = this.deps.log.append(streamId, this.deps.log.lastSeq(streamId), events, new Date(this.deps.clock.now()).toISOString());
    for (const ev of stored) {
      foldLedger(this.ledger, ev);
      if (LEDGER_EVENTS.has(ev.type)) this.ledgerDirty = true;
    }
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
    const viewerSeat = hand && p.seat !== null && hand.seats.some((s) => s.seat === p.seat) ? p.seat : null;
    const handView = hand ? viewFor(hand, viewerSeat) : null;
    const seats: SeatSlot[] = this.seats.map((a, i) => {
      const seat = i + 1;
      const occ = a ? this.participants.get(a) : undefined;
      if (!occ) return { seat, player: null };
      const inHand = handView?.seats.find((s) => s.seat === seat);
      const stack = inHand && hand!.status !== "CLOSED" ? inHand.stack : occ.stack;
      const status = occ.sittingOut ? "SITTING_OUT" : stack === 0 && !inHand ? "BUSTED" : "ACTIVE";
      return { seat, player: { alias: occ.alias, nickname: occ.nickname, stack, status, connected: occ.sockets.size > 0, isHost: occ.isHost, inHand: Boolean(inHand) } };
    });
    const turn =
      hand && hand.status === "BETTING" && hand.toAct !== null && this.turnDeadline !== null ? { seat: hand.toAct, deadline: this.turnDeadline, timeBank: this.turnUsesBank } : null;
    let legal: LegalView | null = null;
    if (turn && turn.seat === p.seat) {
      const la = legalActions(hand!, p.seat);
      if (la) legal = { canCheck: la.canCheck, callAmount: la.callAmount, raise: la.raise, allInTo: la.allInTo, presets: raisePresets(la) };
    }
    // Own made hand only (amended INV-8): computed from the viewer's own cards and the public board.
    let handLabel: string | null = null;
    if (this.settings.showHandStrength && hand && viewerSeat !== null && hand.status !== "CLOSED") {
      const own = hand.seats.find((s) => s.seat === viewerSeat)!;
      if (!own.folded) handLabel = madeHandName(hand.handUse, own.holeCards, hand.boards[0] ?? []);
    }
    const bankLeft = turn?.timeBank && turn.seat === p.seat ? Math.max(0, Math.ceil((turn.deadline - this.deps.clock.now()) / 1000)) : p.timeBank;
    const requests: SeatRequestView[] = p.isHost
      ? [...this.participants.values()].filter((q) => q.request).map((q) => ({ alias: q.alias, nickname: q.nickname, seat: q.request!.seat, stack: q.request!.stack, away: q.request!.away }))
      : [];
    const idle = !this.handRunning();
    return {
      protocolVersion: PROTOCOL_VERSION,
      tableId: this.id,
      name: this.name,
      config: { variant: "NLHE", ...this.config, ...this.settings },
      status: this.handRunning() ? "RUNNING" : "WAITING",
      started: this.started,
      handNumber: this.handNumber,
      nextHandAt: this.paused || this.ended || this.pausePending || this.endPending ? null : this.nextHandAt,
      you: { alias: p.alias, nickname: p.nickname, isHost: p.isHost, seat: p.seat, pendingChips: p.pendingChips, request: p.request ? { seat: p.request.seat, stack: p.request.stack } : null, handLabel, timeBankSec: bankLeft },
      requests,
      paused: this.paused,
      pausePending: this.pausePending,
      ended: this.ended,
      canShuffle: p.isHost && !this.started && idle && this.seats.filter((s) => s !== null).length >= 2,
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
            seats: handView.seats,
            result: handView.result,
          }
        : null,
      turn,
      legal,
      canStart: p.isHost && idle && !this.paused && !this.ended && this.nextHandTimer === null && this.eligible().length >= 2,
      cues: this.pendingCues,
    };
  }

  broadcast(): void {
    this.seq += 1;
    const serverNow = this.deps.clock.now();
    for (const p of this.participants.values()) {
      if (p.sockets.size === 0) continue;
      const table = this.snapshotFor(p.alias)!;
      for (const s of p.sockets) s.send({ type: "SNAPSHOT", seq: this.seq, serverNow, table });
    }
    this.pendingCues = [];
    if (this.ledgerDirty) {
      this.ledgerDirty = false;
      const msg: ServerMessage = { type: "LEDGER", ledger: ledgerView(this.ledger) };
      for (const p of this.participants.values()) for (const s of p.sockets) s.send(msg);
    }
  }

  /** Emoji reaction: seated players only, fixed set, one per REACTION_COOLDOWN_MS. Not logged (like chat). */
  react(alias: string, emoji: Reaction): Outcome {
    const p = this.participants.get(alias);
    if (!p || p.seat === null) return no("NOT_SEATED", "Take a seat to react.");
    const now = this.deps.clock.now();
    if (now - p.lastReactionAt < REACTION_COOLDOWN_MS) return no("RATE_LIMITED", "One reaction every 2 seconds.");
    p.lastReactionAt = now;
    const msg: ServerMessage = { type: "REACTION", id: `r${++this.reactionSeq}`, seat: p.seat, emoji };
    for (const q of this.participants.values()) for (const s of q.sockets) s.send(msg);
    return ok;
  }

  /** Stops timers (server shutdown, tests). */
  dispose(): void {
    this.clearTurnTimer();
    this.cancelNextHand();
  }
}
