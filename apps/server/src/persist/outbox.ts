/**
 * Ordered, retrying write queue in front of the Store (ADR 0005, decision D2). Each table has its own chain, so one
 * table's writes land in the order they were queued and a slow table never holds up another. A failed write is
 * retried with backoff until it succeeds; nothing behind it is written first. A batch the database refuses for good
 * (a data or constraint error, SQLSTATE class 22 or 23) is written part by part instead, skipping only the refused
 * rows, each with a log line (SEC-04): one bad row must not stop a table's storage for good. Live play never waits for the queue
 * (INV-13) except where the Table chooses to: chip-moving events, with a bounded wait.
 */
import type { Batch, Store } from "./store";

export interface Durable {
  /** Queues a batch for a table; resolves once it is stored. */
  write(tableId: string, batch: Batch): Promise<void>;
  /** False after a write failed, until a write succeeds again (the Table then stops waiting for writes). */
  healthy(): boolean;
  /** Resolves once everything queued so far for this table is stored. */
  settled(tableId: string): Promise<void>;
}

export interface OutboxOptions {
  readonly logger?: (line: string) => void;
  /** Delay before retry number `attempt` (1, 2, …). Default: 0.5 s doubling to 30 s. */
  readonly retryDelayMs?: (attempt: number) => number;
}

export class Outbox implements Durable {
  private readonly chains = new Map<string, Promise<void>>();
  private ok = true;
  private stopped = false;

  constructor(
    private readonly store: Store,
    private readonly opts: OutboxOptions = {},
  ) {}

  healthy(): boolean {
    return this.ok;
  }

  write(tableId: string, batch: Batch): Promise<void> {
    const prev = this.chains.get(tableId) ?? Promise.resolve();
    const next = prev.then(() => this.attempt(tableId, batch));
    this.chains.set(tableId, next);
    void next.finally(() => {
      if (this.chains.get(tableId) === next) this.chains.delete(tableId);
    });
    return next;
  }

  settled(tableId: string): Promise<void> {
    return this.chains.get(tableId) ?? Promise.resolve();
  }

  /** Waits until everything queued so far is stored, or `timeoutMs` passes. Resolves true when drained. */
  async drain(timeoutMs = 10_000): Promise<boolean> {
    const all = Promise.all([...this.chains.values()]).then(() => true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<boolean>((resolve) => (timer = setTimeout(() => resolve(false), timeoutMs)));
    try {
      return await Promise.race([all, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Stops retrying (shutdown): writes still failing are abandoned. */
  stop(): void {
    this.stopped = true;
  }

  private async attempt(tableId: string, batch: Batch, part: string | null = null): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await this.store.write(tableId, batch);
        if (!this.ok) this.opts.logger?.("[vegas] database writes are succeeding again");
        this.ok = true;
        return;
      } catch (err) {
        const code = errorCode(err);
        if (isPermanent(code)) {
          if (part !== null) {
            // Only the code and the kind of row: database messages can echo row contents (security.md §8.2).
            this.opts.logger?.(`[vegas] database refused one ${part} row for ${tableId} (${code}); it was skipped and is not stored`);
            return;
          }
          this.opts.logger?.(`[vegas] database refused a write for ${tableId} (${code}); storing it row by row, skipping refused rows`);
          for (const [kind, piece] of splitBatch(batch)) await this.attempt(tableId, piece, kind);
          return;
        }
        // Only the error code is logged: database messages can echo row contents (security.md §8.2).
        if (this.ok) this.opts.logger?.(`[vegas] database write failed for ${tableId}; retrying (${code})`);
        this.ok = false;
        if (this.stopped) return;
        const ms = this.opts.retryDelayMs?.(attempt) ?? Math.min(30_000, 500 * 2 ** (attempt - 1));
        await new Promise<void>((resolve) => setTimeout(resolve, ms).unref());
      }
    }
  }
}

/** SQLSTATE classes the same write will always fail with: data exceptions (22) and constraint violations (23). */
function isPermanent(code: string): boolean {
  return /^(22|23)[0-9A-Z]{3}$/.test(code);
}

/** A batch as single-row batches, in the order the store writes them (references first). */
export function splitBatch(b: Batch): [string, Batch][] {
  const out: [string, Batch][] = [];
  for (const a of b.accounts ?? []) out.push(["account", { accounts: [a] }]);
  if (b.table) out.push(["table", { table: b.table }]);
  for (const i of b.invites ?? []) out.push(["invite", { invites: [i] }]);
  for (const p of b.participants ?? []) out.push(["participant", { participants: [p] }]);
  for (const e of b.events ?? []) out.push(["event", { events: [e] }]);
  if (b.snapshot) out.push(["snapshot", { snapshot: b.snapshot }]);
  if (b.endedAt) out.push(["session end", { endedAt: b.endedAt }]);
  for (const r of b.results ?? []) out.push(["session result", { results: [r] }]);
  for (const r of b.settlements ?? []) out.push(["settlement", { settlements: [r] }]);
  for (const r of b.payments ?? []) out.push(["payment", { payments: [r] }]);
  return out;
}

function errorCode(err: unknown): string {
  const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
  return /^[A-Z0-9_]{1,32}$/.test(code) ? code : "error";
}
