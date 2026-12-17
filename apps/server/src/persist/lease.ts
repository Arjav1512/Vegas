/**
 * One writer at a time (docs/deployment.md, "One writer during a deploy"). Render overlaps the old and the new
 * server for about a minute on every deploy; both would otherwise write the same tables. The lease is a single row
 * in vegas.server_lease:
 *
 * - A starting server waits until the lease is free (released, or expired after a crash) and only then loads the
 *   tables, so it sees everything the previous server stored.
 * - Once players reach the new server (`demand`), it asks the holder to hand over; the holder notices within
 *   `renewMs`, stores what is queued, closes its connections (clients reconnect to the new server) and releases.
 * - The holder renews every `renewMs`. If a renewal finds someone else holding the lease, the server has been
 *   replaced and must stop (`onLost`).
 * - With no table open, the holder renews only every `idleRenewMs` (the renewals are most of an idle server's billed
 *   bandwidth). A waiting server rings a doorbell (Postgres NOTIFY) when it starts waiting and when it asks: the holder
 *   then renews at once, and every `renewMs` for as long as the other one waits, so a handover is never slower for it.
 *   Each idle renewal also rings the holder's own bell. If that isn't heard, the bell doesn't work (a pooler that drops
 *   notifications, a lost connection) and the holder goes back to `renewMs` until it is.
 * - Every write checks the lease inside its own transaction (PostgresStore's fence), so a replaced server cannot
 *   write even before it notices.
 *
 * Only SQLSTATE codes are logged.
 */
import { randomUUID } from "node:crypto";
import type postgres from "postgres";

export interface LeaseTimings {
  /** How long a lease lasts without renewal (a crashed holder is replaced after this). */
  readonly ttlMs: number;
  /** How often the holder renews and checks for a takeover request. */
  readonly renewMs: number;
  /** How often a waiting server retries. */
  readonly pollMs: number;
  /** How often an idle holder renews while its doorbell works. Below `ttlMs`, so the lease never lapses in between. */
  readonly idleRenewMs: number;
  /** How often a waiting server rings. The holder stays at `renewMs` for three of these after the last ring. */
  readonly ringMs: number;
}

export const DEFAULT_LEASE_TIMINGS: LeaseTimings = { ttlMs: 15_000, renewMs: 2_000, pollMs: 1_000, idleRenewMs: 10_000, ringMs: 10_000 };

/** The doorbell's channel. Payloads: the holder's own id (its test ring), or anything else (a server is waiting). */
const BELL = "vegas_lease";

export interface LeaseEvents {
  /** A newer server asked for the lease: store everything, close connections, then call release(). */
  onTakeover(): void;
  /** Another server holds the lease: this one must stop at once. */
  onLost(): void;
}

export class PgLease {
  readonly holder = randomUUID();
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The last test ring was heard, so a waiting server's ring will be too. */
  private bellWorks = false;
  private bellRung = false;
  /** When another server last rang (Date.now()). */
  private waiterAt = -Infinity;
  private unlisten: (() => Promise<void>) | null = null;
  private stopped = false;
  private handingOver = false;
  private lost = false;

  constructor(
    private readonly sql: postgres.Sql,
    private readonly opts: {
      readonly timings?: LeaseTimings;
      readonly logger?: (line: string) => void;
      /** Called for every renewal sent (`rang`: with a test ring), for the bandwidth guard's estimate (bandwidth.ts). */
      readonly onRenewal?: (rang: boolean) => void;
      /** True while no table is open: renewals may then slow down. Absent: never. */
      readonly idle?: () => boolean;
    } = {},
  ) {}

  private get t(): LeaseTimings {
    return this.opts.timings ?? DEFAULT_LEASE_TIMINGS;
  }

  /** Tries once to take the lease: free, expired, or already ours. */
  async tryAcquire(): Promise<boolean> {
    const rows = await this.sql`
      insert into vegas.server_lease as l (id, holder, expires_at, takeover_by, acquired_at)
      values (1, ${this.holder}, now() + ${this.t.ttlMs} * interval '1 millisecond', null, now())
      on conflict (id) do update set holder = excluded.holder, expires_at = excluded.expires_at, takeover_by = null, acquired_at = now()
        where l.expires_at < now() or l.holder = excluded.holder
      returning holder`;
    return rows.length === 1;
  }

