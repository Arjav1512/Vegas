import { apply, newHand, type ActionType, type DomainEvent, type HandModifiers, type HandState, type Rng, type TableConfig } from "../src/index";
import { seededRng } from "../test-support/seeded-rng";

export const CFG: TableConfig = { variant: "NLHE", smallBlind: 1, bigBlind: 2, ante: 0 };

export interface Setup {
  stacks: Record<number, number>;
  button: number;
  config?: Partial<TableConfig>;
  modifiers?: HandModifiers;
  rng?: Rng;
}

export function start(setup: Setup): { state: HandState; events: DomainEvent[] } {
  const seats = Object.entries(setup.stacks).map(([seat, stack]) => ({ seat: Number(seat), stack }));
  const r = newHand({ ...CFG, ...setup.config }, setup.modifiers ?? {}, seats, setup.button, setup.rng ?? seededRng(1));
  if (!r.ok) throw new Error(`newHand failed: ${r.error.code} ${r.error.message}`);
  // A bomb pot where everyone is short starts with betting already closed.
  return runOut(r.state, [...r.events]);
}

/**
 * Deals a paced runout to the end (the server sends RUNOUT_NEXT on a timer; rules tests just want the result).
 * Returns the state and every event the runout produced. The pacing itself is tested in flow.test.ts.
 */
export function runOut(state: HandState, events: DomainEvent[] = []): { state: HandState; events: DomainEvent[] } {
  let s = state;
  for (let guard = 0; s.status === "RUNOUT"; guard++) {
    if (guard > 20) throw new Error("runout did not finish");
    const r = apply(s, { type: "RUNOUT_NEXT" });
    if (!r.ok) throw new Error(`RUNOUT_NEXT failed: ${r.error.code} ${r.error.message}`);
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}

export function act(state: HandState, seat: number, action: ActionType, amount?: number): HandState {
  const r = apply(state, amount === undefined ? { type: "ACTION", seat, action } : { type: "ACTION", seat, action, amount });
  if (!r.ok) throw new Error(`seat ${seat} ${action} ${amount ?? ""} failed: ${r.error.code} ${r.error.message}`);
  return runOut(r.state).state;
}

export function actEvents(state: HandState, seat: number, action: ActionType, amount?: number): { state: HandState; events: DomainEvent[] } {
  const r = apply(state, amount === undefined ? { type: "ACTION", seat, action } : { type: "ACTION", seat, action, amount });
  if (!r.ok) throw new Error(`seat ${seat} ${action} failed: ${r.error.code}`);
  return runOut(r.state, [...r.events]);
}

export function seatOf(state: HandState, seat: number) {
  const s = state.seats.find((x) => x.seat === seat);
  if (!s) throw new Error(`no seat ${seat}`);
  return s;
}

export function stacks(state: HandState): Record<number, number> {
  return Object.fromEntries(state.seats.map((s) => [s.seat, s.stack]));
}

/** Σ stacks + chips committed and not yet awarded. Must be constant through a hand (INV-11). */
export function chipTotal(state: HandState): number {
  const committed = state.result ? 0 : state.seats.reduce((a, s) => a + s.totalContribution, 0);
  return state.seats.reduce((a, s) => a + s.stack, 0) + committed;
}

export function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj as Record<string, unknown>)) deepFreeze(v);
  }
  return obj;
}
