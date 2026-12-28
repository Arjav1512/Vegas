/**
 * HTTP API + WebSocket entry (architecture.md §1). Node built-in http and the ws library (ADR 0002).
 * createApp takes its randomness, clock and timers as dependencies so tests can inject deterministic ones;
 * the production entry point (main.ts) always passes the CSPRNG.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { ENGINE_VERSION, type Rng } from "@vegas/engine";
import {
  LIMITS,
  PROTOCOL_VERSION,
  parseClientMessage,
  parseCreateTable,
  parseJoin,
  parseRecordPayment,
  unplayedRule,
  type AccountLedger,
  type CreateTableResponse,
  type ErrorBody,
  type ErrorCode,
  type JoinResponse,
  type ServerMessage,
} from "@vegas/protocol";
import { WebSocketServer, type RawData, type WebSocket } from "ws";
import { bearer, type Verifier } from "./auth";
import { realClock, realTimers, type Clock, type Timers } from "./clock";
import { InMemoryEventLog, type EventLog } from "./eventlog";
import { Outbox } from "./persist/outbox";
import { paidOf, PaymentRejectedError, type LoadedTable, type PaymentRow, type Store } from "./persist/store";
import { newId } from "./tokens";
import { RateLimiter } from "./ratelimit";
import { Registry } from "./registry";
import { BandwidthMeter, type BandwidthStatus } from "./bandwidth";
import { encodeForWire } from "./wire";
import type { Connection, Table } from "./table";

/** P5 hosting limits (owner, 2026-12-12): open tables per account (vegas.hosts.max_open_tables overrides it), new
 * tables per account in 24 hours, and open tables on the server (MAX_OPEN_TABLES overrides it). */
export const HOST_OPEN_TABLES = 2;
export const HOST_TABLES_PER_DAY = 10;
export const DEFAULT_MAX_OPEN_TABLES = 20;

export interface AppDeps {
  readonly rng: Rng;
  readonly clock?: Clock;
  readonly timers?: Timers;
  readonly log?: EventLog;
  readonly logger?: (line: string) => void;
  /** Per-IP limits per minute for creating tables and following invites. Defaults follow security.md §6. */
  readonly limits?: {
    readonly createPerMinute?: number;
    readonly joinPerMinute?: number;
    readonly socketsPerIp?: number;
    readonly httpPerMinute?: number;
    readonly wsOpensPerMinute?: number;
    readonly wsOpensPerParticipant?: number;
    readonly revealsPerMinute?: number;
    /** Bytes of shuffle reveals one participant may draw from a table before further reveals are refused (5 MiB). */
    readonly revealBytes?: number;
    /** Per-table event-log cap and per-participant share (TableDeps.caps); tests set them low. */
    readonly tableEvents?: number;
    readonly participantEvents?: number;
  };
  /** Seconds between hands (default 5). Only the end-to-end test server sets it, for slow CI machines. */
  readonly betweenHandsSec?: number;
  /** Tests only: false plays hands without their pauses (TableDeps.pacing). */
  readonly pacing?: boolean;
  /** Tests only: override the per-seat/per-participant table rate limits (TableDeps.caps). */
  readonly caps?: { readonly rebuysPerMinute?: number; readonly rebuysPerHour?: number; readonly seatInPerMinute?: number; readonly seatInPerHour?: number };
  /** Durable storage (ADR 0005); without it everything lives in memory. */
  readonly store?: Store;
  /** P5: the most tables open at once (MAX_OPEN_TABLES, default 20: owner's D5, docs/capacity-render-free.md). */
  readonly maxOpenTables?: number;
  /** The most ended sessions loaded on demand at once (MAX_LAZY_TABLES, default 20); tests use a small value. */
  readonly maxLazyTables?: number;
  /** Hard memory budget for on-demand sessions, in events (MAX_LAZY_EVENTS, ~100 MiB); tests use a small value. */
  readonly maxLazyEvents?: number;
  /** Open-table event budget (OPEN_EVENTS_REFUSE / OPEN_EVENTS_SHED); tests use small values. */
  readonly openEventsRefuse?: number;
  readonly openEventsShed?: number;
  /** P5: the day Render's billing period starts, for the bandwidth guard (BANDWIDTH_PERIOD_START_DAY; default 1). */
  readonly bandwidthPeriodStartDay?: number;
  /** WebSocket permessage-deflate (default on). Off only in tests that stand in for Render's edge, which drops it. */
  readonly wsDeflate?: boolean;
  /** Verifiable shuffle (docs/verifiable-shuffle.md), off unless FAIRNESS=on. */
  readonly fairness?: { readonly seed: () => Buffer };
  /**
   * Tables loaded from the store at startup. A promise while this server waits for the write lease (deploys,
   * docs/deployment.md): health checks are answered meanwhile, and player requests wait until the tables are back.
   */
  readonly restore?: readonly LoadedTable[] | Promise<readonly LoadedTable[]>;
  /**
   * Called once, on the first request from a player; main.ts then asks for the lease. Health checks, paths outside
   * the API and requests from inside Render (its port check) are not players.
   */
  readonly onDemand?: () => void;
  /** Web origins allowed to call the API and open the WebSocket. Null or absent: not checked (development). */
  readonly allowedOrigins?: readonly string[] | null;
  /** 1 or more: a public edge is in front (Render: 1), so its client-address headers are trusted for per-IP limits. */
  readonly trustProxy?: number;
  /**
   * The header the edge sets to the client's address, preferred over `true-client-ip` (Render's edge is Cloudflare:
   * `cf-connecting-ip`). Clients can't forge it there: Cloudflare refuses a request that brings its own.
   */
  readonly clientIpHeader?: string | null;
  /**
   * Accounts (Supabase Auth, auth.ts). When present: only signed-in accounts create tables (RQ-83), invites and
   * HELLO accept an access token, and guests can link their seat to an account (RQ-7). Absent: guests only.
   */
  readonly verifier?: Verifier | null;
  /** Outbox retry delays (tests). */
  readonly retryDelayMs?: (attempt: number) => number;
}

