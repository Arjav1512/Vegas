// Live log lines (amended INV-9): public events only, in words.
import { describe, expect, it } from "vitest";
import { cardText, logLines } from "../src/livelog";

const ctx = { handNumber: 7, boards: 1, name: (s: number) => ["", "Ana", "Ben", "Cat"][s]! };
const pub = (type: string, payload: Record<string, unknown>) => ({ type, visibility: "PUBLIC" as const, payload });

describe("live log", () => {
  it("never reads private or restricted events", () => {
    expect(logLines({ type: "HOLE_CARDS_DEALT", visibility: "SEAT_PRIVATE", seat: 1, payload: { seat: 1, cards: ["As", "Kd"] } }, ctx)).toEqual([]);
    expect(logLines({ type: "SHOWDOWN_REVEAL", visibility: "SYSTEM_RESTRICTED", payload: { seat: 1, cards: ["As", "Kd"] } }, ctx)).toEqual([]);
  });

  it("writes actions, posts, streets, reveals and awards as sentences", () => {
    expect(cardText("Td")).toBe("10♦");
    expect(logLines(pub("FORCED_BET_POSTED", { seat: 1, kind: "SB", amount: 1, allIn: false }), ctx)).toEqual(["Ana posts the small blind 1"]);
    expect(logLines(pub("ACTION_TAKEN", { seat: 2, action: "RAISE", amount: 1200, allIn: true, timeout: false }), ctx)).toEqual(["Ben raises to 1,200 (all-in)"]);
    expect(logLines(pub("ACTION_TAKEN", { seat: 3, action: "FOLD", allIn: false, timeout: true }), ctx)).toEqual(["Cat folds (time ran out)"]);
    expect(logLines(pub("STREET_DEALT", { run: 1, board: 1, street: "FLOP", cards: ["As", "Td", "2c"] }), ctx)).toEqual(["Flop: A♠ 10♦ 2♣"]);
    expect(logLines(pub("STREET_DEALT", { run: 2, board: 2, street: "RIVER", cards: ["9h"] }), { ...ctx, boards: 2 })).toEqual(["River (board 2, run 2): 9♥"]);
    expect(logLines(pub("SHOWDOWN_REVEAL", { seat: 1, cards: ["As", "Ad"], handNames: ["Three of a kind, aces"] }), ctx)).toEqual(["Ana shows A♠ A♦ (Three of a kind, aces)"]);
    expect(logLines(pub("POT_AWARDED", { pot: 1, run: 1, board: 1, shares: [{ seat: 2, amount: 40 }], handName: "Flush, king high" }), ctx)).toEqual(["Ben wins 40 from side pot 1 with flush, king high"]);
    expect(logLines(pub("SHOWDOWN_MUCK", { seat: 3 }), ctx)).toEqual(["Cat mucks"]);
    expect(logLines(pub("HAND_STARTED", { variant: "NLHE", button: 3 }), ctx)).toEqual(["Hand 7 (NLHE): Cat has the button"]);
    expect(logLines(pub("SOMETHING_ELSE", {}), ctx)).toEqual([]);
  });
});