  /**
   * Waits until this server holds the lease. Once `demand` resolves (players are reaching this server), asks the
   * current holder to hand over, unless `ask` is false: a development server pointed at the production database
   * must never take the tables from the live server, so it only waits for a free lease. Database errors are
   * retried: the table may not exist yet if this server started before Supabase applied the migration.
   */
  async acquire(demand: Promise<void>, ask = true): Promise<void> {
    let wanted = false;
    let asked = false;
    let failing = "";
    let rangAt = -Infinity;
    void demand.then(() => (wanted = true));
    for (;;) {
      if (this.stopped) throw new Error("lease: stopped while waiting");
      try {
        if (await this.tryAcquire()) {
          if (failing) this.opts.logger?.("[vegas] lease: database reachable again");
          return;
        }
        failing = "";
        if (wanted && !asked && !ask) {
          asked = true;
          this.opts.logger?.("[vegas] lease: another server is using this database; waiting (a development server never takes over)");
        }
        if (wanted && !asked) {
          await this.sql`update vegas.server_lease set takeover_by = ${this.holder} where id = 1 and holder <> ${this.holder}
                         returning pg_notify(${BELL}, 'waiting')`;
          rangAt = Date.now();
          asked = true;
          this.opts.logger?.("[vegas] lease: players are arriving; asked the previous server to hand over");
        }
        if (Date.now() - rangAt >= this.t.ringMs) {
          await this.sql`select pg_notify(${BELL}, 'waiting')`;
          rangAt = Date.now();
        }
      } catch (err) {
        const code = sqlState(err);
        if (code !== failing) this.opts.logger?.(`[vegas] lease: waiting for the database (${code})`);
        failing = code;
      }
      await sleep(this.t.pollMs);
    }
  }

  /** Starts renewing (after acquire). */
  start(events: LeaseEvents): void {
    this.schedule(events);
    if (!this.opts.idle) return;
    // The bell has its own connection. If it can't listen, bellWorks stays false and nothing slows down.
    void this.sql
      .listen(BELL, (payload) => {
        if (payload === this.holder) {
          this.bellWorks = true;
          this.bellRung = false;
          return;
        }
        this.waiterAt = Date.now();
        void this.renew(events);
      })
      .then(
        (l) => {
          this.unlisten = l.unlisten;
          if (this.stopped) this.dropBell();
        },
        () => {},
      );
  }

  private schedule(events: LeaseEvents): void {
    clearTimeout(this.timer);
    if (this.stopped || this.lost) return;
    const slow = this.bellWorks && this.opts.idle?.() === true && Date.now() - this.waiterAt > 3 * this.t.ringMs;
    this.timer = setTimeout(() => void this.renew(events), slow ? this.t.idleRenewMs : this.t.renewMs);
    this.timer.unref();
  }

  private dropBell(): void {
    void this.unlisten?.().catch(() => {});
    this.unlisten = null;
  }

  private async renew(events: LeaseEvents): Promise<void> {
    if (this.stopped || this.lost) return;
    // The test ring is only sent while idle, when its answer matters. One still unheard by now means the bell is broken.
    if (this.bellRung) this.bellWorks = false;
    const ring = this.opts.idle?.() === true;
    this.bellRung = ring;
    this.opts.onRenewal?.(ring);
    // Before the query, not after it: a query that hangs (a dead connection) must not stop the renewals.
    this.schedule(events);
    try {
      const rows = ring
        ? await this.sql<{ takeover_by: string | null }[]>`
            update vegas.server_lease set expires_at = now() + ${this.t.ttlMs} * interval '1 millisecond'
            where id = 1 and holder = ${this.holder} returning takeover_by, pg_notify(${BELL}, ${this.holder})`
        : await this.sql<{ takeover_by: string | null }[]>`
            update vegas.server_lease set expires_at = now() + ${this.t.ttlMs} * interval '1 millisecond'
            where id = 1 and holder = ${this.holder} returning takeover_by`;
      if (rows.length === 0) {
        this.lost = true;
        this.stop();
        events.onLost();
      } else if (rows[0]!.takeover_by && !this.handingOver) {
        this.handingOver = true;
        events.onTakeover();
      }
    } catch {
      // The database is unreachable: keep trying. The write fence keeps the data safe meanwhile.
      // Not at the idle pace, though.
      if (this.bellWorks) {
        this.bellWorks = false;
        this.schedule(events);
      }
    }
  }

  /** Lets go of the lease (after everything is stored). The waiting server takes it within its poll interval. */
  async release(): Promise<void> {
    this.stop();
    if (this.lost) return;
    try {
      await this.sql`update vegas.server_lease set expires_at = now() - interval '1 second', takeover_by = null where id = 1 and holder = ${this.holder}`;
    } catch (err) {
      this.opts.logger?.(`[vegas] lease: could not release (${sqlState(err)}); the next server takes over when it expires`);
    }
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.dropBell();
  }
}

/** A write by a server that no longer holds the lease (it has been replaced). */
export class LeaseLostError extends Error {
  readonly code = "LEASE_LOST";
  constructor() {
    super("This server no longer holds the write lease.");
  }
}

function sqlState(err: unknown): string {
  const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
  return /^[A-Z0-9_]{1,32}$/.test(code) ? code : "error";
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms).unref());
