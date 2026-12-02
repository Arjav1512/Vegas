/**
 * Table Service for one table (architecture.md §1): seats, hand lifecycle, timers, reconnect, fan-out.
 * Server authoritative (INV-1): every hand transition goes through the engine; every client-bound hand state
 * comes from viewFor (INV-3). Frames carry per-session aliases only (security.md §7).
 */
import {
  apply,
  type ActionType,
  legalActions,
  newHand,
  nextButton,
  raisePresets,
  viewFor,
  type DomainEvent,
  type HandInput,
  type HandState,
  type Rng,
  type RuleErrorCode,
} from "@vegas/engine";
import type { Cue, ErrorCode, IntentMessage, LegalView, Reaction, SeatSlot, ServerMessage, TableView } from "@vegas/protocol";
import { PROTOCOL_VERSION, REACTION_COOLDOWN_MS } from "@vegas/protocol";
import { cuesFrom, postHandExtraMs } from "./cues";
import type { Clock, Timers } from "./clock";
import type { EventLog, NewEvent } from "./eventlog";
import { newId } from "./tokens";

export interface TableConfig {
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly maxSeats: number;
  readonly minBuyIn: number;
  readonly actionTimeoutSec: number;
  readonly betweenHandsSec: number;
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

interface Participant {
  readonly alias: string;
  readonly nickname: string;
  readonly isHost: boolean;
  seat: number | null;
  /** Stack between hands; during a hand the engine state is authoritative. */
  stack: number;
  sittingOut: boolean;
  sitOutAfterHand: boolean;
  leaveAfterHand: boolean;
  needsBigBlind: boolean;
  consecutiveTimeouts: number;
  /** Rebuys requested during a hand, added when it closes (RQ-44). */
  pendingChips: number;
  lastReactionAt: number;
  readonly sockets: Set<Connection>;
  readonly intents: Map<string, ServerMessage>;
}

const MAX_REMEMBERED_INTENTS = 200;
export const TIMEOUTS_BEFORE_SIT_OUT = 2;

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
  private readonly seats: (string | null)[];
  private hand: HandState | null = null;
  private handNumber = 0;
  private button: number | null = null;
  private started = false;
  private turnDeadline: number | null = null;
  private turnTimer: unknown = null;
  private nextHandTimer: unknown = null;
  private nextHandAt: number | null = null;
  private seq = 0;
  /** Cues for the next broadcast only (the change that is about to be shown). */
  private pendingCues: Cue[] = [];
  private reactionSeq = 0;
  private readonly sessionStream: string;

  constructor(
    readonly id: string,
    readonly name: string,
    readonly config: TableConfig,
    private readonly deps: TableDeps,
  ) {
    this.seats = new Array<string | null>(config.maxSeats).fill(null);
    this.sessionStream = `${id}:session`;
    this.record(this.sessionStream, [{ type: "SESSION_STARTED", visibility: "PUBLIC", payload: { tableId: id, name, config: { ...config, variant: "NLHE" } } }]);
  }

  // ------------------------------------------------------------ participants and connections

  addParticipant(nickname: string, isHost: boolean): string {
    const alias = newId("sp");
    this.participants.set(alias, {
      alias,
      nickname,
      isHost,
      seat: null,
      stack: 0,
      sittingOut: false,
      sitOutAfterHand: false,
      leaveAfterHand: false,
      needsBigBlind: false,
      consecutiveTimeouts: 0,
      pendingChips: 0,
      lastReactionAt: Number.NEGATIVE_INFINITY,
      sockets: new Set(),
      intents: new Map(),
    });
    this.record(this.sessionStream, [{ type: "PLAYER_JOINED", visibility: "PUBLIC", payload: { alias, nickname, isHost } }]);
    this.broadcast();
    return alias;
  }

