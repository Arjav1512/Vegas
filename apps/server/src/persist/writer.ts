/**
 * Durable startup with one writer at a time (lease.ts, docs/deployment.md "One writer during a deploy"). Used by
 * main.ts and by the integration tests, so the handover the tests check is the one production runs.
 *
 * The app is created at once with `restore` still pending: it answers health checks (so Render can switch traffic
 * to it) while it waits for the lease. The first player request (not Render's own port check) calls `onDemand`, which
 * asks the previous server to hand over. Once the lease is ours, the tables are loaded and put back, and player requests proceed.
 */
import type postgres from "postgres";
import type { App } from "../app";
import { OWN_TRAFFIC } from "../bandwidth";
import { PgLease, type LeaseTimings } from "./lease";
import { PostgresStore } from "./postgres";
import type { LoadedTable } from "./store";

export interface DurableOptions {
  readonly logger: (line: string) => void;
  /** Another server took the lease: production exits the process. */
  readonly onLost: () => void;
  readonly timings?: LeaseTimings;
  readonly now?: () => number;
  /** Ask a running server to hand over when players arrive. Production only (main.ts): never from a laptop. */
  readonly takeover?: boolean;
}

export interface DurableServer {
  readonly store: PostgresStore;
  readonly lease: PgLease;
  /** Resolves with the stored tables once this server holds the lease. */
  readonly restore: Promise<readonly LoadedTable[]>;
  readonly onDemand: () => void;
  /** Gives the lease the app to retire when a newer server asks for a handover. */
  attach(app: App): void;
  /** Shutdown: stop serving, store everything, let go of the lease, close. */
  shutdown(): Promise<void>;
}

export function startDurable(sql: postgres.Sql, key: Buffer, opts: DurableOptions): DurableServer {
  const lease = new PgLease(sql, {
    logger: opts.logger,
    idle: () => app !== null && app.registry.openCount() === 0,
    onRenewal: (rang) => store.countOwnTraffic(rang ? OWN_TRAFFIC.idleLeaseRenewal : OWN_TRAFFIC.leaseRenewal),
    ...(opts.timings ? { timings: opts.timings } : {}),
  });
  const store: PostgresStore = new PostgresStore(sql, key, lease.holder, opts.logger);
  let onDemand!: () => void;
  const demand = new Promise<void>((resolve) => (onDemand = resolve));
  let app: App | null = null;

  const restore = (async (): Promise<readonly LoadedTable[]> => {
    await lease.acquire(demand, opts.takeover ?? true);
    const tables = await store.loadOpen((opts.now ?? Date.now)());
    opts.logger(`[vegas] storage: Postgres (${tables.length} table(s) to restore)`);
    lease.start({
      onTakeover: () => {
        opts.logger("[vegas] a newer server is taking over: storing everything and handing over");
        void (app ? app.retire() : Promise.resolve())
          .then(() => lease.release())
          .then(() => opts.logger("[vegas] handed over; waiting to be stopped"));
      },
      onLost: () => {
        opts.logger("[vegas] another server holds the write lease; stopping");
        opts.onLost();
      },
    });
    return tables;
  })();

  return {
    store,
    lease,
    restore,
    onDemand,
    attach: (a) => {
      app = a;
    },
    shutdown: async () => {
      await app?.retire();
      await lease.release();
      await app?.close();
    },
  };
}
