/**
 * Bandwidth guard (P5, owner 2026-12-12; migration 20261212120000). Render bills outbound bandwidth past 5 GB a month
 * because a card is on file, and open sign-up means strangers' tables. The server counts every byte it writes to
 * client sockets (HTTP responses and WebSocket frames) and an estimate of what it sends to the database (below), adds
 * them to vegas.bandwidth_usage about once a minute, and:
 * - logs a warning once per period at 3 GB;
 * - refuses new tables at 4 GB ("Vegas is full right now"); tables already open keep playing.
 * The server can't see TLS and connection overhead, which Render also counts, hence the margin below 5 GB. Decimal GB.
 * The period follows Render's billing period, which starts on a configured day of the month (UTC).
 */
import type { Server, ServerResponse } from "node:http";
import type { Socket } from "node:net";
import type { Clock, Timers } from "./clock";
import type { Batch, Store } from "./persist/store";

export const BANDWIDTH_WARN_BYTES = 3_000_000_000;
export const BANDWIDTH_REFUSE_BYTES = 4_000_000_000;
const FLUSH_MS = 60_000;

/**
 * The server's own traffic to the database, which Render bills as "Service-Initiated" (owner, 2026-12-17). The lease
 * renewals and this guard's own write are small, fixed queries, measured once on the wire against Postgres over TLS 1.3
 * (docs/deploy-checklist.md §3). The per-table batches are no longer a flat per-hand guess: write() now counts the real
 * size of each batch it stores, with batchBytes() below (owner, 2026-12-28), so a big latest-state row at a full table
 * is counted as the many kilobytes it is. The socket's byte count still leaves out TCP/IP headers and ACKs.
 */
export const OWN_TRAFFIC = {
  /** One lease renewal (persist/lease.ts), 30 a minute. */
  leaseRenewal: 215,
  /** One renewal at the idle pace, 6 a minute, with its test ring and the listening connection's share. */
  idleLeaseRenewal: 320,
  /** This guard's own write, once a minute. */
  bandwidthFlush: 230,
  /** The database-size query, once a minute on the same poll. */
  dbSize: 215,
} as const;

/**
 * Per written row, a flat allowance for its scalar columns (stream id, table id, type, visibility, timestamp, numbers)
 * and the statement framing, on top of any JSON payload. Set above the real column values measured for 2-, 6- and
 * 9-player hands (db-batch-bytes.test.ts) so the count is never below what goes to the database (owner, 2026-12-28).
 */
const ROW_BYTES = 300;
/**
 * A private event (a player's hole cards) is stored encrypted AND is the per-player cost the wire figure in
 * docs/deploy-checklist.md charges at ~3 KB a player. Count it high enough that batchBytes is never below that figure
 * for a full hand to showdown with 2, 6 or 9 players (db-batch-bytes.test.ts), so the bandwidth guard never under-reports.
 */
const ENC_BYTES = 1400;

/**
 * The size of one database batch, as written (owner, 2026-12-28): the JSON of each event payload and of the latest-state
 * row, a private payload counted at its larger encrypted size, plus a flat per-row allowance for scalar columns and
 * statement framing. A conservative measure — never below the real figure on the wire — and far closer than the old flat
 * per-hand estimate, which missed the latest-state row entirely.
 */
export function batchBytes(b: Batch): number {
  const json = (v: unknown): number => Buffer.byteLength(JSON.stringify(v ?? null));
  let n = 0;
  for (const e of b.events ?? []) n += ROW_BYTES + json(e.payload) + (e.visibility === "PUBLIC" ? 0 : ENC_BYTES);
  if (b.snapshot) n += ROW_BYTES + json(b.snapshot.state);
  if (b.table) n += ROW_BYTES + json(b.table.config) + json(b.table.settings);
  for (const _ of b.invites ?? []) n += ROW_BYTES;
  for (const _ of b.participants ?? []) n += ROW_BYTES;
  for (const _ of b.accounts ?? []) n += ROW_BYTES;
  for (const _ of b.results ?? []) n += ROW_BYTES;
  for (const _ of b.settlements ?? []) n += ROW_BYTES;
  for (const _ of b.payments ?? []) n += ROW_BYTES;
  return n;
}