export interface App {
  readonly server: Server;
  readonly registry: Registry;
  /** Resolves once the stored tables are back; rejects if putting them back failed (main.ts then stops). */
  readonly ready: Promise<void>;
  /**
   * Stops serving players (a newer server is taking over, or shutdown): closes every connection so clients reconnect,
   * stores everything queued, and answers 503 from then on. The process keeps running until close().
   */
  retire(): Promise<void>;
  close(): Promise<void>;
  /** This billing period's bandwidth as the guard sees it (P5). */
  bandwidth(): BandwidthStatus;
}

const MAX_BODY_BYTES = 16 * 1024;
/** How long a player request waits for a starting server to load its tables before a 503. */
const READY_WAIT_MS = 25_000;
const HELLO_TIMEOUT_MS = 10_000;
const HEARTBEAT_MS = 30_000;
const WS_MESSAGES_PER_SECOND = 20;
// Abuse limits (SEC-02, SEC-09; security audit 2026-12-09).
/** Messages per second from one participant, across all their connections. */
const PARTICIPANT_MESSAGES_PER_SECOND = 20;
/**
 * Open WebSockets per client address. A home game on one Wi-Fi shares an address: nine players and the spectators, each
 * with up to three connections (tabs, a phone reconnecting), fit in 40 (owner, 2026-12-10; was 20).
 */
export const MAX_SOCKETS_PER_IP = 40;
/** Health checks per client address per minute (Render's own check and the uptime monitor fit easily). */
const HEALTH_PER_MINUTE = 120;
/** New WebSocket opens per address per minute, and per participant per minute (owner, 2026-12-23, 2026-12-27): the app
 * retries about every 3 seconds, so a weak connection can reopen ~20 times a minute; 30 leaves room for that while a
 * reconnect storm from one address or one seat does not. A refused open does not extend the window (it is anchored at
 * the first open of the window), so a struggling player is never locked out for longer by their own retries. */
const WS_OPENS_PER_MIN_PER_IP = 100;
const WS_OPENS_PER_MIN_PER_PARTICIPANT = 30;
/** All HTTP requests per address per minute, before any sign-in check (owner, 2026-12-23): an umbrella over the
 * per-route limits, so unauthenticated and unknown paths are bounded too. */
const HTTP_PER_MIN_PER_IP = 300;
/** Shuffle-verify requests per participant per minute (owner, 2026-12-23); the reveal itself is cached per session. */
const REVEALS_PER_MIN_PER_PARTICIPANT = 6;
/** Bytes of shuffle reveals one participant may draw from a table before further reveals are refused (owner,
 * 2026-12-27). A table can hold 40 participants, so the per-participant budget bounds the session's reveal traffic.
 * The first fetch is always served (a viewer is never cut off); refusals begin once the cumulative total is reached. */
const REVEAL_BYTES_PER_PARTICIPANT = 5 * 1024 * 1024;
/** Database-size guard (owner, 2026-12-27). Warn in the log at DB_WARN_BYTES; refuse new tables at DB_REFUSE_BYTES
 * (open tables keep playing, as with the bandwidth guard); report the size on /api/health. Supabase's free database is
 * 500 MB, so these leave headroom. Read on the bandwidth guard's existing periodic poll. */
const DB_WARN_BYTES = 300 * 1024 * 1024;
const DB_REFUSE_BYTES = 400 * 1024 * 1024;
/** A connection that can't keep up (this much unsent) is dropped rather than buffered without bound. */
const MAX_BUFFERED_BYTES = 1024 * 1024;

/** The client-address headers Render's public edge adds. A request without any of them came from inside Render. */
const EDGE_HEADERS = ["cf-connecting-ip", "true-client-ip", "x-forwarded-for"] as const;
/** The fallback for CLIENT_IP_HEADER: Render's edge sets it too, and overwrites a client's own. */
const FALLBACK_IP_HEADER = "true-client-ip";

const headerValue = (req: IncomingMessage, name: string): string => {
  const v = req.headers[name];
  return (Array.isArray(v) ? (v[0] ?? "") : (v ?? "")).trim();
};

/** Where the client's address comes from: the configured header, then the fallback, then the connection itself. */
function ipSource(req: IncomingMessage, trustProxy: number, ipHeader: string | null): string | null {
  if (ipHeader && headerValue(req, ipHeader)) return ipHeader;
  return (trustProxy > 0 || ipHeader) && headerValue(req, FALLBACK_IP_HEADER) ? FALLBACK_IP_HEADER : null;
}

/**
 * Names the client-address headers a request arrived with and the one the per-IP limits use, without logging any
 * address. Logged once per process for HTTP and once for WebSocket (SEC-02: the limits must see the real client).
 */
function describeIpHeaders(req: IncomingMessage, kind: "HTTP" | "WebSocket", trustProxy: number, ipHeader: string | null): string {
  const present = EDGE_HEADERS.filter((h) => headerValue(req, h)).map((h) =>
    h === "x-forwarded-for" ? `${h} (${headerValue(req, h).split(",").filter((x) => x.trim()).length} entries)` : h,
  );
  return `[vegas] client address headers (${kind}): ${present.join(", ")}; per-IP limits use ${ipSource(req, trustProxy, ipHeader) ?? "the connection's address (shared between players)"}`;
}
/**
 * WebSocket compression (permessage-deflate, RFC 7692; owner, 2026-12-09; docs/security.md §3.4). Each message is
 * compressed on its own (no context takeover, both ways), so no message's size depends on what came before it; that
 * keeps size-guessing attacks across messages out (CRIME/BREACH). Messages under 1 KiB go uncompressed. Snapshots
 * are about 5 KiB each and shrink by about three quarters (docs/deploy-checklist.md §3).
 */
export const WS_COMPRESSION = { serverNoContextTakeover: true, clientNoContextTakeover: true, threshold: 1024 } as const;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  // content-length is sent for HEAD too (Node then sends no body): a HEAD answer carries the same headers as GET.
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(data), "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(data);
}

function sendError(res: ServerResponse, status: number, code: ErrorCode, message: string): void {
  const body: ErrorBody = { error: { code, message, details: {} } };
  sendJson(res, status, body);
}

