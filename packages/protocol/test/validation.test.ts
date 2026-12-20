// security.md §7 — every REST body and WebSocket frame is schema-checked; unknown fields rejected.
import { describe, expect, it } from "vitest";
import { cleanName, parseClientMessage, parseCreateTable, parseJoin, parseRecordPayment, playsBounty, playsRunItTwice, PROTOCOL_VERSION, unplayedRule, VARIANT_KINDS, withPlayedRules } from "../src/index";

const goodTable = { tableName: "Friday game", hostNickname: "Ana", smallBlind: 1, bigBlind: 2, maxSeats: 6, minBuyIn: 80, actionTimeoutSec: 30 };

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
  it("accepts house rules from Create table (E2), with the same rules as UPDATE_SETTINGS", () => {
    const body = { ...goodTable, settings: { runItTwice: true, highHand: true, blindLevels: true } };
    expect(parseCreateTable(body)).toEqual({ ok: true, value: body });
    expect(parseCreateTable({ ...goodTable, settings: { godMode: true } }).ok).toBe(false);
    expect(parseCreateTable({ ...goodTable, settings: { runItTwice: "yes" } }).ok).toBe(false);
  });
  const bad: Array<[string, Record<string, unknown>]> = [
    ["unknown field", { ...goodTable, admin: true }],
    ["an age field (the age gate was removed, RQ-61)", { ...goodTable, ageConfirmed: true }],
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

describe("parseRecordPayment (P4: chips only, no notes)", () => {
  it("accepts a whole number of chips and nothing else", () => {
    expect(parseRecordPayment({ amount: 80 })).toEqual({ ok: true, value: { amount: 80 } });
    for (const bad of [{ amount: 0 }, { amount: -5 }, { amount: 1.5 }, { amount: "80" }, { amount: 80, note: "paid" }, null, []]) expect(parseRecordPayment(bad).ok).toBe(false);
  });
});

describe("parseJoin (following a link needs no details)", () => {
  it("accepts an empty body", () => {
    expect(parseJoin({})).toEqual({ ok: true, value: {} });
    expect(parseJoin(null)).toEqual({ ok: true, value: {} });
  });
  it("rejects any field and non-objects", () => {
    expect(parseJoin({ isHost: true }).ok).toBe(false);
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
      { type: "REQUEST_SEAT", intentId: "i1", seat: 3, nickname: "Ben", stack: 200, away: false },
      { type: "ANSWER_SEAT_REQUEST", intentId: "i9", alias: "sp_x", accept: true, stack: 150, autoApprove: true },
      { type: "ANSWER_SEAT_REQUEST", intentId: "i10", alias: "sp_x", accept: false },
      { type: "ANSWER_CHIPS_REQUEST", intentId: "i10b", alias: "sp_x", accept: true },
      { type: "MARK_AWAY", intentId: "i10c", alias: "sp_x" },
      { type: "RECORD_PAYMENT", intentId: "i10d", settlementId: "stl_abcdefgh12", amount: 56 },
      { type: "REVERSE_PAYMENT", intentId: "i10e", paymentId: "pay_abcdefgh12" },
      { type: "CANCEL_SEAT_REQUEST", intentId: "i11" },
      { type: "SHUFFLE_SEATS", intentId: "i12" },
      { type: "PAUSE", intentId: "i13" },
      { type: "RESUME", intentId: "i14" },
      { type: "END_SESSION", intentId: "i15" },
      { type: "START", intentId: "i2" },
      { type: "ACTION", intentId: "i3", handNumber: 1, action: "RAISE", amount: 6 },
      { type: "ACTION", intentId: "i4", handNumber: 1, action: "FOLD" },
      { type: "SIT_OUT", intentId: "i5" },
      { type: "SIT_IN", intentId: "i6" },
      { type: "LEAVE_SEAT", intentId: "i7" },
      { type: "REBUY", intentId: "i8", amount: 100 },
      { type: "ADJUST_STACK", intentId: "i16", alias: "sp_x", stack: 0, reason: "Cash out early" },
      { type: "SET_COHOST", intentId: "i17", alias: "sp_x", on: true },
      { type: "MUTE", intentId: "i18", alias: "sp_x", on: false },
      { type: "REMOVE_PLAYER", intentId: "i19", alias: "sp_x" },
      { type: "CHAT", intentId: "i20", text: "nice hand" },
      { type: "UPDATE_SETTINGS", intentId: "i21", settings: { liveLog: true, guestChat: false } },
      { type: "REACT", emoji: "🔥" },
      { type: "REACT", phrase: "Nice hand" },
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
    ["seat out of range", { type: "REQUEST_SEAT", intentId: "i", seat: 10, nickname: "Ben", stack: 100, away: false }],
    ["seat request with an age field (removed, RQ-61)", { type: "REQUEST_SEAT", intentId: "i", seat: 1, nickname: "Ben", stack: 100, away: false, ageConfirmed: true }],
    ["seat request with a bad nickname", { type: "REQUEST_SEAT", intentId: "i", seat: 1, nickname: "B", stack: 100, away: false }],
    ["stack adjustment without a reason", { type: "ADJUST_STACK", intentId: "i", alias: "sp_x", stack: 10, reason: "" }],
    ["stack adjustment with a negative stack", { type: "ADJUST_STACK", intentId: "i", alias: "sp_x", stack: -1, reason: "Oops!" }],
    ["chips answer without accept", { type: "ANSWER_CHIPS_REQUEST", intentId: "i", alias: "sp_x" }],
    ["chips answer with an amount (the request's amount is used)", { type: "ANSWER_CHIPS_REQUEST", intentId: "i", alias: "sp_x", accept: true, amount: 500 }],
    ["a payment of zero chips", { type: "RECORD_PAYMENT", intentId: "i", settlementId: "stl_abcdefgh12", amount: 0 }],
    ["a payment of part of a chip", { type: "RECORD_PAYMENT", intentId: "i", settlementId: "stl_abcdefgh12", amount: 2.5 }],
    ["a payment with a note (no notes, INV-12)", { type: "RECORD_PAYMENT", intentId: "i", settlementId: "stl_abcdefgh12", amount: 5, note: "₹500" }],
    ["a payment against a malformed settlement id", { type: "RECORD_PAYMENT", intentId: "i", settlementId: "sp_abcdefgh12", amount: 5 }],
    ["a reversal of a settlement id", { type: "REVERSE_PAYMENT", intentId: "i", paymentId: "stl_abcdefgh12" }],
    ["the old mark-paid toggle", { type: "MARK_PAID", intentId: "i", from: "a", to: "b", amount: 5, paid: true }],
    ["mark away without an alias", { type: "MARK_AWAY", intentId: "i" }],
    ["empty chat", { type: "CHAT", intentId: "i", text: "   " }],
    ["chat over 280 characters", { type: "CHAT", intentId: "i", text: "x".repeat(281) }],
    ["chat with a control character", { type: "CHAT", intentId: "i", text: "hi\u0007" }],
    ["settings with an unknown key", { type: "UPDATE_SETTINGS", intentId: "i", settings: { godMode: true } }],
    ["settings with a wrong type", { type: "UPDATE_SETTINGS", intentId: "i", settings: { liveLog: "yes" } }],
    ["settings that change nothing", { type: "UPDATE_SETTINGS", intentId: "i", settings: {} }],
    ["the old SIT message", { type: "SIT", intentId: "i", seat: 1, buyIn: 100 }],
    ["short token", { type: "HELLO", tableId: "t", guestToken: "abc" }],
    ["non-numeric ping", { type: "PING", t: "now" }],
    ["array", ["START"]],
    ["reaction outside the fixed set", { type: "REACT", emoji: "🍆" }],
    ["reaction with text", { type: "REACT", emoji: "hello" }],
    ["phrase outside the fixed list", { type: "REACT", phrase: "you all stink" }],
    ["phrase with an emoji too", { type: "REACT", phrase: "GG", emoji: "🔥" }],
  ];
  for (const [label, frame] of bad) it(`rejects ${label}`, () => expect(ok(frame).ok).toBe(false));
  it("chat line breaks become spaces", () => {
    expect(ok({ type: "CHAT", intentId: "i", text: " a\nb " })).toEqual({ ok: true, value: { type: "CHAT", intentId: "i", text: "a b" } });
  });
  it("rejects invalid JSON and oversized frames", () => {
    expect(parseClientMessage("{not json").ok).toBe(false);
    expect(parseClientMessage(JSON.stringify({ type: "PING", t: 1, pad: "x".repeat(5000) })).ok).toBe(false);
  });
});

describe("house rules by game (owner, 2026-12-21)", () => {
  it("run it twice in every game but Double Board Omaha; the 7-2 bounty only in No-Limit Hold'em", () => {
    expect(VARIANT_KINDS.filter(playsRunItTwice)).toEqual(["NLHE", "PLO4", "PIN"]);
    expect(VARIANT_KINDS.filter(playsBounty)).toEqual(["NLHE"]);
  });
  it("names the rule a game doesn't play, and turns it off", () => {
    expect(unplayedRule({ variant: "DBO", runItTwice: true, bounty72: 0 })).toBe("Run it twice isn't played in Double Board Omaha.");
    expect(unplayedRule({ variant: "PIN", runItTwice: true, bounty72: 5 })).toBe("The 7-2 bounty is played only in No-Limit Hold'em.");
    expect(unplayedRule({ variant: "NLHE", runItTwice: true, bounty72: 5 })).toBeNull();
    expect(withPlayedRules({ variant: "DBO", runItTwice: true, bounty72: 5, rabbitHunt: true })).toEqual({ variant: "DBO", runItTwice: false, bounty72: 0, rabbitHunt: true });
    expect(withPlayedRules({ variant: "PLO4", runItTwice: true, bounty72: 5 })).toEqual({ variant: "PLO4", runItTwice: true, bounty72: 0 });
  });
});
