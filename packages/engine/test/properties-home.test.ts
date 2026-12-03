// game-rules.md §19.12 for the home-game modifiers: chip conservation, determinism, replay and no leaks over seeded
// random hands that combine bomb pots, two boards, run it twice, the 7-2 bounty, jackpot drops, all-in reveals,
// rabbit hunting and show cards.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { apply, legalActions, newHand, pendingInputs, shuffle, uniformInt, viewFor, type DomainEvent, type HandInput, type HandModifiers, type HandState, type Rng } from "../src/index";
import { seededRng } from "../test-support/seeded-rng";
import { chipTotal } from "./helpers";

interface Played {
  states: HandState[];
  inputs: HandInput[];
  events: DomainEvent[];
  final: HandState;
  start: () => HandState;
}

function randomModifiers(r: Rng): HandModifiers {
  const m: { -readonly [K in keyof HandModifiers]: HandModifiers[K] } = {};
  if (uniformInt(r, 4) === 0) m.bombPot = { amount: 1 + uniformInt(r, 12) };
  if (uniformInt(r, 4) === 0) m.boards = 2;
  if (uniformInt(r, 2) === 0) m.ritAllowed = true;
  if (uniformInt(r, 3) === 0) m.bounty72 = { amount: 1 + uniformInt(r, 20) };
  if (uniformInt(r, 2) === 0) m.jackpotDrop = { amount: 1 + uniformInt(r, 4) };
  if (uniformInt(r, 2) === 0) m.revealAllIn = true;
  if (uniformInt(r, 2) === 0) m.rabbitHunt = true;
  if (uniformInt(r, 5) === 0) m.showCards = false;
  return m;
}