function readJson(req: IncomingMessage): Promise<{ ok: true; body: unknown } | { ok: false; status: number; code: ErrorCode; message: string }> {
  return new Promise((resolve) => {
    let size = 0;
    const chunks: Buffer[] = [];
    let done = false;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (done) return;
      if (size > MAX_BODY_BYTES) {
        // Stop buffering, keep draining so the client still receives the 413.
        done = true;
        chunks.length = 0;
        resolve({ ok: false, status: 413, code: "PAYLOAD_TOO_LARGE", message: "Request body too large." });
      } else chunks.push(c);
    });
    req.on("end", () => {
      if (done) return;
      done = true;
      try {
        resolve({ ok: true, body: JSON.parse(Buffer.concat(chunks).toString("utf8") || "null") });
      } catch {
        resolve({ ok: false, status: 400, code: "VALIDATION", message: "Body must be JSON." });
      }
    });
    req.on("error", () => {
      if (!done) resolve({ ok: false, status: 400, code: "VALIDATION", message: "Could not read body." });
      done = true;
    });
  });
}

/**
 * The client's IP for per-IP limits. Behind Render's edge it is the header the edge sets: the configured one, or
 * `true-client-ip`. X-Forwarded-For is never used: its first entries are the client's own words, and its last is a
 * machine inside Render that many players share.
 */
export function clientIp(req: IncomingMessage, trustProxy = 0, ipHeader: string | null = null): string {
  const source = ipSource(req, trustProxy, ipHeader);
  return source ? headerValue(req, source) : (req.socket.remoteAddress ?? "unknown");
}

