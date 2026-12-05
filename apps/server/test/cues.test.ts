// Animation cues: public facts of one change only; never cards (security.md §7).
import { apply, canonicalDeck, newHand, type DomainEvent, type HandState } from "@vegas/engine";
import { describe, expect, it } from "vitest";
import { cuesFrom, postHandExtraMs } from "../src/cues";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";

function hand(): { state: HandState; events: DomainEvent[] } {
  const r = newHand({ variant: "NLHE", smallBlind: 1, bigBlind: 2, ante: 0 }, {}, [{ seat: 1, stack: 100 }, { seat: 2, stack: 50 }], 1, seededRng(3));
  if (!r.ok) throw new Error(r.error.code);
  return { state: r.state, events: r.events };
}

function step(state: HandState, input: Parameters<typeof apply>[1]) {
  const r = apply(state, input);
  if (!r.ok) throw new Error(r.error.code);
  return r;
}

describe("cuesFrom", () => {
  it("starts a hand with HAND_STARTED and live blinds, and drops private hole-card events", () => {
    const { events } = hand();
    expect(events.some((e) => e.type === "HOLE_CARDS_DEALT")).toBe(true);
    expect(cuesFrom(events)).toEqual([
      { kind: "HAND_STARTED", button: 1, seats: [1, 2] },
      { kind: "BLIND", seat: 1, amount: 1, dead: false },
      { kind: "BLIND", seat: 2, amount: 2, dead: false },
    ]);
  });

  it("an all-in call produces: action, uncalled return, collect, then one street per paced step, reveals and awards, in order", () => {
    let { state } = hand();
    state = step(state, { type: "ACTION", seat: 1, action: "RAISE", amount: 80 }).state;
    const r = step(state, { type: "ACTION", seat: 2, action: "ALL_IN" });
    // The call itself deals nothing; each RUNOUT_NEXT (one every RUNOUT_PAUSE_MS on the server) deals one street.
    expect(cuesFrom(r.events).filter((c) => c.kind === "STREET")).toHaveLength(0);
    const events = [...r.events];
    for (let s = r.state; s.status === "RUNOUT"; ) {
      const n = step(s, { type: "RUNOUT_NEXT" });
      expect(cuesFrom(n.events).filter((c) => c.kind === "STREET")).toHaveLength(1);
      events.push(...n.events);
      s = n.state;
    }
    const kinds = cuesFrom(events).map((c) => c.kind);
    expect(kinds.slice(0, 3)).toEqual(["ACTION", "UNCALLED", "COLLECT"]);
    expect(kinds.filter((k) => k === "STREET")).toHaveLength(3);
    expect(kinds.filter((k) => k === "REVEAL")).toHaveLength(2);
    expect(kinds.at(-1)).toBe("AWARD");
    expect(kinds.filter((k) => k === "COLLECT")).toHaveLength(1);
  });

  it("never contains a card", () => {
    const started = hand();
    let state = started.state;
    const all = [...started.events];
    for (const input of [
      { type: "ACTION", seat: 1, action: "CALL" },
      { type: "ACTION", seat: 2, action: "CHECK" },
      { type: "ACTION", seat: 2, action: "CHECK" },
      { type: "ACTION", seat: 1, action: "CHECK" },
      { type: "ACTION", seat: 2, action: "CHECK" },
      { type: "ACTION", seat: 1, action: "CHECK" },
      { type: "ACTION", seat: 2, action: "CHECK" },
      { type: "ACTION", seat: 1, action: "CHECK" },
    ] as const) {
      const r = step(state, input);
      state = r.state;
      all.push(...r.events);
    }
    const json = JSON.stringify(cuesFrom(all));
    for (const card of canonicalDeck()) expect(json).not.toContain(`"${card}"`);
  });

  it("gives longer pauses for runouts and showdowns", () => {
    expect(postHandExtraMs([])).toBe(0);
    expect(postHandExtraMs([{ kind: "STREET", street: "FLOP", run: 1, board: 1, count: 3 }, { kind: "REVEAL", seat: 1 }])).toBe(2100);
  });
});
