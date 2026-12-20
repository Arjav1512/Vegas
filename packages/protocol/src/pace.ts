/**
 * Pacing (owner, 2026-12-20): how long the table rests on each moment so everyone can follow the hand. The server keeps
 * these times, the same for every player; the browsers' animations fit inside them. A player's decision time starts only
 * after them. Values: docs/design-system/foundations.md §6.1.
 */
import type { Cue } from "./index";

export const PACES = ["RELAXED", "NORMAL", "FAST"] as const;
export type Pace = (typeof PACES)[number];

/** All in milliseconds. */
export interface PaceTimes {
  /** After an action, before the next turn or the end of the street. `raise`: also a bet or any all in. */
  readonly fold: number;
  readonly check: number;
  readonly call: number;
  readonly raise: number;
  /** An all-in runout: from the last all in to the first street (once the bets are in), then from street to street. */
  readonly firstStreet: number;
  readonly street: number;
  /** The runout's last card face up, before the hands are shown or the winner is named. */
  readonly lastCard: number;
  /** Between two hands shown one after the other, and after the last one before the winner is named. */
  readonly betweenHands: number;
  readonly result: number;
  /** The winner named, before the next deal: after a showdown, and when everyone folded. */
  readonly next: number;
  readonly nextFold: number;
}

export const PACE_TIMES: Readonly<Record<Pace, PaceTimes>> = {
  RELAXED: { fold: 750, check: 900, call: 1200, raise: 1500, firstStreet: 2500, street: 3500, lastCard: 2000, betweenHands: 700, result: 900, next: 7000, nextFold: 5500 },
  NORMAL: { fold: 500, check: 600, call: 800, raise: 1000, firstStreet: 1500, street: 2500, lastCard: 1500, betweenHands: 500, result: 600, next: 5000, nextFold: 4000 },
  FAST: { fold: 300, check: 350, call: 500, raise: 600, firstStreet: 1000, street: 1500, lastCard: 900, betweenHands: 300, result: 400, next: 3500, nextFold: 2500 },
};

/** From one street of an all-in runout to the next at the normal pace (the runoutPause motion token). */
export const RUNOUT_PAUSE_MS = PACE_TIMES.NORMAL.street;

/**
 * How long the table's own animations take, in milliseconds: the motion tokens the browsers play them with
 * (docs/design-system/tokens.json; apps/web/test/pace.test.ts keeps the two the same).
 */
export const MOTION_MS = { deal: 260, flip: 300, bet: 200, gather: 320, blind: 120, award: 420, perHoleCard: 60, perFlopCard: 90, perChip: 40 } as const;

/**
 * How long a browser takes to play a snapshot's cues, at the normal animation speed (the slowest): the server starts a
 * player's clock only once the cards have finished dealing. `bets`: seats with a bet out before this change.
 */
export function cuesMs(cues: readonly Cue[], bets: number, pace: Pace = "NORMAL"): number {
  const m = MOTION_MS;
  let t = 0;
  let out = bets;
  let shown = 0;
  for (const cue of cues) {
    switch (cue.kind) {
      case "HAND_STARTED":
        t += 2 * cue.seats.length * m.perHoleCard + m.deal;
        break;
      case "BLIND":
        if (!cue.dead) out += 1;
        t += m.blind;
        break;
      case "ACTION":
        if (cue.action !== "FOLD" && cue.action !== "CHECK") out += 1;
        t += m.bet;
        break;
      case "UNCALLED":
        t += m.bet;
        break;
      case "COLLECT":
        if (out > 0) t += m.gather + (out - 1) * m.perChip;
        out = 0;
        break;
      case "STREET":
        t += (cue.count - 1) * m.perFlopCard + m.deal + m.flip;
        break;
      case "REVEAL":
        t += (shown++ > 0 ? PACE_TIMES[pace].betweenHands : 0) + m.flip;
        break;
      case "MUCK":
        break;
      case "AWARD":
        t += m.award + 2 * m.perChip;
        break;
    }
  }
  return t;
}
