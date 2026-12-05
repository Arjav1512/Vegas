import { describe, expect, it } from "vitest";
import { ruleSettings } from "../src/pages/CreateTable";

describe("start a new table with these settings (E7)", () => {
  it("keeps the finished session's amounts for rules left on", () => {
    const base = { bounty72: 10, bombPotEvery: 5, jackpotCapBB: 50 };
    expect(ruleSettings(new Set(["bounty", "bombPots"]), 2, false, base)).toMatchObject({ bounty72: 10, bombPotEvery: 5, jackpotCapBB: 50 });
    expect(ruleSettings(new Set(), 2, false, base)).toMatchObject({ bounty72: 0, bombPotEvery: 0 });
  });
});
