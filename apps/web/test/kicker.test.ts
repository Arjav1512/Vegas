import { describe, expect, it } from "vitest";
import { kickerText } from "../src/lib/kicker";

describe("kickers in words (after a showdown)", () => {
  it("pairs, two pair, trips and quads name their top side card", () => {
    expect(kickerText("Pair of kings", ["Kh", "Kc", "Ah", "9s", "7h"])).toBe("Ace kicker");
    expect(kickerText("Two pair, sevens and twos", ["7s", "7d", "2h", "2c", "Kh"])).toBe("King kicker");
    expect(kickerText("Three of a kind, nines", ["9s", "9c", "9d", "Qh", "4c"])).toBe("Queen kicker");
    expect(kickerText("Four of a kind, nines", ["9c", "9d", "9h", "9s", "Ks"])).toBe("King kicker");
  });
  it("high card names the second card; made hands have no kicker", () => {
    expect(kickerText("High card, king", ["Kh", "Js", "Th", "9s", "7c"])).toBe("Jack kicker");
    for (const name of ["Straight, king high", "Flush, ace high", "Full house, kings full of nines", "Straight flush, nine high"]) {
      expect(kickerText(name, ["Kh", "Qd", "Js", "Th", "9s"])).toBeNull();
    }
    expect(kickerText("Pair of kings", null)).toBeNull();
  });
});
