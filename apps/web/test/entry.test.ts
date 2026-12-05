import { describe, expect, it } from "vitest";
import { invitePathOf } from "../src/pages/Landing";
import { ruleSettings } from "../src/pages/CreateTable";

describe("entry pages (E1, E2)", () => {
  it("reads an invite link pasted as a URL or a path", () => {
    const code = "abcdefghijklmnopqrstuvwx";
    expect(invitePathOf(`https://vegas.example/join/${code}`)).toBe(`/join/${code}`);
    expect(invitePathOf(`  /join/${code}/  `)).toBe(`/join/${code}`);
    expect(invitePathOf(`https://vegas.example/join/${code}?x=1`)).toBe(`/join/${code}`);
    expect(invitePathOf("hello")).toBeNull();
    expect(invitePathOf("/join/short")).toBeNull();
  });
  it("turns the house-rule chips into table settings", () => {
    expect(ruleSettings(new Set(["runItTwice", "bounty", "bombPots"]), 2, true)).toEqual({ runItTwice: true, rabbitHunt: false, bounty72: 4, bombPotEvery: 10, jackpot: false, highHand: false, blindLevels: true });
    expect(ruleSettings(new Set(), 2, false)).toMatchObject({ bounty72: 0, bombPotEvery: 0, blindLevels: false });
  });
});
