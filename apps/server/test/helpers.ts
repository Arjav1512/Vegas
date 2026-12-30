import type { AddressInfo } from "node:net";
import type { Rng } from "@vegas/engine";
import { applyDiff, type ClientMessage, type CreateTableRequest, type LedgerView, type ServerMessage, type TableView } from "@vegas/protocol";
import { inflateRawSync } from "node:zlib";
import WebSocket from "ws";
import { carriesCards } from "../src/wire";
import { createApp, type App, type AppDeps } from "../src/app";
import type { Clock, Timers } from "../src/clock";
import { InMemoryEventLog } from "../src/eventlog";
import type { LoadedTable, Store } from "../src/persist/store";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";

/** Deterministic clock + timers: time moves only when a test calls advance(). */
export class ManualTime implements Clock, Timers {
  private t = Date.UTC(2026, 11, 2, 20, 0, 0);
  private nextId = 1;
  private tasks: { id: number; at: number; fn: () => void }[] = [];
  now(): number {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number): unknown {
    const id = this.nextId++;
    this.tasks.push({ id, at: this.t + ms, fn });
    return id;
  }
  clearTimeout(handle: unknown): void {
    this.tasks = this.tasks.filter((x) => x.id !== handle);
  }
  /** How long until the next timer fires (pace.test.ts goes from moment to moment, to the millisecond). */
  untilNext(): number {
    return Math.min(...this.tasks.map((x) => x.at)) - this.t;
  }
  /** Timers waiting to fire (tests wait for one to be set before advancing, instead of sleeping). */
  pending(): number {
    return this.tasks.length;
  }
  advance(ms: number): void {
    const target = this.t + ms;
    for (;;) {
      const due = this.tasks.filter((x) => x.at <= target).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      this.tasks = this.tasks.filter((x) => x.id !== due.id);
      this.t = due.at;
      due.fn();
    }
    this.t = target;
  }
}

/** Waits for a condition the server reaches on its own (no client frame to wait on), one event-loop turn at a time. */
export async function waitFor(cond: () => boolean, label: string, timeoutMs = 3000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (!cond()) {
    if (Date.now() > until) throw new Error(`timed out waiting for ${label}`);
    await new Promise((r) => setImmediate(r));
  }
}

/**
 * Waits until the server has handled a client's close: that participant has no connection left. Waiting for "any new
 * snapshot" instead can be satisfied by one still in flight, and a clock advanced before the close is handled leaves
 * the timers the close arms (the "disconnected" grace, the host hand-over) in the future.
 */
export async function closeHandled(srv: TestServer, tableId: string, alias: string): Promise<void> {
  await waitFor(() => srv.app.registry.table(tableId)?.participants.get(alias)?.sockets.size === 0, `${alias}'s close handled`);
}

export interface TestServer {
  app: App;
  time: ManualTime;
  log: InMemoryEventLog;
  base: string;
  port: number;
  close(): Promise<void>;
}

export async function startServer(
  rng: Rng = seededRng(7),
  opts: { store?: Store; restore?: readonly LoadedTable[] | Promise<readonly LoadedTable[]>; time?: ManualTime; deps?: Partial<Omit<AppDeps, "rng" | "store" | "restore">> } = {},
): Promise<TestServer> {
  const time = opts.time ?? new ManualTime();
  const log = new InMemoryEventLog();
  // Hands play without their pauses, step by step; pace.test.ts tests the pauses (deps: { pacing: true }).
  const app = createApp({ rng, clock: time, timers: time, log, retryDelayMs: () => 1, pacing: false, ...opts.deps, ...(opts.store ? { store: opts.store } : {}), ...(opts.restore ? { restore: opts.restore } : {}) });
  await new Promise<void>((r) => app.server.listen(0, "127.0.0.1", r));
  const port = (app.server.address() as AddressInfo).port;
  running.add(app);
  return {
    app,
    time,
    log,
    port,
    base: `http://127.0.0.1:${port}`,
    close: () => {
      running.delete(app);
      return app.close();
    },
  };
}