/** The first day (YYYY-MM-DD, UTC) of the billing period containing `now`, for periods starting on `startDay` (1-28). */
export function periodStart(now: number, startDay: number): string {
  const d = new Date(now);
  let y = d.getUTCFullYear();
  let m = d.getUTCMonth();
  if (d.getUTCDate() < startDay) {
    m -= 1;
    if (m < 0) {
      m = 11;
      y -= 1;
    }
  }
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(startDay).padStart(2, "0")}`;
}

export interface BandwidthStatus {
  readonly periodStart: string;
  readonly bytes: number;
  readonly warnAt: number;
  readonly refuseAt: number;
  readonly refusing: boolean;
}

export class BandwidthMeter {
  private readonly sockets = new Map<Socket, number>();
  private pending = 0;
  private total = 0;
  private period: string;
  private warned = false;
  private timer: unknown = null;
  private flushing: Promise<void> | null = null;

  constructor(
    private readonly opts: { store?: Store | undefined; clock: Clock; timers: Timers; startDay: number; logger: (line: string) => void; flushMs?: number; onFlush?: () => Promise<void> | void },
  ) {
    this.period = periodStart(opts.clock.now(), opts.startDay);
  }

  /** Counts this server's sockets from now on, and reads the period's total so far. */
  attach(server: Server): void {
    server.on("connection", (s: Socket) => {
      this.sockets.set(s, 0);
      s.once("close", () => {
        this.pending += s.bytesWritten - (this.sockets.get(s) ?? 0);
        this.sockets.delete(s);
      });
    });
    this.schedule();
    void this.flush();
  }

  /** Leaves one answer out of the count: Render's own health checks, which it doesn't bill (owner, 2026-12-17). */
  leaveOut(res: ServerResponse): void {
    const s = res.socket;
    if (!s) return;
    const from = s.bytesWritten;
    res.once("finish", () => {
      const sent = s.bytesWritten - from;
      const seen = this.sockets.get(s);
      if (seen === undefined) this.pending -= sent;
      else this.sockets.set(s, seen + sent);
    });
  }

  private schedule(): void {
    this.timer = this.opts.timers.setTimeout(() => {
      void this.flush().finally(() => {
        if (this.timer !== null) this.schedule();
      });
    }, this.opts.flushMs ?? FLUSH_MS);
  }

  /** Adds what was written since the last flush to the database (or memory) and updates the total. */
  flush(): Promise<void> {
    this.flushing ??= this.doFlush().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async doFlush(): Promise<void> {
    this.pending += this.opts.store?.takeOwnTraffic?.() ?? 0;
    for (const [s, seen] of this.sockets) {
      this.pending += s.bytesWritten - seen;
      this.sockets.set(s, s.bytesWritten);
    }
    const now = periodStart(this.opts.clock.now(), this.opts.startDay);
    if (now !== this.period) {
      this.period = now;
      this.total = 0;
      this.warned = false;
    }
    // The stored total only grows: an answer left out after its bytes were counted waits for the next flush.
    const add = Math.max(0, this.pending);
    this.pending -= add;
    try {
      this.total = this.opts.store ? await this.opts.store.addBandwidth(this.period, add) : this.total + add;
      if (!this.warned && this.total >= BANDWIDTH_WARN_BYTES) {
        this.warned = true;
        this.opts.logger(`[vegas] bandwidth: ${(this.total / 1e9).toFixed(2)} GB sent this billing period (since ${this.period}); new tables stop at 4 GB`);
      }
    } catch {
      this.pending += add; // the database is unreachable (or the lease is held elsewhere): try again next time
    }
    // Other periodic work on the same existing poll (owner controls) runs every flush, even when the bandwidth write
    // above failed, so a pause or a close is still picked up; its own failure must not disturb the bandwidth count.
    if (this.opts.onFlush) {
      try {
        await this.opts.onFlush();
      } catch {
        /* the handler keeps its own last-known state */
      }
    }
  }

  /** True once this period's count reaches 4 GB: new tables are refused. */
  get refusing(): boolean {
    return this.total >= BANDWIDTH_REFUSE_BYTES;
  }

  status(): BandwidthStatus {
    return { periodStart: this.period, bytes: this.total, warnAt: BANDWIDTH_WARN_BYTES, refuseAt: BANDWIDTH_REFUSE_BYTES, refusing: this.refusing };
  }

  stop(): void {
    if (this.timer !== null) this.opts.timers.clearTimeout(this.timer);
    this.timer = null;
  }
}
