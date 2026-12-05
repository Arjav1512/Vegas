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
import { realClock, realTimers, type Clock, type Timers } from "./clock";
import { InMemoryEventLog, type EventLog } from "./eventlog";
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
}

export interface App {
  readonly server: Server;
  readonly registry: Registry;
  close(): Promise<void>;
}

const MAX_BODY_BYTES = 16 * 1024;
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

function clientIp(req: IncomingMessage): string {
  return req.socket.remoteAddress ?? "unknown";
}

export function createApp(deps: AppDeps): App {
  const clock = deps.clock ?? realClock;
  const timers = deps.timers ?? realTimers;
  const logger = deps.logger ?? (() => {});
  const registry = new Registry({ rng: deps.rng, clock, timers, log: deps.log ?? new InMemoryEventLog(), logger }, deps.betweenHandsSec);
  const createLimiter = new RateLimiter(deps.limits?.createPerMinute ?? 20, 60_000, clock);
  const joinLimiter = new RateLimiter(deps.limits?.joinPerMinute ?? 10, 60_000, clock); // security.md §6: invite acceptance 10/min/IP
  const previewLimiter = new RateLimiter(60, 60_000, clock);

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const path = url.pathname;
      if (req.method === "GET" && path === "/api/health") {
        sendJson(res, 200, { ok: true, engineVersion: ENGINE_VERSION, protocolVersion: PROTOCOL_VERSION });
        return;
      }
      if (req.method === "POST" && path === "/api/tables") {
        if (!createLimiter.take(clientIp(req))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
        const body = await readJson(req);
        if (!body.ok) return sendError(res, body.status, body.code, body.message);
        const parsed = parseCreateTable(body.body);
        if (!parsed.ok) return sendError(res, 400, "VALIDATION", parsed.message);
        const { table, guestToken, inviteToken } = registry.createTable(parsed.value);
        const out: CreateTableResponse = { tableId: table.id, guestToken, invitePath: `/join/${inviteToken}` };
        return sendJson(res, 201, out);
      }
      const invite = /^\/api\/invites\/([A-Za-z0-9_-]{16,128})(\/join)?$/.exec(path);
      if (invite) {
        const token = invite[1]!;
        if (req.method === "GET" && !invite[2]) {
          if (!previewLimiter.take(clientIp(req))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
          const r = registry.preview(token);
          return r.ok ? sendJson(res, 200, r.preview) : sendError(res, r.status, r.code, r.message);
        }
        if (req.method === "POST" && invite[2]) {
          if (!joinLimiter.take(clientIp(req))) return sendError(res, 429, "RATE_LIMITED", "Slow down a little and try again.");
          const body = await readJson(req);
          if (!body.ok) return sendError(res, body.status, body.code, body.message);
          const parsed = parseJoin(body.body);
          if (!parsed.ok) return sendError(res, 400, "VALIDATION", parsed.message);
          const r = registry.join(token);
          if (!r.ok) return sendError(res, r.status, r.code, r.message);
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
        if (session) return;
        const found = registry.resolveGuest(msg.tableId, msg.guestToken);
        if (!found) {
          send({ type: "ERROR", code: "UNAUTHENTICATED", message: "This seat link is not valid. Join again from the invite link." });
          ws.close(4003, "unauthenticated");
          return;
        }
        clearTimeout(helloTimer);
        session = found;
        found.table.connect(found.alias, conn);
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
      send(session.table.handle(session.alias, msg));
    });

    ws.on("close", () => {
      clearTimeout(helloTimer);
      if (session) session.table.disconnect(session.alias, conn);
    });
    ws.on("error", () => {
      /* closed by ws; nothing sensitive to log */
    });
  }

  return {
    server,
    registry,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(heartbeat);
        registry.dispose();
        for (const ws of wss.clients) ws.terminate();
        wss.close();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
