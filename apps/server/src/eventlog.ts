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

  append(streamId: string, expectedLastSeq: number, events: readonly NewEvent[], occurredAt: string): readonly StoredEvent[] {
    const stream = this.streams.get(streamId) ?? [];
    if (stream.length !== expectedLastSeq) throw new SequenceConflictError(streamId, stream.length + 1, expectedLastSeq + 1);
    const stored = events.map((e, i) =>
      Object.freeze({ ...e, payload: structuredClone(e.payload), streamId, seq: expectedLastSeq + i + 1, schemaVersion: SCHEMA_VERSION, occurredAt }),
    );
    this.streams.set(streamId, [...stream, ...stored]);
    return stored;
  }

  read(streamId: string): readonly StoredEvent[] {
    return [...(this.streams.get(streamId) ?? [])];
  }

  lastSeq(streamId: string): number {
    return this.streams.get(streamId)?.length ?? 0;
  }

  /** Restart recovery: puts stored events back, each stream in order and without gaps (they were appended so). */
  load(events: readonly StoredEvent[]): void {
    for (const e of events) {
      const stream = this.streams.get(e.streamId) ?? [];
      if (e.seq !== stream.length + 1) throw new SequenceConflictError(e.streamId, stream.length + 1, e.seq);
      stream.push(Object.freeze({ ...e, payload: structuredClone(e.payload) }));
      this.streams.set(e.streamId, stream);
    }
  }
}