export function createApp(deps: AppDeps): App {
  const clock = deps.clock ?? realClock;
  const timers = deps.timers ?? realTimers;
  const logger = deps.logger ?? (() => {});
  const outbox = deps.store ? new Outbox(deps.store, { logger, ...(deps.retryDelayMs ? { retryDelayMs: deps.retryDelayMs } : {}) }) : null;
  // The table caps combine the event budgets (event-size limits) and the rate-limit overrides (write-budget work).
  const caps = {
    ...(deps.caps ?? {}),
    ...(deps.limits?.tableEvents === undefined ? {} : { tableEvents: deps.limits.tableEvents }),
    ...(deps.limits?.participantEvents === undefined ? {} : { participantEvents: deps.limits.participantEvents }),
  };
  const registry = new Registry({ rng: deps.rng, clock, timers, log: deps.log ?? new InMemoryEventLog(), logger, ...(outbox ? { durable: outbox } : {}), ...(deps.fairness ? { fairness: deps.fairness } : {}), ...(deps.pacing === undefined ? {} : { pacing: deps.pacing }), ...(Object.keys(caps).length ? { caps } : {}) }, deps.betweenHandsSec, deps.maxLazyTables, deps.maxLazyEvents, deps.openEventsRefuse, deps.openEventsShed);
  const putBack = (tables: readonly LoadedTable[]) => {
    if (tables.length > 0) logger(`[vegas] restored ${registry.restore(tables)} table(s) from the database`);
  };
  // Ready once the stored tables are back. Until then health checks answer and player requests wait.
  let isReady = true;
  let ready: Promise<void> = Promise.resolve();
  if (deps.restore && "then" in deps.restore) {
    isReady = false;
    ready = deps.restore.then((tables) => {
      putBack(tables);
      isReady = true;
    });
    ready.catch(() => undefined); // reported through app.ready: main.ts stops the process
  } else if (deps.restore) putBack(deps.restore);
  const waitReady = async (): Promise<boolean> => {
    if (isReady) return true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<boolean>((resolve) => (timer = setTimeout(() => resolve(false), READY_WAIT_MS)));
    try {
      return await Promise.race([ready.then(() => true, () => false), timeout]);
    } finally {
      clearTimeout(timer);
    }
  };
  /**
   * Makes sure a table is in memory before a request that needs it. Open sessions are already loaded; an ended session
   * still within its results window is loaded from the store the first time someone opens its results, so a restart
   * never loads every ended table (ADR 0005). Concurrent callers share one load; a table already in memory is left as is.
   */
  const lazyLoads = new Map<string, Promise<boolean>>(); // resolves true when the load was refused for memory
  const ensureLoaded = async (tableId: string): Promise<"ready" | "busy"> => {
    const store = deps.store;
    if (!store) return "ready";
    if (registry.table(tableId)) {
      registry.touch(tableId);
      return "ready";
    }
    let inFlight = lazyLoads.get(tableId);
    if (!inFlight) {
      inFlight = (async () => {
        const loaded = await store.loadTable(tableId, clock.now());
        return loaded ? registry.restoreLazy(loaded) === "over-budget" : false;
      })().finally(() => lazyLoads.delete(tableId));
      lazyLoads.set(tableId, inFlight);
    }
    return (await inFlight) ? "busy" : "ready";
  };
  let demanded = false;
  const demand = (req: IncomingMessage) => {
    if (demanded || isInternal(req)) return;
    demanded = true;
    deps.onDemand?.();
  };
  let retired = false;
  let retiring: Promise<void> | null = null;

  // Cross-origin (decision D5): the web app (Vercel) calls the API and opens the socket on another origin. Browsers
  // always send Origin on cross-origin requests and on every WebSocket; a request without one is not from a browser
  // page, so it cannot be a cross-site request riding on a player's browser.
  const allowed = deps.allowedOrigins ?? null;
  const originOk = (origin: string | undefined) => allowed === null || origin === undefined || allowed.includes(origin);
  const trustProxy = deps.trustProxy ?? 0;
  const ipHeader = deps.clientIpHeader ?? null;
  const ipOf = (req: IncomingMessage) => clientIp(req, trustProxy, ipHeader);
  /** Behind the edge, a request without any of its headers came from inside Render (its port check), not a player. */
  const behindEdge = trustProxy > 0 || ipHeader !== null;
  const isInternal = (req: IncomingMessage) => behindEdge && !EDGE_HEADERS.some((h) => headerValue(req, h));
  const ipHeadersLogged = new Set<string>();
  const logIpHeaders = (req: IncomingMessage, kind: "HTTP" | "WebSocket") => {
    if (!behindEdge || ipHeadersLogged.has(kind) || isInternal(req)) return;
    ipHeadersLogged.add(kind);
    logger(describeIpHeaders(req, kind, trustProxy, ipHeader));
  };
  const healthLimiter = new RateLimiter(HEALTH_PER_MINUTE, 60_000, clock);
  const httpPerIp = new RateLimiter(deps.limits?.httpPerMinute ?? HTTP_PER_MIN_PER_IP, 60_000, clock);
  const wsOpenPerIp = new RateLimiter(deps.limits?.wsOpensPerMinute ?? WS_OPENS_PER_MIN_PER_IP, 60_000, clock);
  const wsOpenPerParticipant = new RateLimiter(deps.limits?.wsOpensPerParticipant ?? WS_OPENS_PER_MIN_PER_PARTICIPANT, 60_000, clock);
  const revealLimiter = new RateLimiter(deps.limits?.revealsPerMinute ?? REVEALS_PER_MIN_PER_PARTICIPANT, 60_000, clock);
  // Per-participant reveal byte budget (owner, 2026-12-27): on top of the per-minute limit and the per-session cache,
  // bound the total reveal bytes one participant can draw from a table. Keyed `${tableId}:${alias}`, shared by the HTTP
  // and WebSocket routes. The first fetch is always served (used < budget); refusals start once the total is reached.
  const revealBudget = deps.limits?.revealBytes ?? REVEAL_BYTES_PER_PARTICIPANT;
  const revealBytes = new Map<string, number>();
  const chargeReveal = (key: string, obj: unknown): boolean => {
    const used = revealBytes.get(key) ?? 0;
    if (used >= revealBudget) return false;
    revealBytes.set(key, used + Buffer.byteLength(JSON.stringify(obj)));
    return true;
  };
  // Drop a table's reveal-byte records when it leaves memory (unloaded or expired), so the map can't grow forever.
  registry.onUnload = (id) => {
    for (const key of revealBytes.keys()) if (key.startsWith(`${id}:`)) revealBytes.delete(key);
  };
  const maxOpenTables = deps.maxOpenTables ?? DEFAULT_MAX_OPEN_TABLES;
  // Owner controls (migration 20261222120000), read on the bandwidth guard's existing periodic poll: pause new tables
  // and end tables the owner asked to close, both set from SQL. `paused` keeps its last known value if a read throws
  // (the meter swallows the error), so a database read failure never flips the switch on its own.
  let paused = false;
  // Database size for the size guard (owner, 2026-12-27): refreshed on the bandwidth poll; null until first read (or
  // when the store can't report it, e.g. the in-memory store). dbWarned keeps the warning to once per crossing.
  let dbBytes: number | null = null;
  let dbWarned = false;
  const applyControls = async (): Promise<void> => {
    // Keep open tables' events within the memory budget: the largest finishes its hand and ends if the total is too high.
    registry.shedOverBudget();
    if (deps.store?.readControls) {
      const c = await deps.store.readControls();
      paused = c.paused;
      for (const id of c.closeRequested) registry.closeTable(id);
    }
    if (deps.store?.sizeBytes) {
      try {
        const n = await deps.store.sizeBytes();
        if (n !== null) {
          dbBytes = n;
          if (n >= DB_WARN_BYTES && !dbWarned) {
            dbWarned = true;
            logger(`[vegas] database at ${Math.round(n / (1024 * 1024))} MB; new tables are refused at ${Math.round(DB_REFUSE_BYTES / (1024 * 1024))} MB`);
          } else if (n < DB_WARN_BYTES) dbWarned = false;
        }
      } catch {
        // Keep the last known size; the guard falls back to open-table and bandwidth limits.
      }
    }
  };
  const meter = new BandwidthMeter({ store: deps.store, clock, timers, startDay: deps.bandwidthPeriodStartDay ?? 1, logger, onFlush: applyControls });
  const participantLimiter = new RateLimiter(PARTICIPANT_MESSAGES_PER_SECOND, 1000, clock);
  const socketsPerIp = new Map<string, number>();
  const verifier = deps.verifier ?? null;
  /** The signed-in account behind an HTTP request: none without a Bearer token (or with accounts off); not ok if the
   * token is there but invalid or expired. */
  const account = async (req: IncomingMessage): Promise<{ ok: true; accountId: string | null } | { ok: false }> => {
    const token = bearer(req.headers.authorization);
    if (!verifier || !token) return { ok: true, accountId: null };
    const accountId = await verifier.verify(token);
    return accountId ? { ok: true, accountId } : { ok: false };
  };
  const createLimiter = new RateLimiter(deps.limits?.createPerMinute ?? 20, 60_000, clock);
  const joinLimiter = new RateLimiter(deps.limits?.joinPerMinute ?? 10, 60_000, clock); // security.md §6: invite acceptance 10/min/IP
  const previewLimiter = new RateLimiter(60, 60_000, clock);
  const ledgerLimiter = new RateLimiter(60, 60_000, clock);
  const paymentLimiter = new RateLimiter(30, 60_000, clock); // P4: payment actions per account per minute

  /**
   * A payment from the lifetime ledger (P4 §2.5): only the payer or the payee. A session still loaded (ended up to
   * 30 days ago) records it itself, so its results page updates live; an older one is appended to its stored stream.
   */
  const ledgerPayment = async (accountId: string, kind: "record" | "reverse", id: string, amount: number): Promise<{ ok: true } | { ok: false; status: number; code: ErrorCode; message: string }> => {
    const store = deps.store!;
    const stored = kind === "record" ? await store.settlement(id) : await store.settlementOfPayment(id);
    if (!stored) return { ok: false, status: 404, code: "NOT_FOUND", message: "That payment isn't in your ledger." };
    const table = registry.table(stored.tableId);
    const alias = table ? registry.aliasOf(stored.tableId, accountId) : null;
    if (table) {
      // Loaded: the table is the only writer of its stream.
      if (!alias) return { ok: false, status: 403, code: "NOT_HOST", message: "Only the two players can record this here." };
      const out = table.ledgerPayment(alias, kind === "record" ? { type: "RECORD_PAYMENT", settlementId: id, amount } : { type: "REVERSE_PAYMENT", paymentId: id });
      if (!out.ok) return { ok: false, status: out.code === "NOT_HOST" ? 403 : out.code === "RATE_LIMITED" ? 429 : 409, code: out.code, message: out.message };
      await table.whenStored();
      await registry.settled(stored.tableId);
      return { ok: true };
    }
    const side = stored.fromAccount === accountId ? stored.fromAlias : stored.toAccount === accountId ? stored.toAlias : null;
    if (!side) return { ok: false, status: 403, code: "NOT_HOST", message: "Only the two players can record this here." };
    const at = new Date(clock.now()).toISOString();
    let row: PaymentRow;
    if (kind === "record") {
      const left = stored.amount - paidOf(stored.payments);
      if (left <= 0) return { ok: false, status: 409, code: "NO_CHANGE", message: "This is already paid in full." };
      if (amount > left) return { ok: false, status: 409, code: "BAD_AMOUNT", message: `That's more than the ${left} left.` };
      row = { id: newId("pay"), settlementId: stored.id, amount, reverses: null, recordedBy: side, recordedAt: at };
    } else {
      const original = stored.payments.find((p) => p.id === id)!;
      if (original.amount < 0) return { ok: false, status: 409, code: "VALIDATION", message: "A reversal can't be reversed. Record a new payment instead." };
      if (stored.payments.some((p) => p.reverses === id)) return { ok: false, status: 409, code: "NO_CHANGE", message: "That payment was already reversed." };
      row = { id: newId("pay"), settlementId: stored.id, amount: -original.amount, reverses: id, recordedBy: side, recordedAt: at };
    }
    const payload = { paymentId: row.id, settlementId: row.settlementId, amount: row.amount, ...(row.reverses ? { reverses: row.reverses } : {}), by: side, byNickname: stored.nicknames[side] ?? "" };
    try {
      await store.appendPayment(stored.tableId, { event: { type: row.reverses ? "SETTLEMENT_PAYMENT_REVERSED" : "SETTLEMENT_PAYMENT_RECORDED", payload }, row }, at);
    } catch (err) {
      if (err instanceof PaymentRejectedError) return { ok: false, status: 409, code: "BAD_AMOUNT", message: "Someone just recorded a payment here. Check the amount and try again." };
      throw err;
    }
    return { ok: true };
  };

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const path = url.pathname;
      const origin = req.headers.origin;
      logIpHeaders(req, "HTTP");
      if (allowed !== null) res.setHeader("vary", "Origin");
      if (!originOk(origin)) return sendError(res, 403, "FORBIDDEN_ORIGIN", "This site may not use the game server.");
      if (allowed !== null && origin !== undefined) res.setHeader("access-control-allow-origin", origin);
      if (req.method === "OPTIONS") {
        res.writeHead(204, { "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type, authorization", "access-control-max-age": "600" });
        res.end();
        return;
      }
      if (retired) {
        res.setHeader("retry-after", "2");
        return sendError(res, 503, "UNAVAILABLE", "The table server is restarting. Try again in a moment.");
      }
      // Umbrella per-address limit over every request (including unknown paths), before any sign-in check. Render's
      // own edge traffic is exempt; the per-route limits still apply on top.
      if (!isInternal(req) && !httpPerIp.take(ipOf(req))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
      // HEAD as well as GET: uptime monitors (UptimeRobot's free plan) check with HEAD. The other GET routes are not
      // for monitors: the invite preview needs a secret token and the ledger a sign-in.
      if ((req.method === "GET" || req.method === "HEAD") && path === "/api/health") {
        if (!healthLimiter.take(ipOf(req))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
        if (isInternal(req)) meter.leaveOut(res);
        // `accounts`: only signed-in accounts can create tables here (the web app shows "Sign in to host").
        // `bandwidth` (P5, owner 2026-12-12): this Render billing period's bytes as the guard counts them.
        sendJson(res, 200, { ok: true, engineVersion: ENGINE_VERSION, protocolVersion: PROTOCOL_VERSION, accounts: verifier !== null, bandwidth: meter.status(), db: { bytes: dbBytes, warnAt: DB_WARN_BYTES, refuseAt: DB_REFUSE_BYTES, refusing: dbBytes !== null && dbBytes >= DB_REFUSE_BYTES } });
        return;
      }
      // Nothing is served outside the API. Answered without waiting for the tables: Render's port check asks for `/`
      // while a new server is starting, and one that hangs could hold up the deploy.
      if (!path.startsWith("/api/")) return sendError(res, 404, "NOT_FOUND", "Not found.");
      // A player request: a starting server asks the old one to hand over, then waits for its tables.
      demand(req);
      if (!(await waitReady())) {
        res.setHeader("retry-after", "2");
        return sendError(res, 503, "UNAVAILABLE", "The table server is restarting. Try again in a moment.");
      }
      if (req.method === "POST" && path === "/api/tables") {
        if (!createLimiter.take(ipOf(req))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
        const body = await readJson(req);
        if (!body.ok) return sendError(res, body.status, body.code, body.message);
        const parsed = parseCreateTable(body.body);
        if (!parsed.ok) return sendError(res, 400, "VALIDATION", parsed.message);
        const unplayed = unplayedRule({ variant: parsed.value.variant ?? "NLHE", runItTwice: parsed.value.settings?.runItTwice ?? false, bounty72: parsed.value.settings?.bounty72 ?? 0 });
        if (unplayed) return sendError(res, 400, "VALIDATION", unplayed);
        // Only signed-in accounts host (RQ-83) when accounts are on.
        const who = await account(req);
        if (!who.ok) return sendError(res, 401, "UNAUTHENTICATED", "Your sign-in has expired. Sign in again.");
        if (verifier && !who.accountId) return sendError(res, 401, "ACCOUNT_REQUIRED", "Sign in to host a table.");
        // P5: a verified account hosts unless the owner revoked it (vegas.host_status reads Supabase Auth's own record
        // in the database, so no dashboard switch alone opens hosting: SEC-07). Then the per-account limits (owner,
        // 2026-12-12): 2 open tables or the owner's override, and 10 new tables in 24 hours.
        if (who.accountId) {
          const status = deps.store ? await deps.store.hostStatus(who.accountId) : { allowed: true, maxOpenTables: null };
          const limit = status.maxOpenTables ?? HOST_OPEN_TABLES;
          if (!status.allowed || limit === 0) return sendError(res, 403, "HOST_NOT_ALLOWED", "This account can't host tables right now.");
          const mine = registry.hostedBy(who.accountId, clock.now());
          if (mine.open >= limit) {
            return sendError(res, 403, "HOST_LIMIT", limit === 1 ? "You have 1 open table. End it to create another." : `You have ${limit} open tables. End one to create another.`);
          }
          if (mine.lastDay >= HOST_TABLES_PER_DAY) return sendError(res, 429, "HOST_DAILY_LIMIT", `You've created ${HOST_TABLES_PER_DAY} tables in the last 24 hours. Try again later.`);
        }
        // The global cap on open tables, and the bandwidth guard: open tables keep playing, new ones wait.
        if (registry.openCount() >= maxOpenTables || registry.openEventTotal() >= registry.openEventsRefuse || meter.refusing || paused || (dbBytes !== null && dbBytes >= DB_REFUSE_BYTES)) return sendError(res, 503, "SERVER_FULL", "Vegas is full right now. Try again later.");
        const { table, guestToken, inviteToken } = registry.createTable(parsed.value, who.accountId);
        await registry.settled(table.id);
        const out: CreateTableResponse = { tableId: table.id, guestToken, invitePath: `/join/${inviteToken}` };
        return sendJson(res, 201, out);
      }
      // Verifiable shuffle: the session's reveal, after it ends, to a player dealt into it (security.md §5.7). The
      // viewer proves their seat with its guest token (body) or their account (Authorization).
      const reveal = /^\/api\/tables\/(tbl_[A-Za-z0-9_-]{4,64})\/fairness$/.exec(path);
      if (reveal && req.method === "POST") {
        if (!previewLimiter.take(ipOf(req))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
        const body = await readJson(req);
        if (!body.ok) return sendError(res, body.status, body.code, body.message);
        const tableId = reveal[1]!;
        const token = typeof (body.body as { guestToken?: unknown }).guestToken === "string" ? String((body.body as { guestToken: string }).guestToken) : null;
        const who = await account(req);
        if (!who.ok) return sendError(res, 401, "UNAUTHENTICATED", "Your sign-in has expired. Sign in again.");
        if ((await ensureLoaded(tableId)) === "busy") return sendError(res, 503, "SERVER_FULL", "Vegas is full right now. Try again later.");
        const seat = (token ? registry.resolveGuest(tableId, token) : null) ?? (who.accountId ? registry.resolveAccount(tableId, who.accountId) : null);
        if (!seat) return sendError(res, 401, "UNAUTHENTICATED", "This tab isn't seated at this table. Open the invite link to join.");
        if (!revealLimiter.take(`${tableId}:${seat.alias}`)) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
        const out = seat.table.fairnessReveal(seat.alias);
        if (!out) return sendError(res, 404, "NOT_FOUND", "There's nothing to verify here yet: it opens when the session ends, for players dealt into it.");
        if (!chargeReveal(`${tableId}:${seat.alias}`, out)) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
        return sendJson(res, 200, out);
      }
      const invite = /^\/api\/invites\/([A-Za-z0-9_-]{16,128})(\/join)?$/.exec(path);
      if (invite) {
        const token = invite[1]!;
        if (req.method === "GET" && !invite[2]) {
          if (!previewLimiter.take(ipOf(req))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
          const r = registry.preview(token);
          return r.ok ? sendJson(res, 200, r.preview) : sendError(res, r.status, r.code, r.message);
        }
        if (req.method === "POST" && invite[2]) {
          if (!joinLimiter.take(ipOf(req))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
          const body = await readJson(req);
          if (!body.ok) return sendError(res, body.status, body.code, body.message);
          const parsed = parseJoin(body.body);
          if (!parsed.ok) return sendError(res, 400, "VALIDATION", parsed.message);
          const who = await account(req);
          if (!who.ok) return sendError(res, 401, "UNAUTHENTICATED", "Your sign-in has expired. Sign in again.");
          const r = registry.join(token, who.accountId, parsed.value.seatTokens ?? []);
          if (!r.ok) return sendError(res, r.status, r.code, r.message);
          await registry.settled(r.tableId);
          const out: JoinResponse = { tableId: r.tableId, guestToken: r.guestToken };
          return sendJson(res, 200, out);
        }
      }
      if (path.startsWith("/api/invites/")) return sendError(res, 404, "INVITE_INVALID", "This invite link is not valid.");
      // Lifetime ledger (P4, LEDG-005): signed-in accounts only, their own sessions and settlements.
      const pay = /^\/api\/v1\/(settlements\/(stl_[A-Za-z0-9_-]{8,40})\/payments|payments\/(pay_[A-Za-z0-9_-]{8,40})\/reverse)$/.exec(path);
      if ((req.method === "GET" && path === "/api/v1/me/ledger") || (req.method === "POST" && pay)) {
        if (!verifier || !deps.store) return sendError(res, 404, "NOT_FOUND", "Your ledger isn't available on this server.");
        const who = await account(req);
        if (!who.ok) return sendError(res, 401, "UNAUTHENTICATED", "Your sign-in has expired. Sign in again.");
        if (!who.accountId) return sendError(res, 401, "ACCOUNT_REQUIRED", "Sign in to see your ledger.");
        if (req.method === "POST" && pay) {
          if (!paymentLimiter.take(who.accountId)) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
          const body = await readJson(req);
          if (!body.ok) return sendError(res, body.status, body.code, body.message);
          let amount = 0;
          if (pay[2]) {
            const parsed = parseRecordPayment(body.body);
            if (!parsed.ok) return sendError(res, 400, "VALIDATION", parsed.message);
            amount = parsed.value.amount;
          } else if (body.body !== null && (typeof body.body !== "object" || Object.keys(body.body as object).length > 0)) return sendError(res, 400, "VALIDATION", "A reversal takes no details.");
          const r = await ledgerPayment(who.accountId, pay[2] ? "record" : "reverse", (pay[2] ?? pay[3])!, amount);
          if (!r.ok) return sendError(res, r.status, r.code, r.message);
        } else if (!ledgerLimiter.take(who.accountId)) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
        const out: AccountLedger = await deps.store.accountLedger(who.accountId, clock.now());
        return sendJson(res, 200, out);
      }
      sendError(res, 404, "NOT_FOUND", "Not found.");
    } catch {
      logger("[vegas] unexpected error handling an HTTP request");
      if (!res.headersSent) sendError(res, 500, "INTERNAL", "Something went wrong.");
    }
  });

  meter.attach(server);
  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.frameBytes, perMessageDeflate: deps.wsDeflate === false ? false : WS_COMPRESSION });
  server.on("upgrade", (req, socket, head) => {
    // Handle errors on this raw socket here (a reset from either side), so they stay local to the connection rather
    // than surfacing as a process-level event. ws installs its own handler once it takes the socket over.
    socket.on("error", () => {});
    try {
      // Parse the upgrade target with URL.parse, which returns null for an invalid target instead of throwing; a
      // non-/ws or unparseable target is simply closed.
      const path = URL.parse(req.url ?? "/", "http://localhost")?.pathname;
      if (path !== "/ws") {
        socket.destroy();
        return;
      }
      // Cross-site WebSocket hijacking: browsers do not apply CORS to sockets, so the Origin is checked here.
      if (!originOk(req.headers.origin) || retired) {
        socket.end(`HTTP/1.1 ${retired ? "503 Service Unavailable" : "403 Forbidden"}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
        return;
      }
      logIpHeaders(req, "WebSocket");
      const ip = ipOf(req);
      const open = socketsPerIp.get(ip) ?? 0;
      if (open >= (deps.limits?.socketsPerIp ?? MAX_SOCKETS_PER_IP)) {
        socket.end("HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
        return;
      }
      // Also bound the rate of new opens per address, not just how many are open at once (a reconnect storm).
      if (!isInternal(req) && !wsOpenPerIp.take(ip)) {
        socket.end("HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
        return;
      }
      socketsPerIp.set(ip, open + 1);
      demand(req);
      const offered = /permessage-deflate/i.test(String(req.headers["sec-websocket-extensions"] ?? ""));
      wss.handleUpgrade(req, socket, head, (ws) => {
        logCompressionOnce(offered, /permessage-deflate/i.test(ws.extensions));
        ws.once("close", () => {
          const n = (socketsPerIp.get(ip) ?? 1) - 1;
          if (n <= 0) socketsPerIp.delete(ip);
          else socketsPerIp.set(ip, n);
        });
        onSocket(ws);
      });
    } catch {
      // Anything unexpected in the upgrade path closes only this socket; the server keeps serving every other table.
      socket.destroy();
    }
  });

  // Once per start: whether the browser's offer of compression reached the server and was taken (SEC-03). In
  // production the answer never reaches the browser; this line shows which side of the server drops it.
  let compressionLogged = false;
  const logCompressionOnce = (offered: boolean, negotiated: boolean) => {
    if (compressionLogged) return;
    compressionLogged = true;
    logger(`[vegas] WebSocket compression: ${offered ? "offered by the client" : "not offered (removed before the server?)"}; ${negotiated ? "negotiated" : "not negotiated"}`);
  };

  const alive = new WeakMap<WebSocket, boolean>();
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (alive.get(ws) === false) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  function onSocket(ws: WebSocket): void {
    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));
    // D7: our own compression, only where WebSocket compression wasn't negotiated (production, behind Render's edge)
    // and the client said in HELLO that it unpacks binary frames.
    let appCompress = false;
    const send = (msg: ServerMessage) => {
      if (ws.readyState !== ws.OPEN) return;
      // A client that stops reading would otherwise pile snapshots up in memory (SEC-02).
      if (ws.bufferedAmount > MAX_BUFFERED_BYTES) return ws.terminate();
      ws.send(encodeForWire(msg, appCompress));
    };
    const conn: Connection = { send, close: () => ws.close(4004, "removed") };
    let session: { table: Table; alias: string } | null = null;
    let helloing = false;
    const limiter = new RateLimiter(WS_MESSAGES_PER_SECOND, 1000, clock);
    let strikes = 0;
    const helloTimer = setTimeout(() => {
      if (!session) ws.close(4001, "HELLO required");
    }, HELLO_TIMEOUT_MS);
    helloTimer.unref();

    ws.on("message", (data, isBinary) => {
      // A bug in one message's handling must not stop the server and every table on it (SEC-11).
      try {
        onMessage(data, isBinary);
      } catch {
        logger(`[vegas] error handling a WebSocket message${session ? ` at ${session.table.id}` : ""}; connection closed`);
        ws.close(1011, "internal error");
      }
    });

    const onMessage = (data: RawData, isBinary: boolean): void => {
      if (isBinary) return ws.close(4002, "text frames only");
      if (!limiter.take("ws")) {
        send({ type: "ERROR", code: "RATE_LIMITED", message: "Too many messages." });
        if (++strikes >= 3) ws.close(4008, "rate limited");
        return;
      }
      const parsed = parseClientMessage(data.toString());
      if (!parsed.ok) {
        send({ type: "ERROR", code: "VALIDATION", message: parsed.message });
        return;
      }
      const msg = parsed.value;
      if (msg.type === "PING") {
        send({ type: "PONG", t: msg.t, serverNow: clock.now() });
        return;
      }
      if (msg.type === "HELLO") {
        if (session || helloing) return;
        helloing = true;
        appCompress = msg.compress === true && !ws.extensions.includes("permessage-deflate");
        // A starting server may still be loading its tables: the seat link is checked once they are back.
        void (async () => {
          const ok = await waitReady();
          // The account behind an access token, when accounts are on (an invalid token counts as none).
          const accountId = verifier && msg.accessToken ? await verifier.verify(msg.accessToken) : null;
          if (ws.readyState !== ws.OPEN) return;
          if (!ok || retired) return ws.close(1013, "server starting");
          // An ended session within its results window is brought back from the store on demand (ADR 0005).
          const load = await ensureLoaded(msg.tableId);
          if (ws.readyState !== ws.OPEN) return;
          if (load === "busy") {
            send({ type: "ERROR", code: "SERVER_FULL", message: "Vegas is full right now. Try again later." });
            ws.close(1013, "busy");
            return;
          }
          const byToken = msg.guestToken ? registry.resolveGuest(msg.tableId, msg.guestToken) : null;
          // A seat that belongs to an account cannot be opened with that account's token from someone else.
          const owner = byToken ? registry.accountOf(msg.tableId, byToken.alias) : null;
          const conflict = byToken && accountId && owner && owner !== accountId;
          const found = conflict ? null : (byToken ?? (accountId ? registry.resolveAccount(msg.tableId, accountId) : null));
          if (!found) {
            send({ type: "ERROR", code: "UNAUTHENTICATED", message: "This seat link is not valid. Join again from the invite link." });
            ws.close(4003, "unauthenticated");
            return;
          }
          // Bound how often one seat opens a socket (a reconnect storm from a single participant).
          if (!wsOpenPerParticipant.take(`${found.table.id}:${found.alias}`)) {
            send({ type: "ERROR", code: "RATE_LIMITED", message: "Reconnecting too often. Wait a moment and try again." });
            ws.close(4008, "rate limited");
            return;
          }
          clearTimeout(helloTimer);
          session = found;
          found.table.connect(found.alias, conn, msg.ledgerDeltas === true);
        })();
        return;
      }
      if (!session) {
        send({ type: "ERROR", code: "UNAUTHENTICATED", message: "Say HELLO first." });
        return;
      }
      // Per participant across all their connections, so more tabs don't mean more messages (SEC-02).
      if (!participantLimiter.take(`${session.table.id}:${session.alias}`)) {
        send({ type: "ERROR", code: "RATE_LIMITED", message: "Too many messages." });
        return;
      }
      if (msg.type === "REACT") {
        const r = session.table.react(session.alias, "phrase" in msg ? { phrase: msg.phrase } : { emoji: msg.emoji });
        if (!r.ok) send({ type: "ERROR", code: r.code, message: r.message });
        return;
      }
      if (msg.type === "NEW_INVITE") {
        const { table } = session;
        if (!table.canManage(session.alias)) return send({ type: "REJECT", intentId: msg.intentId, code: "NOT_HOST", message: "Only the host or a co-host can make a new invite link." });
        if (table.isEnded) return send({ type: "REJECT", intentId: msg.intentId, code: "SESSION_ENDED", message: "This session has ended." });
        const inviteToken = registry.replaceInvite(table.id);
        if (!inviteToken) return send({ type: "REJECT", intentId: msg.intentId, code: "NOT_FOUND", message: "That table is gone." });
        send({ type: "INVITE", tableId: table.id, inviteToken });
        send({ type: "ACK", intentId: msg.intentId });
        return;
      }
      if (msg.type === "SEED_COMMIT") return session.table.seedCommit(session.alias, msg.hand, msg.commit);
      if (msg.type === "SEED_REVEAL") return session.table.seedReveal(session.alias, msg.hand, msg.seed);
      if (msg.type === "RESYNC") {
        session.table.resync(session.alias, conn);
        return;
      }
      if (msg.type === "FAIRNESS_REVEAL") {
        if (!revealLimiter.take(`${session.table.id}:${session.alias}`)) return send({ type: "REJECT", intentId: msg.intentId, code: "RATE_LIMITED", message: "Slow down a little and try again." });
        const reveal = session.table.fairnessReveal(session.alias);
        if (!reveal) return send({ type: "REJECT", intentId: msg.intentId, code: "NOT_FOUND", message: "There's nothing to verify here yet: it opens when the session ends, for players dealt into it." });
        if (!chargeReveal(`${session.table.id}:${session.alias}`, reveal)) return send({ type: "REJECT", intentId: msg.intentId, code: "RATE_LIMITED", message: "Slow down a little and try again." });
        send({ type: "FAIRNESS_REVEAL", reveal });
        send({ type: "ACK", intentId: msg.intentId });
        return;
      }
      if (msg.type === "LINK_ACCOUNT") {
        const { table, alias } = session;
        const reject = (code: ErrorCode, message: string) => send({ type: "REJECT", intentId: msg.intentId, code, message });
        if (!verifier) return reject("VALIDATION", "Accounts are not available on this server.");
        void verifier.verify(msg.accessToken).then((accountId) => {
          if (!accountId) return reject("UNAUTHENTICATED", "Your sign-in has expired. Sign in again.");
          const r = registry.linkAccount(table.id, alias, accountId);
          if (!r.ok) return reject(r.code, r.message);
          // The old guest token is revoked: this tab keeps its seat with the new one.
          send({ type: "SEAT_TOKEN", tableId: table.id, guestToken: r.guestToken });
          send({ type: "ACK", intentId: msg.intentId });
        });
        return;
      }
      const table = session.table;
      const out = table.handle(session.alias, msg);
      // A chip-moving change is acknowledged once stored (bounded wait, decision D2); everything else at once.
      if (outbox) void table.whenStored().then(() => send(out));
      else send(out);
    };

    ws.on("close", () => {
      clearTimeout(helloTimer);
      if (session) session.table.disconnect(session.alias, conn);
    });
    ws.on("error", () => {
      /* closed by ws; nothing sensitive to log */
    });
  }

  const retire = (): Promise<void> => {
    retiring ??= (async () => {
      retired = true;
      clearInterval(heartbeat);
      registry.dispose();
      // 1012 "service restart": clients reconnect at once and reach the next server.
      for (const ws of wss.clients) ws.close(1012, "server restarting");
      // Store what is queued before the next server loads the tables (or the process exits).
      if (outbox) {
        if (!(await outbox.drain(10_000))) logger("[vegas] shutdown: some changes could not be stored in time");
        outbox.stop();
      }
    })();
    return retiring;
  };

  return {
    server,
    registry,
    ready,
    retire,
    bandwidth: () => meter.status(),
    close: async () => {
      await retire();
      meter.stop();
      await meter.flush();
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      await deps.store?.close();
    },
  };
}
