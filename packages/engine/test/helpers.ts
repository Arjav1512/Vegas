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
  return { state: r.state, events: r.events };
}

export function act(state: HandState, seat: number, action: ActionType, amount?: number): HandState {
  const r = apply(state, amount === undefined ? { type: "ACTION", seat, action } : { type: "ACTION", seat, action, amount });
  if (!r.ok) throw new Error(`seat ${seat} ${action} ${amount ?? ""} failed: ${r.error.code} ${r.error.message}`);
  return r.state;
}

export function actEvents(state: HandState, seat: number, action: ActionType, amount?: number): { state: HandState; events: DomainEvent[] } {
  const r = apply(state, amount === undefined ? { type: "ACTION", seat, action } : { type: "ACTION", seat, action, amount });
  if (!r.ok) throw new Error(`seat ${seat} ${action} failed: ${r.error.code}`);
  return { state: r.state, events: r.events };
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
