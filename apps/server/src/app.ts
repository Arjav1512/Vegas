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
  type CreateTableResponse,
  type ErrorBody,
  type ErrorCode,
  type JoinResponse,
  type ServerMessage,
} from "@vegas/protocol";
import { WebSocketServer, type WebSocket } from "ws";
import { bearer, type Verifier } from "./auth";
import { realClock, realTimers, type Clock, type Timers } from "./clock";
import { InMemoryEventLog, type EventLog } from "./eventlog";
import { Outbox } from "./persist/outbox";
import type { LoadedTable, Store } from "./persist/store";
import { RateLimiter } from "./ratelimit";
import { Registry } from "./registry";
import type { Connection, Table } from "./table";

export interface AppDeps {
  readonly rng: Rng;
  readonly clock?: Clock;
  readonly timers?: Timers;
  readonly log?: EventLog;
  readonly logger?: (line: string) => void;
  /** Per-IP limits per minute for creating tables and following invites. Defaults follow security.md §6. */
  readonly limits?: { readonly createPerMinute?: number; readonly joinPerMinute?: number };
  /** Seconds between hands (default 5). Only the end-to-end test server sets it, for slow CI machines. */
  readonly betweenHandsSec?: number;
  /** Durable storage (ADR 0005); without it everything lives in memory. */
  readonly store?: Store;
  /**
   * Tables loaded from the store at startup. A promise while this server waits for the write lease (deploys,
   * docs/deployment.md): health checks are answered meanwhile, and player requests wait until the tables are back.
   */
  readonly restore?: readonly LoadedTable[] | Promise<readonly LoadedTable[]>;
  /** Called once, on the first request from a player (not a health check); main.ts then asks for the lease. */
  readonly onDemand?: () => void;
  /** Web origins allowed to call the API and open the WebSocket. Null or absent: not checked (development). */
  readonly allowedOrigins?: readonly string[] | null;
  /** Proxies in front of the server whose X-Forwarded-For entries are trusted, for per-IP limits (Render: 1). */
  readonly trustProxy?: number;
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
}

const MAX_BODY_BYTES = 16 * 1024;
/** How long a player request waits for a starting server to load its tables before a 503. */
const READY_WAIT_MS = 25_000;
const HELLO_TIMEOUT_MS = 10_000;
const HEARTBEAT_MS = 30_000;
const WS_MESSAGES_PER_SECOND = 20;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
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
 * The client's IP for per-IP limits. Behind `trustProxy` proxies (Render: 1), it is that many entries from the right
 * of X-Forwarded-For: each proxy appends the address it saw, and anything further left was written by the client.
 */
export function clientIp(req: IncomingMessage, trustProxy = 0): string {
  const socket = req.socket.remoteAddress ?? "unknown";
  if (trustProxy <= 0) return socket;
  const header = req.headers["x-forwarded-for"];
  const list = (Array.isArray(header) ? header.join(",") : (header ?? "")).split(",").map((s) => s.trim()).filter(Boolean);
  return list[list.length - trustProxy] ?? socket;
}

