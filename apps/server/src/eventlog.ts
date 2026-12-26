/**
 * Append-only, versioned event log (INV-4, INV-5). Interim implementation: in memory (ADR 0002, TD-007).
 * The interface has no update or delete; a durable store replaces InMemoryEventLog later without callers changing.
 */
import type { Visibility } from "@vegas/engine";

export const SCHEMA_VERSION = 1;

export interface NewEvent {
  readonly type: string;
  readonly visibility: Visibility;
  readonly seat?: number;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface StoredEvent extends NewEvent {
  readonly streamId: string;
  readonly seq: number;
  readonly schemaVersion: number;
  readonly occurredAt: string;
}

export class SequenceConflictError extends Error {
  constructor(
    readonly streamId: string,
    readonly expected: number,
    readonly actual: number,
  ) {
    super(`stream ${streamId}: expected next seq ${expected}, append claimed ${actual}`);
  }
}

export interface EventLog {
  /** Appends events after `expectedLastSeq` (0 for a new stream). Rejects duplicates and gaps. */
  append(streamId: string, expectedLastSeq: number, events: readonly NewEvent[], occurredAt: string): readonly StoredEvent[];
  read(streamId: string): readonly StoredEvent[];
  lastSeq(streamId: string): number;
}

export class InMemoryEventLog implements EventLog {
  private readonly streams = new Map<string, StoredEvent[]>();
  // The highest seq each stream has reached. For a healthy stream this equals the row count; after recovery past a
  // refused row (load, below) it can be larger, so new appends continue from the real seq and never reuse one.
  private readonly lasts = new Map<string, number>();

  append(streamId: string, expectedLastSeq: number, events: readonly NewEvent[], occurredAt: string): readonly StoredEvent[] {
    const last = this.lasts.get(streamId) ?? 0;
    // Live appends stay strict: a gap or duplicate here is a real bug and must surface, not be hidden (never mask corruption).
    if (last !== expectedLastSeq) throw new SequenceConflictError(streamId, last + 1, expectedLastSeq + 1);
    const stored = events.map((e, i) =>
      Object.freeze({ ...e, payload: structuredClone(e.payload), streamId, seq: expectedLastSeq + i + 1, schemaVersion: SCHEMA_VERSION, occurredAt }),
    );
    this.streams.set(streamId, [...(this.streams.get(streamId) ?? []), ...stored]);
    this.lasts.set(streamId, last + events.length);
    return stored;
  }

  read(streamId: string): readonly StoredEvent[] {
    return [...(this.streams.get(streamId) ?? [])];
  }

  lastSeq(streamId: string): number {
    return this.lasts.get(streamId) ?? 0;
  }

  /**
   * Restart recovery (A5-1): puts stored events back. A healthy stream is gapless, but a row the store refused to keep
   * (e.g. data written before the encoding fix) leaves a gap. Recovery must survive it rather than crash-loop the whole
   * server, so a gap is reported through `onSkip` (stream id and seq numbers only, never payload content) and the rest
   * of the stream is kept; `lastSeq` then tracks the real seq so later appends never reuse one. Events must arrive per
   * stream in ascending seq (as every store returns them). A duplicate or out-of-order row is skipped, not applied.
   */
  load(events: readonly StoredEvent[], onSkip?: (streamId: string, expected: number, got: number) => void): void {
    for (const e of events) {
      const last = this.lasts.get(e.streamId) ?? 0;
      if (e.seq <= last) {
        onSkip?.(e.streamId, last + 1, e.seq); // duplicate or out of order: already have it or can't place it
        continue;
      }
      if (e.seq !== last + 1) onSkip?.(e.streamId, last + 1, e.seq); // a gap: a refused row; keep going from here
      this.streams.set(e.streamId, [...(this.streams.get(e.streamId) ?? []), Object.freeze({ ...e, payload: structuredClone(e.payload) })]);
      this.lasts.set(e.streamId, e.seq);
    }
  }

  /**
   * Forgets every stream of a table — an ended session unloaded from memory (ADR 0005). Its events stay in the store
   * and `load` reads them back cleanly when the session is next opened, so dropping them here only frees memory.
   */
  drop(tableId: string): void {
    const prefix = `${tableId}:`;
    for (const streamId of [...this.streams.keys()]) {
      if (streamId.startsWith(prefix)) {
        this.streams.delete(streamId);
        this.lasts.delete(streamId);
      }
    }
  }
}