export const TABLE: CreateTableRequest = {
  tableName: "Test table",
  hostNickname: "Host",
  smallBlind: 1,
  bigBlind: 2,
  maxSeats: 6,
  minBuyIn: 40,
  actionTimeoutSec: 30,
};

export async function post(base: string, path: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

export async function get(base: string, path: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(base + path);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

/** Nickname each test token will use when it requests a seat (the server asks for it then, not at join). */
const NAMES = new Map<string, string>();

export async function createTable(base: string, overrides: Partial<CreateTableRequest> = {}) {
  const r = await post(base, "/api/tables", { ...TABLE, ...overrides });
  if (r.status !== 201) throw new Error(`create failed ${r.status} ${JSON.stringify(r.body)}`);
  const invitePath = r.body.invitePath as string;
  NAMES.set(r.body.guestToken as string, overrides.hostNickname ?? TABLE.hostNickname);
  return { tableId: r.body.tableId as string, hostToken: r.body.guestToken as string, inviteToken: invitePath.split("/").pop()! };
}

/** Follows an invite link (no details needed); `nickname` is remembered for the later seat request. */
export async function joinTable(base: string, inviteToken: string, nickname: string) {
  const r = await post(base, `/api/invites/${inviteToken}/join`, {});
  if (r.status !== 200) throw new Error(`join failed ${r.status} ${JSON.stringify(r.body)}`);
  NAMES.set(r.body.guestToken as string, nickname);
  return r.body.guestToken as string;
}

/**
 * Requests a seat and, for non-hosts, has the host accept it. Returns the request reply (ACK or REJECT).
 * With `approve: false` the request is left waiting.
 */
export async function sit(c: TestClient, seat: number, stack: number, host?: TestClient, opts: { away?: boolean; approve?: boolean; nickname?: string } = {}): Promise<ServerMessage> {
  const reply = await c.intent({ type: "REQUEST_SEAT", seat, nickname: opts.nickname ?? c.name, stack, away: opts.away ?? false });
  if (reply.type !== "ACK" || !host || host === c || opts.approve === false) return reply;
  const alias = c.latest!.you.alias;
  await host.until(() => host.latest!.requests.some((r) => r.alias === alias), "seat request reaches host");
  const answer = await host.intent({ type: "ANSWER_SEAT_REQUEST", alias, accept: true });
  if (answer.type !== "ACK") return answer;
  await c.until(() => c.latest!.you.seat === seat, "seated");
  return reply;
}

let intentCounter = 0;
type IntentInput = ClientMessage extends infer M ? (M extends { intentId: string } ? Omit<M, "intentId"> : never) : never;

/** A WebSocket client that records every frame and can await snapshots and intent replies. */
export class TestClient {
  readonly frames: ServerMessage[] = [];
  latest: TableView | null = null;
  latestSeq = 0;
  /** D7: how many messages came compressed as binary frames. */
  binaryFrames = 0;
  /** D7's rule: this must stay 0 (a compressed frame never carries a card). */
  binaryFramesWithCards = 0;
  /**
   * Every frame as it arrived on the wire: its byte length, whether it came compressed (binary), its type, and — for a
   * table frame — the board length and hand status after applying it, so tests can group frames by street.
   */
  readonly wire: { bytes: number; binary: boolean; type: string; boardLen: number | null; status: string | null }[] = [];
  /** Every table view this client held, in order (whole snapshots and deltas applied). */
  readonly views: { seq: number; table: TableView }[] = [];
  private listeners: (() => void)[] = [];
  /** The ledger as the client holds it: set by LEDGER, grown by LEDGER_DELTA. */
  private ledgerState: LedgerView | null = null;
  /** Whether this client asked for ledger deltas in HELLO (for tests to assert on). */
  supportsLedgerDeltas = true;
  closed = false;

  name = "Player";

  private constructor(readonly ws: WebSocket) {
    ws.on("message", (d: Buffer, isBinary: boolean) => {
      // D7: a binary frame is one message, raw-DEFLATE compressed on its own.
      const text = isBinary ? inflateRawSync(d).toString() : d.toString();
      if (isBinary) {
        this.binaryFrames += 1;
        if (carriesCards(text)) this.binaryFramesWithCards += 1;
      }
      const msg = JSON.parse(text) as ServerMessage;
      this.frames.push(msg);
      if (msg.type === "SNAPSHOT") {
        this.latest = msg.table;
        this.latestSeq = msg.seq;
        this.views.push({ seq: msg.seq, table: msg.table });
      } else if (msg.type === "SNAPSHOT_DIFF") {
        // A delta (D6) applies only to the view it was made from; anything else is a server bug the tests must see.
        if (msg.base !== this.latestSeq || !this.latest) throw new Error(`SNAPSHOT_DIFF base ${msg.base}, client holds ${this.latestSeq}`);
        this.latest = applyDiff(this.latest, msg.ops);
        this.latestSeq = msg.seq;
        this.views.push({ seq: msg.seq, table: this.latest });
      } else if (msg.type === "LEDGER") {
        this.ledgerState = msg.ledger;
      } else if (msg.type === "LEDGER_DELTA") {
        // The delta appends to the timeline we hold. Out of step: drop the old ledger and ask for the whole thing, like
        // the browser (owner, 2026-12-28) — never keep a stale one.
        if (!this.ledgerState || this.ledgerState.timeline.length !== msg.from) {
          this.ledgerState = null;
          this.sendRaw({ type: "RESYNC" });
        } else {
          this.ledgerState = { ...msg.ledger, timeline: [...this.ledgerState.timeline, ...msg.ledger.timeline] };
        }
      }
      this.wire.push({ bytes: d.length, binary: isBinary, type: msg.type, boardLen: this.latest?.hand?.boards[0]?.length ?? null, status: this.latest?.hand?.status ?? null });
      for (const l of [...this.listeners]) l();
    });
    ws.on("close", () => {
      this.closed = true;
      for (const l of [...this.listeners]) l();
    });
  }

  /** `compress`: like the browser behind Render's edge: no permessage-deflate, and HELLO { compress: true } (D7). */
  static async open(port: number, compress = false): Promise<TestClient> {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, compress ? { perMessageDeflate: false } : {});
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    return new TestClient(ws);
  }

  static async connect(port: number, tableId: string, guestToken: string, opts: { compress?: boolean; ledgerDeltas?: boolean } = {}): Promise<TestClient> {
    const c = await TestClient.open(port, opts.compress === true);
    c.name = NAMES.get(guestToken) ?? "Player";
    // Ask for ledger deltas by default (what the browser does); a test opts out with ledgerDeltas: false.
    const wantDeltas = opts.ledgerDeltas !== false;
    c.supportsLedgerDeltas = wantDeltas;
    c.sendRaw({ type: "HELLO", tableId, guestToken, ...(opts.compress ? { compress: true } : {}), ...(wantDeltas ? { ledgerDeltas: true } : {}) });
    await c.until(() => c.latest !== null, "first snapshot");
    return c;
  }


  sendRaw(msg: unknown): void {
    this.ws.send(typeof msg === "string" ? msg : JSON.stringify(msg));
  }

  until(pred: () => boolean, label = "condition", timeoutMs = 3000): Promise<void> {
    if (pred()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.listeners = this.listeners.filter((l) => l !== check);
        reject(new Error(`timed out waiting for ${label}`));
      }, timeoutMs);
      const check = () => {
        if (pred()) {
          clearTimeout(timer);
          this.listeners = this.listeners.filter((l) => l !== check);
          resolve();
        }
      };
      this.listeners.push(check);
    });
  }

  /** Sends an intent and resolves with its ACK or REJECT, after the snapshot that followed it (if any). */
  async intent(msg: IntentInput, intentId = `i${++intentCounter}`): Promise<ServerMessage> {
    const before = this.frames.length;
    this.sendRaw({ ...msg, intentId });
    let reply: ServerMessage | undefined;
    await this.until(() => {
      reply = this.frames.slice(before).find((f) => (f.type === "ACK" || f.type === "REJECT") && f.intentId === intentId);
      return reply !== undefined;
    }, `reply to ${msg.type}`);
    return reply!;
  }

  async act(action: "FOLD" | "CHECK" | "CALL" | "BET" | "RAISE" | "ALL_IN", amount?: number): Promise<ServerMessage> {
    const handNumber = this.latest!.handNumber;
    return this.intent(amount === undefined ? { type: "ACTION", handNumber, action } : { type: "ACTION", handNumber, action, amount });
  }

  /** The ledger as the client holds it (LEDGER then any LEDGER_DELTA applied). */
  get ledger(): LedgerView | null {
    return this.ledgerState;
  }

  /** Tests only: pretend the last ledger delta was lost, so the next one can't attach — to check recovery. */
  simulateLostLedgerEntry(): void {
    if (this.ledgerState) this.ledgerState = { ...this.ledgerState, timeline: this.ledgerState.timeline.slice(0, -1) };
  }

  get seat(): number | null {
    return this.latest?.you.seat ?? null;
  }

  myCards(): readonly string[] | null {
    const t = this.latest;
    if (!t?.hand || t.you.seat === null) return null;
    return t.hand.seats.find((s) => s.seat === t.you.seat)?.cards ?? null;
  }

  close(): Promise<void> {
    if (this.closed) return Promise.resolve();
    return new Promise((r) => {
      this.ws.once("close", () => r());
      this.ws.close();
    });
  }
}