export function createApp(deps: AppDeps): App {
  const clock = deps.clock ?? realClock;
  const timers = deps.timers ?? realTimers;
  const logger = deps.logger ?? (() => {});
  const outbox = deps.store ? new Outbox(deps.store, { logger, ...(deps.retryDelayMs ? { retryDelayMs: deps.retryDelayMs } : {}) }) : null;
  const registry = new Registry({ rng: deps.rng, clock, timers, log: deps.log ?? new InMemoryEventLog(), logger, ...(outbox ? { durable: outbox } : {}) }, deps.betweenHandsSec);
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
  let demanded = false;
  const demand = () => {
    if (demanded) return;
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

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const path = url.pathname;
      const origin = req.headers.origin;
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
      if (req.method === "GET" && path === "/api/health") {
        // `accounts`: only signed-in accounts can create tables here (the web app shows "Sign in to host").
        sendJson(res, 200, { ok: true, engineVersion: ENGINE_VERSION, protocolVersion: PROTOCOL_VERSION, accounts: verifier !== null });
        return;
      }
      // A player request: a starting server asks the old one to hand over, then waits for its tables.
      demand();
      if (!(await waitReady())) {
        res.setHeader("retry-after", "2");
        return sendError(res, 503, "UNAVAILABLE", "The table server is restarting. Try again in a moment.");
      }
      if (req.method === "POST" && path === "/api/tables") {
        if (!createLimiter.take(clientIp(req, trustProxy))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
        const body = await readJson(req);
        if (!body.ok) return sendError(res, body.status, body.code, body.message);
        const parsed = parseCreateTable(body.body);
        if (!parsed.ok) return sendError(res, 400, "VALIDATION", parsed.message);
        // Only signed-in accounts host (RQ-83) when accounts are on.
        const who = await account(req);
        if (!who.ok) return sendError(res, 401, "UNAUTHENTICATED", "Your sign-in has expired. Sign in again.");
        if (verifier && !who.accountId) return sendError(res, 401, "ACCOUNT_REQUIRED", "Sign in to host a table.");
        const { table, guestToken, inviteToken } = registry.createTable(parsed.value, who.accountId);
        await registry.settled(table.id);
        const out: CreateTableResponse = { tableId: table.id, guestToken, invitePath: `/join/${inviteToken}` };
        return sendJson(res, 201, out);
      }
      const invite = /^\/api\/invites\/([A-Za-z0-9_-]{16,128})(\/join)?$/.exec(path);
      if (invite) {
        const token = invite[1]!;
        if (req.method === "GET" && !invite[2]) {
          if (!previewLimiter.take(clientIp(req, trustProxy))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
          const r = registry.preview(token);
          return r.ok ? sendJson(res, 200, r.preview) : sendError(res, r.status, r.code, r.message);
        }
        if (req.method === "POST" && invite[2]) {
          if (!joinLimiter.take(clientIp(req, trustProxy))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
          const body = await readJson(req);
          if (!body.ok) return sendError(res, body.status, body.code, body.message);
          const parsed = parseJoin(body.body);
          if (!parsed.ok) return sendError(res, 400, "VALIDATION", parsed.message);
          const who = await account(req);
          if (!who.ok) return sendError(res, 401, "UNAUTHENTICATED", "Your sign-in has expired. Sign in again.");
          const r = registry.join(token, who.accountId);
          if (!r.ok) return sendError(res, r.status, r.code, r.message);
          await registry.settled(r.tableId);
          const out: JoinResponse = { tableId: r.tableId, guestToken: r.guestToken };
          return sendJson(res, 200, out);
        }
      }
      if (path.startsWith("/api/invites/")) return sendError(res, 404, "INVITE_INVALID", "This invite link is not valid.");
      sendError(res, 404, "NOT_FOUND", "Not found.");
    } catch {
      logger("[vegas] unexpected error handling an HTTP request");
      if (!res.headersSent) sendError(res, 500, "INTERNAL", "Something went wrong.");
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.frameBytes });
  server.on("upgrade", (req, socket, head) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (path !== "/ws") {
      socket.destroy();
      return;
    }
    // Cross-site WebSocket hijacking: browsers do not apply CORS to sockets, so the Origin is checked here.
    if (!originOk(req.headers.origin) || retired) {
      socket.end(`HTTP/1.1 ${retired ? "503 Service Unavailable" : "403 Forbidden"}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      return;
    }
    demand();
    wss.handleUpgrade(req, socket, head, (ws) => onSocket(ws));
  });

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
    const send = (msg: ServerMessage) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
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
        // A starting server may still be loading its tables: the seat link is checked once they are back.
        void (async () => {
          const ok = await waitReady();
          // The account behind an access token, when accounts are on (an invalid token counts as none).
          const accountId = verifier && msg.accessToken ? await verifier.verify(msg.accessToken) : null;
          if (ws.readyState !== ws.OPEN) return;
          if (!ok || retired) return ws.close(1013, "server starting");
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
          clearTimeout(helloTimer);
          session = found;
          found.table.connect(found.alias, conn);
        })();
        return;
      }
      if (!session) {
        send({ type: "ERROR", code: "UNAUTHENTICATED", message: "Say HELLO first." });
        return;
      }
      if (msg.type === "REACT") {
        const r = session.table.react(session.alias, "phrase" in msg ? { phrase: msg.phrase } : { emoji: msg.emoji });
        if (!r.ok) send({ type: "ERROR", code: r.code, message: r.message });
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
    });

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
    close: async () => {
      await retire();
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
