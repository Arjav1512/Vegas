// Hand log (P10) and action banner (P10b): pure helpers.
import { describe, expect, it } from "vitest";
import { asYou, finishedHands, lastAction, logHands, logRows, shortPost } from "../src/game/handlog";
import { SCREENS } from "../src/dev/fixtures";

describe("hand log", () => {
  const on = SCREENS.P10HandLogOn!;
  const hands = logHands(on.handLog!.lines);
  it("groups lines by hand and street, with the header and the board", () => {
    const h48 = hands.find((h) => h.handNumber === 48)!;
    expect(h48.header).toBe("NLHE · Ollie dealer");
    expect(h48.streets.map((s) => [s.name, s.cards])).toEqual([
      ["Preflop", ""],
      ["Flop", "K♥ 9♠ 4♦"],
    ]);
    expect(hands.find((h) => h.handNumber === 47)!.board).toBe("K♥ 9♠ 4♦ 7♥ 2♣");
  });
  it("you in the second person; blinds short; short actions paired", () => {
    expect(asYou("Ari calls 12", "Ari")).toBe("You call 12");
    expect(asYou("Arin calls 12", "Ari")).toBe("Arin calls 12");
    expect(shortPost("Nina posts the small blind 2")).toBe("Nina posts 2");
    expect(logRows(["Nina posts the small blind 2", "Theo posts the big blind 4", "Leo checks", "Ari checks"], "Ari")).toEqual([
      { text: "Nina posts 2 · Theo posts 4", quiet: true },
      { text: "Leo checks · you check", quiet: false },
    ]);
  });
  it("finished hands from the ledger, newest first, with the board when the log had it", () => {
    const f = finishedHands(on.handLog!.ledger, hands, "sp_1", 48);
    expect(f.map((h) => [h.handNumber, h.summary, h.board])).toEqual([
      [47, "Maya won 240 with three of a kind, kings", "K♥ 9♠ 4♦ 7♥ 2♣"],
      [46, "You won 36 · uncontested", ""],
      [45, "Split pot · Raj and you", ""],
    ]);
  });
  it("action banner: the last action in words", () => {
    const v = SCREENS.S6PreActions!.view;
    expect(lastAction(v, [{ kind: "ACTION", seat: 8, action: "CHECK", amount: null, allIn: false, timeout: false }])).toEqual({ seat: 8, name: "Leo", text: "checks" });
    expect(lastAction(v, [{ kind: "ACTION", seat: 1, action: "RAISE", amount: 12, allIn: false, timeout: false }])!.text).toBe("raise to 12");
    expect(lastAction(v, [])).toBeNull();
  });
});
