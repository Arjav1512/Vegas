// security.md §7 — every REST body and WebSocket frame is schema-checked; unknown fields rejected.
import { describe, expect, it } from "vitest";
import { cleanName, parseClientMessage, parseCreateTable, parseJoin, PROTOCOL_VERSION } from "../src/index";

const goodTable = { tableName: "Friday game", hostNickname: "Ana", smallBlind: 1, bigBlind: 2, maxSeats: 6, minBuyIn: 80, actionTimeoutSec: 30, ageConfirmed: true };

describe("protocol version", () => {
  it("is a positive integer", () => expect(Number.isInteger(PROTOCOL_VERSION) && PROTOCOL_VERSION > 0).toBe(true));
});

describe("names", () => {
  it("trims and collapses whitespace", () => {
    expect(cleanName("  Big   Ben  ", { min: 2, max: 20 }, "Nickname")).toEqual({ ok: true, value: "Big Ben" });
  });
  it("rejects control characters, wrong types and bad lengths", () => {
    for (const bad of ["A", "x".repeat(21), "ab\u0007", 42, null]) expect(cleanName(bad, { min: 2, max: 20 }, "Nickname").ok).toBe(false);
  });
  it("counts characters, not UTF-16 units", () => {
    expect(cleanName("🂡🂱", { min: 2, max: 2 }, "Nickname").ok).toBe(true);
  });
});

describe("parseCreateTable", () => {
  it("accepts a valid body", () => {
    expect(parseCreateTable(goodTable)).toEqual({ ok: true, value: goodTable });
  });
  const bad: Array<[string, Record<string, unknown>]> = [
    ["unknown field", { ...goodTable, admin: true }],
    ["no age confirmation", { ...goodTable, ageConfirmed: false }],
    ["fractional blind", { ...goodTable, smallBlind: 0.5 }],
    ["big blind below small blind", { ...goodTable, smallBlind: 5, bigBlind: 2 }],
    ["too many seats", { ...goodTable, maxSeats: 10 }],
    ["one seat", { ...goodTable, maxSeats: 1 }],
    ["min buy-in below big blind", { ...goodTable, minBuyIn: 1 }],
    ["a max buy-in (there is none)", { ...goodTable, maxBuyIn: 400 }],
    ["buy-in above the overflow guard", { ...goodTable, minBuyIn: 2_000_000_000 }],
    ["timer too short", { ...goodTable, actionTimeoutSec: 5 }],
    ["missing name", { ...goodTable, tableName: "" }],
    ["short nickname", { ...goodTable, hostNickname: "A" }],
  ];
  for (const [label, body] of bad) it(`rejects ${label}`, () => expect(parseCreateTable(body).ok).toBe(false));
  it("rejects non-objects", () => {
    for (const b of [null, [], "x", 3]) expect(parseCreateTable(b).ok).toBe(false);
  });
});

describe("parseJoin", () => {
  it("accepts a nickname with age confirmation", () => {
    expect(parseJoin({ nickname: " Ben ", ageConfirmed: true })).toEqual({ ok: true, value: { nickname: "Ben", ageConfirmed: true } });
  });
  it("rejects extras, missing confirmation and non-objects", () => {
    expect(parseJoin({ nickname: "Ben", ageConfirmed: true, isHost: true }).ok).toBe(false);
    expect(parseJoin({ nickname: "Ben" }).ok).toBe(false);
    expect(parseJoin("Ben").ok).toBe(false);
  });
});

describe("parseClientMessage", () => {
  const ok = (v: unknown) => parseClientMessage(JSON.stringify(v));
  it("accepts each frame type", () => {
    const token = "a".repeat(22);
    for (const f of [
      { type: "HELLO", tableId: "tbl_1", guestToken: token },
      { type: "PING", t: 123 },
      { type: "SIT", intentId: "i1", seat: 3, buyIn: 200 },
      { type: "START", intentId: "i2" },
      { type: "ACTION", intentId: "i3", handNumber: 1, action: "RAISE", amount: 6 },
      { type: "ACTION", intentId: "i4", handNumber: 1, action: "FOLD" },
      { type: "SIT_OUT", intentId: "i5" },
      { type: "SIT_IN", intentId: "i6" },
      { type: "LEAVE_SEAT", intentId: "i7" },
      { type: "REBUY", intentId: "i8", amount: 100 },
      { type: "REACT", emoji: "🔥" },
    ]) {
      expect(ok(f)).toEqual({ ok: true, value: f });
    }
  });
  const bad: Array<[string, unknown]> = [
    ["unknown type", { type: "SHOW_ME_THE_DECK" }],
    ["unknown field", { type: "START", intentId: "i", cards: ["Ah"] }],
    ["missing intentId", { type: "START" }],
    ["fractional amount", { type: "ACTION", intentId: "i", handNumber: 1, action: "BET", amount: 2.5 }],
    ["negative amount", { type: "ACTION", intentId: "i", handNumber: 1, action: "BET", amount: -2 }],
    ["unknown action", { type: "ACTION", intentId: "i", handNumber: 1, action: "PEEK" }],
    ["seat out of range", { type: "SIT", intentId: "i", seat: 10, buyIn: 100 }],
    ["short token", { type: "HELLO", tableId: "t", guestToken: "abc" }],
    ["non-numeric ping", { type: "PING", t: "now" }],
    ["array", ["START"]],
    ["reaction outside the fixed set", { type: "REACT", emoji: "🍆" }],
    ["reaction with text", { type: "REACT", emoji: "hello" }],
  ];
  for (const [label, frame] of bad) it(`rejects ${label}`, () => expect(ok(frame).ok).toBe(false));
  it("rejects invalid JSON and oversized frames", () => {
    expect(parseClientMessage("{not json").ok).toBe(false);
    expect(parseClientMessage(JSON.stringify({ type: "PING", t: 1, pad: "x".repeat(5000) })).ok).toBe(false);
  });
});
