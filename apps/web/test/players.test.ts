// Player management (P5, P6): roster order, Mark away permission, the reason sent with an edited stack.
import { describe, expect, it } from "vitest";
import { actionsFor, rosterOrder } from "../src/game/players";
import { reasonText } from "../src/table/counter/EditStack";
import { SCREENS } from "../src/dev/fixtures";

describe("players management (P5)", () => {
  const v = SCREENS.P5Players!.view;
  it("you first, then hosts and co-hosts, then by stack", () => {
    expect(rosterOrder(v).map((p) => p.nickname)).toEqual(["Ari", "Maya", "Raj", "Theo", "Leo", "Sam", "Nina", "Ollie", "Priya"]);
  });
  it("Mark away (NEW) for seated players who are playing, not yourself or someone already away", () => {
    const by = (n: string) => v.players.find((p) => p.nickname === n)!;
    expect(actionsFor(v, by("Leo")).markAway).toBe(true);
    expect(actionsFor(v, by("Sam")).markAway).toBe(false); // already away
    expect(actionsFor(v, by("Ari")).markAway).toBe(false); // you
  });
});

describe("edit stack reason (P6)", () => {
  it("chip, then the note; Other is the note alone", () => {
    expect(reasonText("Correction", "Pot pushed to the wrong seat")).toBe("Correction: pot pushed to the wrong seat");
    expect(reasonText("Prize", "")).toBe("Prize");
    expect(reasonText("Other", "Paid in cash")).toBe("Paid in cash");
    expect(reasonText(null, "  Paid in cash ")).toBe("Paid in cash");
  });
});
