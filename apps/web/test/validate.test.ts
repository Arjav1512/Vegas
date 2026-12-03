import { describe, expect, it } from "vitest";
import { buyInError, parseWhole, validateTableForm, type TableForm } from "../src/lib/validate";

const good: TableForm = { tableName: "Friday", hostNickname: "Ana", smallBlind: "1", bigBlind: "2", maxSeats: "9", minBuyIn: "80", actionTimeoutSec: "30" };

describe("parseWhole", () => {
  it("accepts plain whole positive numbers only", () => {
    expect(parseWhole("40")).toBe(40);
    for (const bad of ["", "0", "040", "4.0", "4.5", "-4", "+4", "4e1", " 4", "4 ", "1,000", "abc", "0x10"]) expect(parseWhole(bad)).toBeNull();
  });
  it("respects the maximum", () => {
    expect(parseWhole("120", 120)).toBe(120);
    expect(parseWhole("121", 120)).toBeNull();
  });
});

describe("validateTableForm", () => {
  it("accepts a valid form and returns numbers", () => {
    expect(validateTableForm(good)).toEqual({ value: { tableName: "Friday", hostNickname: "Ana", smallBlind: 1, bigBlind: 2, maxSeats: 9, minBuyIn: 80, actionTimeoutSec: 30 }, errors: {} });
  });
  it("allows small blind equal to big blind", () => {
    expect(validateTableForm({ ...good, smallBlind: "2" }).value).not.toBeNull();
  });
  const cases: Array<[string, Partial<TableForm>, keyof TableForm, RegExp]> = [
    ["small blind above big blind", { smallBlind: "5", bigBlind: "2" }, "bigBlind", /at least the small blind/],
    ["min buy-in below big blind", { bigBlind: "10", smallBlind: "5", minBuyIn: "8" }, "minBuyIn", /at least the big blind \(10\)/],
    ["leading zero", { smallBlind: "01" }, "smallBlind", /leading zeros/],
    ["decimal", { bigBlind: "2.5" }, "bigBlind", /whole number/],
    ["zero", { minBuyIn: "0" }, "minBuyIn", /whole number/],
    ["empty", { minBuyIn: "" }, "minBuyIn", /Enter/],
    ["timer too short", { actionTimeoutSec: "5" }, "actionTimeoutSec", /10–120/],
    ["timer too long", { actionTimeoutSec: "300" }, "actionTimeoutSec", /up to 120/],
    ["short nickname", { hostNickname: " A " }, "hostNickname", /2–20/],
    ["empty table name", { tableName: "   " }, "tableName", /name/],
  ];
  for (const [label, patch, field, message] of cases) {
    it(`rejects ${label}`, () => {
      const r = validateTableForm({ ...good, ...patch });
      expect(r.value).toBeNull();
      expect(r.errors[field]).toMatch(message);
    });
  }
});

describe("buyInError (no maximum)", () => {
  it("requires at least the minimum and nothing more", () => {
    expect(buyInError("80", 80)).toBeNull();
    expect(buyInError("1000000", 80)).toBeNull();
    expect(buyInError("79", 80)).toMatch(/at least 80/);
    expect(buyInError("080", 80)).toMatch(/leading zeros/);
  });
});
