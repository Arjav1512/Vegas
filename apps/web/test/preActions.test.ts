import type { LegalView } from "@vegas/protocol";
import { describe, expect, it } from "vitest";
import { keepPreAction, preActionForKey, preActionOptions, resolvePreAction, shortcutFor } from "../src/lib/preActions";

const free: LegalView = { canCheck: true, callAmount: 0, raise: { kind: "BET", min: 2, max: 100 }, allInTo: 100, presets: [] };
const facing: LegalView = { canCheck: false, callAmount: 10, raise: { kind: "RAISE", min: 20, max: 100 }, allInTo: 100, presets: [] };

describe("resolvePreAction", () => {
  it("Check / Fold checks when free, folds facing a bet", () => {
    expect(resolvePreAction("checkFold", free)).toBe("CHECK");
    expect(resolvePreAction("checkFold", facing)).toBe("FOLD");
  });
  it("Check only checks; facing a bet it does nothing so you can decide", () => {
    expect(resolvePreAction("check", free)).toBe("CHECK");
    expect(resolvePreAction("check", facing)).toBeNull();
  });
  it("Call any calls whatever it costs (or checks when free)", () => {
    expect(resolvePreAction("callAny", facing)).toBe("CALL");
    expect(resolvePreAction("callAny", free)).toBe("CHECK");
    expect(resolvePreAction(null, facing)).toBeNull();
  });
});

describe("keepPreAction", () => {
  const s = (key: string, currentBet: number) => ({ key, currentBet });
  it("resets everything on a new street or hand", () => {
    for (const p of ["checkFold", "check", "callAny"] as const) expect(keepPreAction(p, s("1:FLOP", 0), s("1:TURN", 0))).toBeNull();
    expect(keepPreAction("callAny", s("1:RIVER", 0), s("2:PREFLOP", 2))).toBeNull();
  });
  it("Call 20 calls when your turn comes with the bet unchanged, and is dropped on a raise", () => {
    expect(resolvePreAction("call", facing)).toBe("CALL");
    expect(keepPreAction("call", s("1:FLOP", 10), s("1:FLOP", 10))).toBe("call");
    expect(keepPreAction("call", s("1:FLOP", 10), s("1:FLOP", 30))).toBeNull();
  });
  it("offers three pills in the action-button slots, labels on one line", () => {
    expect(preActionOptions(0).map((o) => o.label)).toEqual(["Check / Fold", "Check", "Call any"]);
    // Facing a bet (S6b): Fold · Call N · Call any, keys F / C / A; no bet: F / K / A.
    expect(preActionOptions(20).map((o) => o.label)).toEqual(["Fold", "Call 20", "Call any"]);
    expect(preActionOptions(20).map((o) => o.key)).toEqual(["F", "C", "A"]);
    expect(preActionOptions(0).map((o) => o.key)).toEqual(["F", "K", "A"]);
    expect(preActionOptions(0)[0]!.rule).toBe("Checks if it can. Folds if anyone bets.");
    expect(preActionForKey("a", 20)).toBe("callAny");
    expect(preActionForKey("a", 0)).toBe("callAny");
    expect(preActionForKey("c", 0)).toBeNull();
    expect(preActionForKey("k", 20)).toBeNull();
  });
  it("drops Check when someone bets, keeps Check / Fold and Call any", () => {
    expect(keepPreAction("check", s("1:FLOP", 0), s("1:FLOP", 10))).toBeNull();
    expect(keepPreAction("checkFold", s("1:FLOP", 0), s("1:FLOP", 10))).toBe("checkFold");
    expect(keepPreAction("callAny", s("1:FLOP", 10), s("1:FLOP", 40))).toBe("callAny");
    expect(keepPreAction("check", s("1:FLOP", 0), s("1:FLOP", 0))).toBe("check");
  });
});

describe("shortcutFor", () => {
  it("maps F, K, C and R only when the action is legal", () => {
    expect(shortcutFor("f", facing, false)).toBe("FOLD");
    expect(shortcutFor("F", free, false)).toBe("FOLD");
    expect(shortcutFor("k", free, false)).toBe("CHECK");
    expect(shortcutFor("k", facing, false)).toBeNull();
    expect(shortcutFor("c", facing, false)).toBe("CALL");
    expect(shortcutFor("c", free, false)).toBeNull();
    expect(shortcutFor("r", facing, false)).toBe("OPEN_RAISE");
    expect(shortcutFor("r", { ...facing, raise: null }, false)).toBeNull();
  });
  it("with the raise controls open, Enter confirms and Esc cancels; letters do nothing", () => {
    expect(shortcutFor("Enter", facing, true)).toBe("CONFIRM");
    expect(shortcutFor("Escape", facing, true)).toBe("CANCEL");
    expect(shortcutFor("f", facing, true)).toBeNull();
  });
});


describe("K is the only key that checks; C never checks (owner, 2026-12-05)", () => {
  // Every situation where checking is legal: before the flop in the big blind, on each street with no bet, with
  // only an all-in left to bet, and with no bet or raise possible at all.
  const checkable: LegalView[] = [
    free,
    { ...free, raise: { kind: "RAISE", min: 4, max: 100 } },
    { ...free, raise: null },
    { ...free, raise: { kind: "BET", min: 100, max: 100 }, allInTo: 100 },
    { ...free, presets: [{ label: "Pot", amount: 6 }] },
  ];
  it("K checks on your turn whenever checking is legal", () => {
    for (const legal of checkable) for (const key of ["k", "K"]) expect(shortcutFor(key, legal, false)).toBe("CHECK");
  });
  it("C never checks: with nothing to call it does nothing; facing a bet it calls", () => {
    for (const legal of checkable) for (const key of ["c", "C"]) expect(shortcutFor(key, legal, false)).toBeNull();
    expect(shortcutFor("c", facing, false)).toBe("CALL");
    expect(shortcutFor("k", facing, false)).toBeNull();
  });
  it("K picks the Check pre-action when no bet is facing; C only picks Call N; A always picks Call any", () => {
    expect(preActionForKey("k", 0)).toBe("check");
    expect(preActionForKey("K", 0)).toBe("check");
    expect(preActionForKey("c", 0)).toBeNull();
    expect(preActionForKey("c", 20)).toBe("call");
    for (const owe of [0, 20]) expect(preActionForKey("a", owe)).toBe("callAny");
    for (const owe of [0, 20]) expect(preActionOptions(owe).find((o) => o.id === "callAny")!.key).toBe("A");
    for (const owe of [0, 20]) expect(["check", "checkFold"]).not.toContain(preActionForKey("c", owe));
  });
  it("the key labels follow the labels: Check shows K, Call shows C", () => {
    expect(preActionOptions(0).find((o) => o.id === "check")!.key).toBe("K");
    expect(preActionOptions(20).find((o) => o.id === "call")!.key).toBe("C");
    expect(preActionOptions(0).some((o) => o.label.includes("Check") && o.key === "C")).toBe(false);
  });
});
