// game-rules.md §12.4, §19.12 — chip conservation, determinism, replay and no leaks over seeded random hands.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { apply, legalActions, newHand, shuffle, uniformInt, viewFor, type DomainEvent, type HandInput, type HandState } from "../src/index";
import { seededRng } from "../test-support/seeded-rng";
import { chipTotal } from "./helpers";

interface Played {
  states: HandState[];
  events: DomainEvent[];
  final: HandState;
  setup: { seats: { seat: number; stack: number }[]; button: number; config: { variant: "NLHE"; smallBlind: number; bigBlind: number; ante: number } };
}

/** Plays one random NLHE hand to CLOSED. Every choice comes from seeded RNGs, so a seed fully determines the hand. */
function playRandomHand(seed: number, check?: (s: HandState) => void): Played {
  const r = seededRng(seed);
  const n = 2 + uniformInt(r, 8);
  const seatNums = shuffle(r, [1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, n).sort((a, b) => a - b);
  const big = uniformInt(r, 4) === 0;
  const config = { variant: "NLHE" as const, smallBlind: big ? 5 : 1, bigBlind: big ? 10 : 2, ante: uniformInt(r, 3) === 0 ? 1 : 0 };
  const seats = seatNums.map((seat) => ({ seat, stack: 1 + uniformInt(r, uniformInt(r, 3) === 0 ? 30 : 400) }));
  const button = seatNums[uniformInt(r, n)]!;
  const started = newHand(config, {}, seats, button, seededRng(seed ^ 0x5bd1e995));
  if (!started.ok) throw new Error(started.error.code);
  let state = started.state;
  const states = [state];
  const events = [...started.events];
  check?.(state);
  let guard = 0;
  while (state.status === "BETTING" || state.status === "RUNOUT") {
    if (++guard > 500) throw new Error("hand did not terminate");
    if (state.status === "RUNOUT") {
      const res = apply(state, { type: "RUNOUT_NEXT" });
      if (!res.ok) throw new Error(`RUNOUT_NEXT rejected: ${res.error.code}`);
      state = res.state;
      states.push(state);
      events.push(...res.events);
      check?.(state);
      continue;
    }
    const seat = state.toAct!;
    const legal = legalActions(state, seat)!;
    const roll = uniformInt(r, 100);
    let input: HandInput;
    if (roll < 4) input = { type: "TIMEOUT", seat };
    else if (roll < 18) input = { type: "ACTION", seat, action: "FOLD" };
    else if (roll < 55) input = { type: "ACTION", seat, action: legal.canCheck ? "CHECK" : "CALL" };
    else if (roll < 85 && legal.raise) {
      const { kind, min, max } = legal.raise;
      input = { type: "ACTION", seat, action: kind, amount: min + uniformInt(r, max - min + 1) };
    } else {
      // ALL_IN is legal as a call (stack covers no more than the call) or as a bet/raise within bounds.
      const shoveOk = legal.allInTo <= legal.currentBet || (legal.raise !== null && legal.allInTo <= legal.raise.max);
      input = shoveOk ? { type: "ACTION", seat, action: "ALL_IN" } : { type: "ACTION", seat, action: legal.canCheck ? "CHECK" : "CALL" };
    }
    const res = apply(state, input);
    if (!res.ok) throw new Error(`legal input rejected: ${JSON.stringify(input)} → ${res.error.code}`);
    state = res.state;
    states.push(state);
    events.push(...res.events);
    check?.(state);
  }
  const closed = apply(state, { type: "CLOSE_HAND" });
  if (!closed.ok) throw new Error(closed.error.code);
  states.push(closed.state);
  events.push(...closed.events);
  check?.(closed.state);
  return { states, events, final: closed.state, setup: { seats, button, config } };
}

const seedArb = fc.integer({ min: 0, max: 2 ** 31 - 1 });

describe("properties over seeded random NLHE hands", () => {
  it("chip conservation after every transition (100,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        let total: number | null = null;
        playRandomHand(seed, (s) => {
          const t = chipTotal(s);
          total ??= t;
          if (t !== total) throw new Error(`chips not conserved: ${t} vs ${total}`);
          for (const seat of s.seats) if (seat.stack < 0 || !Number.isInteger(seat.stack)) throw new Error("bad stack");
        });
      }),
      { numRuns: 100_000, seed: 1 },
    );
  }, 300_000);

  it("determinism: the same seed and inputs produce an identical event stream (20,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        expect(JSON.stringify(playRandomHand(seed).events)).toBe(JSON.stringify(playRandomHand(seed).events));
      }),
      { numRuns: 20_000, seed: 2 },
    );
  }, 300_000);

  it("replay: feeding the recorded actions back through the engine reproduces the final state (20,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const played = playRandomHand(seed);
        const { seats, button, config } = played.setup;
        const re = newHand(config, {}, seats, button, seededRng(seed ^ 0x5bd1e995));
        if (!re.ok) throw new Error(re.error.code);
        let state = re.state;
        for (const e of played.events) {
          if (e.type === "ACTION_TAKEN") {
            const p = e.payload as { seat: number; action: string; amount?: number; timeout: boolean };
            const input: HandInput = p.timeout
              ? { type: "TIMEOUT", seat: p.seat }
              : p.amount !== undefined && (p.action === "BET" || p.action === "RAISE")
                ? { type: "ACTION", seat: p.seat, action: p.action, amount: p.amount }
                : { type: "ACTION", seat: p.seat, action: p.action as "FOLD" | "CHECK" | "CALL" };
            const res = apply(state, input);
            if (!res.ok) throw new Error(`replay rejected ${res.error.code}`);
            state = res.state;
          } else if (e.type === "STREET_DEALT" && (e.payload as { board: number }).board === 1 && state.status === "RUNOUT") {
            // A paced runout: each street (all boards at once) came from one RUNOUT_NEXT.
            const res = apply(state, { type: "RUNOUT_NEXT" });
            if (!res.ok) throw new Error(`replay rejected ${res.error.code}`);
            state = res.state;
          } else if (e.type === "HAND_CLOSED") {
            const res = apply(state, { type: "CLOSE_HAND" });
            if (!res.ok) throw new Error(res.error.code);
            state = res.state;
          }
        }
        expect(state).toEqual(played.final);
      }),
      { numRuns: 20_000, seed: 3 },
    );
  }, 300_000);

  it("viewFor never leaks another seat's unshown hole cards or any undealt card (10,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const { states } = playRandomHand(seed);
        for (const st of states) {
          const onBoard = new Set(st.boards.flat());
          const undealt = st.deck.filter((c) => !onBoard.has(c) && !st.seats.some((s) => s.holeCards.includes(c)));
          for (const viewer of [...st.seats.map((s) => s.seat), null]) {
            const json = JSON.stringify(viewFor(st, viewer));
            const secret = [...undealt, ...st.seats.filter((s) => s.seat !== viewer && !s.shown).flatMap((s) => s.holeCards)];
            for (const c of secret) if (json.includes(`"${c}"`)) throw new Error(`leak of ${c} to viewer ${viewer}`);
          }
        }
      }),
      { numRuns: 10_000, seed: 4 },
    );
  }, 300_000);
});
