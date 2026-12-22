import { uniformInt } from "@vegas/engine";
import { describe, expect, it } from "vitest";
import { InMemoryEventLog, SCHEMA_VERSION, SequenceConflictError, type StoredEvent } from "../src/eventlog";
import { RateLimiter } from "../src/ratelimit";
import { cryptoRng } from "../src/rng";
import { hashToken, newId, newToken } from "../src/tokens";
import { ManualTime } from "./helpers";

describe("tokens (security.md §6)", () => {
  it("carry at least 128 bits, URL-safe, and are unique", () => {
    const tokens = new Set(Array.from({ length: 1000 }, () => newToken()));
    expect(tokens.size).toBe(1000);
    for (const t of tokens) {
      expect(t).toMatch(/^[A-Za-z0-9_-]{22,}$/);
      expect(Buffer.from(t, "base64url").length).toBeGreaterThanOrEqual(16);
    }
  });
  it("are stored as SHA-256 hashes", () => {
    const t = newToken();
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).not.toContain(t);
    expect(hashToken(t)).toBe(hashToken(t));
  });
  it("ids are prefixed and opaque", () => {
    expect(newId("tbl")).toMatch(/^tbl_[A-Za-z0-9_-]{12}$/);
  });
});

describe("cryptoRng (production Rng)", () => {
  it("produces 32-bit values across the range and refills its pool", () => {
    const rng = cryptoRng(8);
    const values = Array.from({ length: 100 }, () => rng.nextUint32());
    expect(values.every((v) => Number.isInteger(v) && v >= 0 && v < 2 ** 32)).toBe(true);
    expect(new Set(values).size).toBeGreaterThan(95);
  });
  it("drives the engine's unbiased uniformInt", () => {
    const rng = cryptoRng();
    const counts = [0, 0, 0];
    for (let i = 0; i < 3000; i++) counts[uniformInt(rng, 3)]!++;
    for (const c of counts) expect(c).toBeGreaterThan(800);
  });
});

describe("InMemoryEventLog (INV-4, INV-5)", () => {
  const ev = (type: string) => ({ type, visibility: "PUBLIC" as const, payload: { type } });
  it("appends with gapless sequence numbers and a schema version", () => {
    const log = new InMemoryEventLog();
    log.append("s", 0, [ev("A"), ev("B")], "2026-12-02T00:00:00.000Z");
    log.append("s", 2, [ev("C")], "2026-12-02T00:00:01.000Z");
    expect(log.read("s").map((e) => [e.seq, e.type, e.schemaVersion])).toEqual([
      [1, "A", SCHEMA_VERSION],
      [2, "B", SCHEMA_VERSION],
      [3, "C", SCHEMA_VERSION],
    ]);
    expect(log.lastSeq("s")).toBe(3);
    expect(log.lastSeq("other")).toBe(0);
  });
  it("rejects duplicates and gaps", () => {
    const log = new InMemoryEventLog();
    log.append("s", 0, [ev("A")], "t");
    expect(() => log.append("s", 0, [ev("dup")], "t")).toThrow(SequenceConflictError);
    expect(() => log.append("s", 5, [ev("gap")], "t")).toThrow(SequenceConflictError);
    expect(log.read("s")).toHaveLength(1);
  });
  it("restart recovery tolerates a missing row: it keeps the rest, tracks the real last seq, and never throws", () => {
    // A row the store refused to write (e.g. before the encoding fix) leaves a gap in the stored stream.
    // Recovery must survive it rather than crash-loop the whole server.
    const at = "2026-12-02T00:00:00.000Z";
    const stored = (seq: number, type: string): StoredEvent => ({ streamId: "s", seq, type, visibility: "PUBLIC", payload: { type }, schemaVersion: SCHEMA_VERSION, occurredAt: at });
    const log = new InMemoryEventLog();
    const skipped: number[] = [];
    expect(() => log.load([stored(1, "A"), stored(2, "B"), stored(4, "D")], (_s, _exp, got) => skipped.push(got))).not.toThrow();
    expect(log.read("s").map((e) => e.seq)).toEqual([1, 2, 4]); // the rest is kept
    expect(skipped).toEqual([4]); // the gap was reported, not hidden
    expect(log.lastSeq("s")).toBe(4); // the real last seq, not the row count
    // A new append continues after the real last seq, so it never collides with a seq already in the store.
    const [appended] = log.append("s", log.lastSeq("s"), [ev("E")], at);
    expect(appended!.seq).toBe(5);
  });
  it("restart recovery skips a duplicate or out-of-order stored row without throwing", () => {
    const stored = (seq: number): StoredEvent => ({ streamId: "s", seq, type: "X", visibility: "PUBLIC", payload: {}, schemaVersion: SCHEMA_VERSION, occurredAt: "t" });
    const log = new InMemoryEventLog();
    expect(() => log.load([stored(1), stored(2), stored(2), stored(1)])).not.toThrow();
    expect(log.read("s").map((e) => e.seq)).toEqual([1, 2]);
    expect(log.lastSeq("s")).toBe(2);
  });
  it("is append-only: stored events are frozen copies and reads cannot alter the log", () => {
    const log = new InMemoryEventLog();
    const payload = { n: 1 };
    log.append("s", 0, [{ type: "A", visibility: "PUBLIC", payload }], "t");
    payload.n = 2;
    const read = log.read("s") as unknown as { payload: { n: number } }[];
    expect(read[0]!.payload.n).toBe(1);
    expect(Object.isFrozen(read[0])).toBe(true);
    (read as unknown[]).pop();
    expect(log.read("s")).toHaveLength(1);
    expect(Object.keys(Object.getPrototypeOf(log))).not.toContain("delete");
    expect(typeof (log as unknown as Record<string, unknown>).update).toBe("undefined");
  });
});

describe("RateLimiter", () => {
  it("allows up to the limit per window, then resets", () => {
    const time = new ManualTime();
    const rl = new RateLimiter(2, 1000, time);
    expect([rl.take("a"), rl.take("a"), rl.take("a"), rl.take("b")]).toEqual([true, true, false, true]);
    time.advance(1000);
    expect(rl.take("a")).toBe(true);
  });
});

describe("lanAddresses", () => {
  it("lists reachable IPv4 addresses and skips loopback, link-local and IPv6", async () => {
    const { lanAddresses } = await import("../src/net");
    const base = { netmask: "", mac: "00:00:00:00:00:00", cidr: null, scopeid: 0 };
    const addrs = lanAddresses({
      lo0: [{ ...base, address: "127.0.0.1", family: "IPv4", internal: true }],
      en0: [
        { ...base, address: "192.168.1.23", family: "IPv4", internal: false },
        { ...base, address: "fe80::1", family: "IPv6", internal: false },
      ],
      en8: [{ ...base, address: "169.254.10.20", family: "IPv4", internal: false }],
    } as never);
    expect(addrs).toEqual(["192.168.1.23"]);
  });
});