/** Waits until every client's latest snapshot satisfies pred. */
export async function allUntil(clients: TestClient[], pred: (t: TableView) => boolean, label = "condition"): Promise<void> {
  await Promise.all(clients.map((c) => c.until(() => c.latest !== null && pred(c.latest), label)));
}

/** The servers the tests started, so sync() can ask a table what it last broadcast. */
const running = new Set<App>();

/**
 * Waits until every open client has the table's latest snapshot, as the server last broadcast it (and with it the
 * ledger, which the server sends first). Not "the newest any client has seen": under load, or while compressed
 * messages are unpacked, none of them may have it yet.
 */
export async function sync(clients: TestClient[]): Promise<void> {
  await new Promise((r) => setTimeout(r, 5));
  const tableId = clients.find((c) => c.latest)?.latest?.tableId;
  const server = tableId ? Math.max(0, ...[...running].map((a) => a.registry.table(tableId)?.broadcastSeq ?? 0)) : 0;
  const target = Math.max(server, ...clients.map((c) => c.latestSeq));
  await Promise.all(clients.filter((c) => !c.closed).map((c) => c.until(() => c.latestSeq >= target, `seq ${target}`)));
}

/** The client whose turn it is, once its own snapshot (with legal actions) has arrived. */
export async function actorReady(clients: TestClient[]): Promise<TestClient> {
  await sync(clients);
  const toAct = clients[0]!.latest?.hand?.toAct;
  const c = clients.find((x) => x.seat !== null && x.seat === toAct);
  if (!c) throw new Error(`no client for seat ${toAct}`);
  await c.until(() => c.latest!.legal !== null, "legal actions");
  return c;
}

/** Acts with the cheapest non-folding action (check or call) unless told to fold or shove. */
export async function passive(clients: TestClient[], mode: "fold" | "checkfold" | "shove" = "checkfold"): Promise<void> {
  const a = await actorReady(clients);
  const legal = a.latest!.legal!;
  if (mode === "shove") await a.act(legal.raise ? "ALL_IN" : "CALL");
  else if (mode === "fold") await a.act("FOLD");
  else await a.act(legal.canCheck ? "CHECK" : "FOLD");
  await sync(clients);
}