  nicknameTaken(nickname: string): boolean {
    const n = nickname.toLocaleLowerCase();
    return [...this.participants.values()].some((p) => p.nickname.toLocaleLowerCase() === n);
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
      case "SIT":
        return this.sit(p, msg.seat, msg.buyIn);
      case "START":
        return this.start(p);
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
    }
  }

  private inLiveHand(p: Participant): boolean {
    if (!this.hand || p.seat === null || this.hand.status === "CLOSED") return false;
    return this.hand.seats.some((s) => s.seat === p.seat);
  }

  private sit(p: Participant, seat: number, buyIn: number): Outcome {
    if (p.seat !== null) return no("ALREADY_SEATED", "You already have a seat.");
    if (seat < 1 || seat > this.config.maxSeats) return no("VALIDATION", "That seat does not exist.");
    if (this.seats[seat - 1] !== null) return no("SEAT_TAKEN", "That seat is taken.");
    if (buyIn < this.config.minBuyIn) return no("BUY_IN_TOO_SMALL", `Buy in with at least ${this.config.minBuyIn}.`);
    this.seats[seat - 1] = p.alias;
    Object.assign(p, { seat, stack: buyIn, sittingOut: false, sitOutAfterHand: false, leaveAfterHand: false, consecutiveTimeouts: 0 });
    p.needsBigBlind = this.started && this.handNumber > 0;
    this.record(this.sessionStream, [{ type: "SEAT_TAKEN", visibility: "PUBLIC", payload: { alias: p.alias, seat, buyIn } }]);
    this.maybeResume();
    return ok;
  }

  private start(p: Participant): Outcome {
    if (!p.isHost) return no("NOT_HOST", "Only the host can start the game.");
    if (this.hand && this.hand.status !== "CLOSED") return no("HAND_IN_PROGRESS", "A hand is already in progress.");
    if (this.eligible().length < 2) return no("NOT_ENOUGH_PLAYERS", "At least two seated players with chips are needed.");
    this.started = true;
    this.cancelNextHand();
    this.startHand();
    return ok;
  }

  private act(p: Participant, handNumber: number, action: ActionType, amount: number | undefined): Outcome {
    if (p.seat === null) return no("NOT_SEATED", "Take a seat first.");
    if (!this.hand || this.hand.status !== "BETTING") return no("NO_HAND", "There is no hand to act in.");
    if (handNumber !== this.handNumber) return no("STALE_HAND", "That action was for a previous hand.");
    const input: HandInput = amount === undefined ? { type: "ACTION", seat: p.seat, action } : { type: "ACTION", seat: p.seat, action, amount };
    const r = apply(this.hand, input);
    if (!r.ok) return no(ENGINE_TO_WIRE[r.error.code], r.error.message);
    p.consecutiveTimeouts = 0;
    this.commit(r.state, r.events);
    return ok;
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
    Object.assign(p, { seat: null, stack: 0, pendingChips: 0, leaveAfterHand: false, sitOutAfterHand: false, sittingOut: false, needsBigBlind: false });
  }

  // ------------------------------------------------------------ hand lifecycle

  private eligible(): Participant[] {
    return [...this.participants.values()].filter((p) => p.seat !== null && p.stack > 0 && !p.sittingOut && !p.leaveAfterHand);
  }

  /** After the host's first Start, deal again automatically whenever two players are ready. */
  private maybeResume(): void {
    const idle = !this.hand || this.hand.status === "CLOSED";
    if (this.started && idle && this.nextHandTimer === null && this.eligible().length >= 2) this.scheduleNextHand();
  }

  private startHand(): void {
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
      this.turnDeadline = this.deps.clock.now() + this.config.actionTimeoutSec * 1000;
      const handNumber = this.handNumber;
      this.turnTimer = this.deps.timers.setTimeout(() => this.onTimeout(handNumber, seat), this.config.actionTimeoutSec * 1000);
    } else if (state.status === "POST_HAND") {
      this.scheduleNextHand(postHandExtraMs(cues));
    }
    this.broadcast();
  }

  private autoFold(seat: number): void {
    if (!this.hand) return;
    const r = apply(this.hand, { type: "ACTION", seat, action: "FOLD" });
    if (r.ok) this.commit(r.state, r.events);
  }

  private onTimeout(handNumber: number, seat: number): void {
    this.turnTimer = null;
    if (!this.hand || handNumber !== this.handNumber || this.hand.toAct !== seat) return;
    const p = this.participantAt(seat);
    if (p) {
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
      const r = apply(this.hand, { type: "CLOSE_HAND" });
      if (r.ok) {
        this.record(this.handStream(), r.events);
        this.hand = r.state;
        for (const s of r.state.seats) {
          const p = this.participantAt(s.seat);
          if (p) p.stack = s.stack;
        }
      }
    }
    for (const p of this.participants.values()) {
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
    this.startHand();
  }

  private clearTurnTimer(): void {
    if (this.turnTimer !== null) this.deps.timers.clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnDeadline = null;
  }

  private participantAt(seat: number): Participant | undefined {
    const alias = this.seats[seat - 1];
    return alias ? this.participants.get(alias) : undefined;
  }

  private record(streamId: string, events: readonly NewEvent[]): void {
    if (events.length === 0) return;
    this.deps.log.append(streamId, this.deps.log.lastSeq(streamId), events, new Date(this.deps.clock.now()).toISOString());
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
    const turn = hand && hand.status === "BETTING" && hand.toAct !== null && this.turnDeadline !== null ? { seat: hand.toAct, deadline: this.turnDeadline } : null;
    let legal: LegalView | null = null;
    if (turn && turn.seat === p.seat) {
      const la = legalActions(hand!, p.seat);
      if (la) legal = { canCheck: la.canCheck, callAmount: la.callAmount, raise: la.raise, allInTo: la.allInTo, presets: raisePresets(la) };
    }
    const idle = !hand || hand.status === "CLOSED";
    return {
      protocolVersion: PROTOCOL_VERSION,
      tableId: this.id,
      name: this.name,
      config: { variant: "NLHE", ...this.config },
      status: this.hand && this.hand.status !== "CLOSED" ? "RUNNING" : "WAITING",
      started: this.started,
      handNumber: this.handNumber,
      nextHandAt: this.nextHandAt,
      you: { alias: p.alias, nickname: p.nickname, isHost: p.isHost, seat: p.seat, pendingChips: p.pendingChips },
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
      canStart: p.isHost && idle && this.nextHandTimer === null && this.eligible().length >= 2,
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