function playRandomHand(seed: number, check?: (s: HandState) => void): Played {
  const r = seededRng(seed);
  const n = 2 + uniformInt(r, 7);
  const seatNums = shuffle(r, [1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, n).sort((a, b) => a - b);
  const config = { variant: "NLHE" as const, smallBlind: 1, bigBlind: 2, ante: uniformInt(r, 4) === 0 ? 1 : 0 };
  const seats = seatNums.map((seat) => ({ seat, stack: 1 + uniformInt(r, uniformInt(r, 2) === 0 ? 25 : 300) }));
  const button = seatNums[uniformInt(r, n)]!;
  const modifiers = randomModifiers(r);
  const begin = () => {
    const started = newHand(config, modifiers, seats, button, seededRng(seed ^ 0x2545f491));
    if (!started.ok) throw new Error(started.error.code);
    return started.state;
  };
  const first = newHand(config, modifiers, seats, button, seededRng(seed ^ 0x2545f491));
  if (!first.ok) throw new Error(first.error.code);
  let state = first.state;
  const states = [state];
  const events = [...first.events];
  const inputs: HandInput[] = [];
  check?.(state);
  const step = (input: HandInput, mustWork: boolean) => {
    const res = apply(state, input);
    if (!res.ok) {
      if (mustWork) throw new Error(`legal input rejected: ${JSON.stringify(input)} → ${res.error.code}`);
      return;
    }
    inputs.push(input);
    state = res.state;
    states.push(state);
    events.push(...res.events);
    check?.(state);
  };
  let guard = 0;
  while (state.status === "BETTING" || state.status === "RIT_DECISION") {
    if (++guard > 500) throw new Error("hand did not terminate");
    if (state.status === "RIT_DECISION") {
      const p = pendingInputs(state)[0]!;
      const roll = uniformInt(r, 10);
      step(roll === 0 ? { type: "TIMEOUT", seat: p.seat } : { type: "RIT_VOTE", seat: p.seat, vote: roll > 3 }, true);
      continue;
    }
    const seat = state.toAct!;
    const legal = legalActions(state, seat)!;
    const roll = uniformInt(r, 100);
    let input: HandInput;
    if (roll < 4) input = { type: "TIMEOUT", seat };
    else if (roll < 18) input = { type: "ACTION", seat, action: "FOLD" };
    else if (roll < 50) input = { type: "ACTION", seat, action: legal.canCheck ? "CHECK" : "CALL" };
    else if (roll < 75 && legal.raise) input = { type: "ACTION", seat, action: legal.raise.kind, amount: legal.raise.min + uniformInt(r, legal.raise.max - legal.raise.min + 1) };
    else {
      const shoveOk = legal.allInTo <= legal.currentBet || (legal.raise !== null && legal.allInTo <= legal.raise.max);
      input = shoveOk ? { type: "ACTION", seat, action: "ALL_IN" } : { type: "ACTION", seat, action: legal.canCheck ? "CHECK" : "CALL" };
    }
    step(input, true);
  }
  // Post-hand: some seats show some cards, someone may hunt the rabbit (both may be refused, which is fine).
  for (const st of state.seats) if (uniformInt(r, 3) === 0) step({ type: "SHOW_CARDS", seat: st.seat, cards: st.holeCards.slice(0, 1 + uniformInt(r, st.holeCards.length)) }, false);
  if (uniformInt(r, 2) === 0) step({ type: "RABBIT_HUNT", seat: state.seats[0]!.seat }, false);
  step({ type: "CLOSE_HAND" }, true);
  return { states, inputs, events, final: state, start: begin };
}

const seedArb = fc.integer({ min: 0, max: 2 ** 31 - 1 });
const conserved = (s: HandState) => chipTotal(s) + (s.result?.jackpotDrop?.amount ?? 0);

describe("properties over seeded random hands with home-game modifiers", () => {
  it("chip conservation after every transition, jackpot drops included; the bounty is zero-sum (100,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        let total: number | null = null;
        playRandomHand(seed, (s) => {
          const t = conserved(s);
          total ??= t;
          if (t !== total) throw new Error(`chips not conserved: ${t} vs ${total}`);
          for (const seat of s.seats) if (seat.stack < 0 || !Number.isInteger(seat.stack)) throw new Error("bad stack");
          if (s.result) for (const p of s.result.pots) if (p.portions.reduce((a, q) => a + q.amount, 0) !== p.amount) throw new Error("portions do not add up");
        });
      }),
      { numRuns: 100_000, seed: 11 },
    );
  }, 600_000);

  it("determinism and replay: the same seed and inputs give identical events and final state (10,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const a = playRandomHand(seed);
        expect(JSON.stringify(playRandomHand(seed).events)).toBe(JSON.stringify(a.events));
        let state = a.start();
        for (const i of a.inputs) {
          const res = apply(state, i);
          if (!res.ok) throw new Error(`replay rejected ${res.error.code}`);
          state = res.state;
        }
        expect(state).toEqual(a.final);
      }),
      { numRuns: 10_000, seed: 12 },
    );
  }, 300_000);

  it("viewFor never leaks unshown hole cards, burns or undealt cards; run 2 and rabbit cards are public (10,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const { states } = playRandomHand(seed);
        for (const st of states) {
          const pub = new Set([...st.boards.flat(), ...(st.secondRun ?? []).flat(), ...(st.rabbit ?? []).flat()]);
          const held = new Set(st.seats.flatMap((s) => s.holeCards));
          const undealt = st.deck.filter((c) => !pub.has(c) && !held.has(c));
          for (const viewer of [...st.seats.map((s) => s.seat), null]) {
            const json = JSON.stringify(viewFor(st, viewer));
            const secret = [...undealt, ...st.seats.filter((s) => s.seat !== viewer && !s.shown).flatMap((s) => s.holeCards.filter((c) => !s.shownCards.includes(c)))];
            for (const c of secret) if (json.includes(`"${c}"`)) throw new Error(`leak of ${c} to viewer ${viewer}`);
          }
        }
      }),
      { numRuns: 10_000, seed: 13 },
    );
  }, 300_000);
});
