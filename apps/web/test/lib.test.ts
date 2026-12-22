import { describe, expect, it } from "vitest";
import { clampAmount, formatChips, stepAmount } from "../src/lib/amount";
import { formatClock } from "../src/lib/clock";
import { cardLabel, cardsLabel, rankText, suitSymbol } from "../src/lib/cards";
import { messageFor } from "../src/lib/copy";
import { towardCenter } from "../src/lib/layout";
import { matchRoute } from "../src/lib/router";

describe("clock", () => {
  it("formats whole seconds as m:ss and never goes negative", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(8)).toBe("0:08");
    expect(formatClock(75)).toBe("1:15");
    expect(formatClock(600)).toBe("10:00");
    expect(formatClock(-5)).toBe("0:00");
  });
});

describe("animation geometry", () => {
  it("moves a point part of the way toward the stage centre", () => {
    expect(towardCenter({ x: 0, y: 100 }, 0.5)).toEqual({ x: 25, y: 75 });
  });
});

describe("card text alternatives (design.md §9)", () => {
  it("names cards for screen readers and always shows a suit symbol", () => {
    expect(cardLabel("Ah")).toBe("Ace of hearts");
    expect(cardLabel("Td")).toBe("Ten of diamonds");
    expect(cardsLabel(["Ks", "2c"])).toBe("King of spades, Two of clubs");
    expect(rankText("Tc")).toBe("10"); // as on a real card (owner, 2026-12-20); cardLabel says "Ten of clubs"
    expect(rankText("Ah")).toBe("A");
    expect([suitSymbol("Ac"), suitSymbol("Ad"), suitSymbol("Ah"), suitSymbol("As")]).toEqual(["♣\uFE0E", "♦\uFE0E", "♥\uFE0E", "♠\uFE0E"]);
  });
});

describe("amounts", () => {
  it("clamps and steps within legal bounds", () => {
    expect(clampAmount(5, 10, 100)).toBe(10);
    expect(clampAmount(150, 10, 100)).toBe(100);
    expect(clampAmount(Number.NaN, 10, 100)).toBe(10);
    expect(clampAmount(12.6, 10, 100)).toBe(13);
    expect(stepAmount(98, 2, 10, 100)).toBe(100);
    expect(stepAmount(100, 2, 10, 100)).toBe(100);
    expect(formatChips(12345)).toBe("12,345");
  });
});

describe("copy", () => {
  it("maps codes to friendly messages and never shows raw codes", () => {
    expect(messageFor("NOT_YOUR_TURN")).toBe("Hold on, it's not your turn yet.");
    expect(messageFor("WHATEVER", "Custom")).toBe("Custom");
    expect(messageFor("WHATEVER")).not.toContain("WHATEVER");
  });
});

describe("routes", () => {
  it("matches home, join and table paths", () => {
    expect(matchRoute("/")).toEqual({ name: "home" });
    expect(matchRoute("/join/abcdefghijklmnopqrstuv")).toEqual({ name: "join", token: "abcdefghijklmnopqrstuv" });
    expect(matchRoute("/t/tbl_abc123")).toEqual({ name: "table", tableId: "tbl_abc123" });
    expect(matchRoute("/join/short")).toEqual({ name: "notFound" });
    expect(matchRoute("/admin")).toEqual({ name: "notFound" });
  });
});

describe("bet and dealer placement", () => {
  it("puts bets toward the pot, further in for the hero (whose cards sit above the seat)", async () => {
    const { betPoint } = await import("../src/lib/layout");
    const hero = betPoint({ x: 50, y: 96 }, true);
    const opp = betPoint({ x: 50, y: 96 }, false);
    expect(hero.y).toBeLessThan(opp.y);
    expect(hero.x).toBe(50);
  });
  it("offsets the dealer button sideways from the line to the centre", async () => {
    const { dealerPoint, betPoint } = await import("../src/lib/layout");
    for (const seat of [{ x: 50, y: 96 }, { x: 97, y: 55 }, { x: 3, y: 55 }, { x: 50, y: 3 }]) {
      const d = dealerPoint(seat);
      const b = betPoint(seat, false);
      expect(Math.hypot(d.x - b.x, (d.y - b.y) / 2)).toBeGreaterThan(4);
      expect(Math.hypot(d.x - seat.x, (d.y - seat.y) / 2)).toBeGreaterThan(8);
      // and it moves toward the centre, not away from it
      expect(Math.hypot(d.x - 50, (d.y - 50) / 2)).toBeLessThan(Math.hypot(seat.x - 50, (seat.y - 50) / 2));
    }
  });
});
