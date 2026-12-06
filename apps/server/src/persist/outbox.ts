/**
 * Ordered, retrying write queue in front of the Store (ADR 0005, decision D2). Each table has its own chain, so one
 * table's writes land in the order they were queued and a slow table never holds up another. A failed write is
 * retried with backoff until it succeeds; nothing behind it is written first. Live play never waits for the queue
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

  private async attempt(tableId: string, batch: Batch): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await this.store.write(tableId, batch);
        if (!this.ok) this.opts.logger?.("[vegas] database writes are succeeding again");
        this.ok = true;
        return;
      } catch (err) {
        // Only the error code is logged: database messages can echo row contents (security.md §8.2).
        if (this.ok) this.opts.logger?.(`[vegas] database write failed for ${tableId}; retrying (${errorCode(err)})`);
        this.ok = false;
        if (this.stopped) return;
        const ms = this.opts.retryDelayMs?.(attempt) ?? Math.min(30_000, 500 * 2 ** (attempt - 1));
        await new Promise<void>((resolve) => setTimeout(resolve, ms).unref());
      }
    }
  }
}

function errorCode(err: unknown): string {
  const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
  return /^[A-Z0-9_]{1,32}$/.test(code) ? code : "error";
}
