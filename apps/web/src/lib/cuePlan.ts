/**
 * Turns one snapshot's cues into a timeline: chip and card flights, floating amounts, sounds and appearance
 * delays for newly dealt or revealed cards. Pure (no DOM), so it is unit-tested. Times are in ms at normal speed
 * and then scaled by the personal animation speed (design.md §10). Every duration, stagger and curve is a motion
 * token (foundations §6); lib/motion.ts plays the plan (ADR 0004).
 */
import { PACE_TIMES, type TableView } from "@vegas/protocol";
import { MOTION } from "../styles/tokens";
import { betPoint, dealerPoint, type Orientation, type Point } from "./layout";
import type { SoundName } from "./sound";

export interface Flight {
  readonly kind: "chips" | "card";
  readonly from: Point;
  readonly to: Point;
  readonly at: number;
  readonly duration: number;
  /** Motion token curve for the travel. */
  readonly ease: "standard" | "enter" | "exit";
  readonly amount?: number;
}

/** #4 A pot share landing on a seat: its stack counts up over the flight, then its +amount pill appears. */
export interface Award {
  readonly seat: number;
  readonly amount: number;
  readonly at: number;
  readonly duration: number;
}

export interface FloatLabel {
  readonly pos: Point;
  readonly text: string;
  readonly at: number;
  readonly tone: "win" | "return";
}

export interface Plan {
  readonly flights: Flight[];
  readonly labels: FloatLabel[];
  readonly sounds: { readonly name: SoundName; readonly at: number }[];
  /** Delay before each newly visible board card appears (key: card code). */
  readonly boardDelays: Record<string, number>;
  /** Delay before a seat's hole cards appear (dealt) or flip (revealed). */
  readonly seatCardDelays: Record<number, number>;
  /** When the winner highlight should start. */
  readonly winnerAt: number;
  /** Seats that folded in this change (their cards animate away). */
  readonly folds: number[];
  /** Seats whose cards were revealed at showdown in this change (in seatCardDelays; the others there were dealt). */
  readonly revealed: number[];
  /** #3 When the street's bets are gathered into the pot, with the pot shown before and after (it counts up). */
  readonly collect: { readonly at: number; readonly duration: number; readonly from: number; readonly to: number } | null;
  /** #10 Bets landing on the felt: the pill settles, harder for a raise or an all in. */
  readonly lands: readonly { readonly seat: number; readonly at: number; readonly strong: boolean }[];
  /** #4 Pot shares landing on seats. */
  readonly awards: Award[];
  /** Animation speed Off (or reduced motion in the system): items run their reduced variants. */
  readonly reduced: boolean;
  readonly total: number;
}

export const POT_POINT: Point = { x: 50, y: 36 };

const T = MOTION.duration;
const ST = MOTION.stagger;
/** Award chips per pot share (foundations §6: three chips along a straight line). */
const AWARD_CHIPS = 3;

export { betPoint };

export function planCues(prev: TableView | null, next: TableView, positions: ReadonlyMap<number, Point>, speed: number, orientation: Orientation = "landscape", spots?: { readonly bets: ReadonlyMap<number, Point>; readonly labels: ReadonlyMap<number, Point> }): Plan {
  const flights: Flight[] = [];
  const labels: FloatLabel[] = [];
  const sounds: { name: SoundName; at: number }[] = [];
  const boardDelays: Record<string, number> = {};
  const seatCardDelays: Record<number, number> = {};
  const folds: number[] = [];
  const awards: Award[] = [];
  const lands: { seat: number; at: number; strong: boolean }[] = [];
  const revealed: number[] = [];
  let collect: Plan["collect"] = null;
  let t = 0;
  let winnerAt = 0;
  const hero = next.you.seat;
  // spots: where the bet pills really are, and where words about a seat showing its cards go (seating.ts betPositions).
  const seatPos = (s: number) => positions.get(s) ?? POT_POINT;
  const betPos = (s: number) => spots?.bets.get(s) ?? betPoint(seatPos(s), s === hero, orientation);
  const sameHand = prev?.hand && next.hand && prev.handNumber === next.handNumber;

  // Chips in front of each seat before this change, updated as cues play.
  const bets = new Map<number, number>();
  if (sameHand) for (const s of prev!.hand!.seats) if (s.streetContribution > 0) bets.set(s.seat, s.streetContribution);

  // Board cards that are new in this snapshot, in deal order per board.
  const prevBoards = sameHand ? prev!.hand!.boards : [];
  const newCards: string[][] = (next.hand?.boards ?? []).map((b, i) => b.filter((c) => !(prevBoards[i] ?? []).includes(c)));
  const boardCursor = newCards.map(() => 0);
  // Run it twice: run 2's board, dealt after run 1 (keys "r2:<card>" in boardDelays; run 1's keys are the card).
  const prevRun2 = sameHand ? (prev!.hand!.secondRun ?? []) : [];
  const newRun2: string[][] = (next.hand?.secondRun ?? []).map((b, i) => b.filter((c) => !(prevRun2[i] ?? []).includes(c)));
  const run2Cursor = newRun2.map(() => 0);
  let wonSound = false;

  for (const cue of next.cues) {
    switch (cue.kind) {
      case "HAND_STARTED": {
        const dealer = dealerPoint(seatPos(cue.button), orientation);
        const order = [...cue.seats.filter((s) => s > cue.button), ...cue.seats.filter((s) => s <= cue.button)];
        const rounds = 2;
        for (let r = 0; r < rounds; r++) {
          order.forEach((s, i) => {
            const at = t + (r * order.length + i) * ST.dealCard;
            flights.push({ kind: "card", from: dealer, to: seatPos(s), at, duration: T.deal, ease: "enter" });
            sounds.push({ name: "deal", at });
          });
        }
        order.forEach((s, i) => (seatCardDelays[s] = t + (order.length + i) * ST.dealCard + T.deal));
        t += rounds * order.length * ST.dealCard + T.deal;
        break;
      }
      case "BLIND": {
        if (cue.dead) {
          flights.push({ kind: "chips", from: seatPos(cue.seat), to: POT_POINT, at: t, duration: T.m, ease: "standard", amount: cue.amount });
        } else {
          flights.push({ kind: "chips", from: seatPos(cue.seat), to: betPos(cue.seat), at: t, duration: T.m, ease: "standard", amount: cue.amount });
          bets.set(cue.seat, (bets.get(cue.seat) ?? 0) + cue.amount);
        }
        sounds.push({ name: "chips", at: t });
        t += T.s;
        break;
      }
      case "ACTION": {
        if (cue.action === "FOLD") {
          sounds.push({ name: "fold", at: t });
          folds.push(cue.seat);
          // #7 An opponent's card backs fly to the centre (the muck); your own cards animate in the console.
          if (cue.seat !== hero) flights.push({ kind: "card", from: seatPos(cue.seat), to: POT_POINT, at: t, duration: T.m, ease: "exit" });
        }
        else if (cue.action === "CHECK") sounds.push({ name: "check", at: t });
        else {
          const added = cue.action === "CALL" ? (cue.amount ?? 0) : (cue.amount ?? 0) - (bets.get(cue.seat) ?? 0);
          bets.set(cue.seat, cue.action === "CALL" ? (bets.get(cue.seat) ?? 0) + (cue.amount ?? 0) : (cue.amount ?? 0));
          // One chip for a bet, three for an all in: the whole stack goes in.
          const chips = cue.allIn ? AWARD_CHIPS : 1;
          for (let c = 0; added > 0 && c < chips; c++) flights.push({ kind: "chips", from: seatPos(cue.seat), to: betPos(cue.seat), at: t + c * ST.chip, duration: T.m, ease: "standard", ...(c === 0 ? { amount: added } : {}) });
          if (added > 0) lands.push({ seat: cue.seat, at: t + T.m + (chips - 1) * ST.chip, strong: cue.allIn || cue.action === "RAISE" });
          sounds.push({ name: cue.allIn ? "allIn" : cue.action === "RAISE" ? "raise" : "chips", at: t });
        }
        t += T.m;
        break;
      }
      case "UNCALLED": {
        flights.push({ kind: "chips", from: betPos(cue.seat), to: seatPos(cue.seat), at: t, duration: T.m, ease: "standard", amount: cue.amount });
        labels.push({ pos: spots?.labels.get(cue.seat) ?? seatPos(cue.seat), text: `+${cue.amount.toLocaleString("en-US")} back`, at: t + T.m, tone: "return" });
        bets.set(cue.seat, Math.max(0, (bets.get(cue.seat) ?? 0) - cue.amount));
        sounds.push({ name: "chips", at: t });
        t += T.m;
        break;
      }
      case "COLLECT": {
        const moving = [...bets.entries()].filter(([, a]) => a > 0);
        // #3 The bet pills move to the pot 40 ms apart (stagger.chip) while the pot counts up.
        moving.forEach(([s, amount], i) => flights.push({ kind: "chips", from: betPos(s), to: POT_POINT, at: t + i * ST.chip, duration: T.l, ease: "standard", amount }));
        if (moving.length > 0) {
          sounds.push({ name: "sweep", at: t });
          const span = T.l + (moving.length - 1) * ST.chip;
          collect = { at: t, duration: span, from: sameHand ? potShown(prev!) : 0, to: potShown(next) };
          t += span;
        }
        bets.clear();
        break;
      }
      case "STREET": {
        const b = cue.board - 1;
        const second = cue.run === 2;
        const pool = second ? newRun2 : newCards;
        const cursor = second ? run2Cursor : boardCursor;
        const cards = (pool[b] ?? []).slice(cursor[b], (cursor[b] ?? 0) + cue.count);
        cursor[b] = (cursor[b] ?? 0) + cue.count;
        // #1 Each card drops in (deal) and turns face up (flip); flop cards 90 ms apart (stagger.flop).
        cards.forEach((c, i) => {
          boardDelays[second ? `r2:${c}` : c] = t + i * ST.flop;
          sounds.push({ name: "flip", at: t + i * ST.flop + T.deal });
        });
        if (cards.length > 0) t += (cards.length - 1) * ST.flop + T.deal + T.flip;
        break;
      }
      case "REVEAL":
        // #5 Shown cards turn face up (flip), one hand after the other with the pace's pause between them.
        if (revealed.length > 0) t += PACE_TIMES[next.config.pace ?? "NORMAL"].betweenHands;
        seatCardDelays[cue.seat] = t;
        revealed.push(cue.seat);
        sounds.push({ name: "flip", at: t });
        t += T.flip;
        break;
      case "MUCK":
        break;
      case "AWARD": {
        winnerAt = winnerAt || t;
        // #4 Three chips per share along a straight line, 40 ms apart; split pots run in parallel. The stack counts
        // up over the flight and the seat's +amount pill appears when the chips land (no floating label).
        for (const share of cue.shares) {
          for (let c = 0; c < AWARD_CHIPS; c++) flights.push({ kind: "chips", from: POT_POINT, to: seatPos(share.seat), at: t + c * ST.chip, duration: T.chips, ease: "standard", ...(c === 0 ? { amount: share.amount } : {}) });
          awards.push({ seat: share.seat, amount: share.amount, at: t, duration: T.chips + (AWARD_CHIPS - 1) * ST.chip });
        }
        if (!wonSound) sounds.push({ name: "win", at: t });
        wonSound = true;
        t += T.chips + (AWARD_CHIPS - 1) * ST.chip;
        break;
      }
    }
  }

  const k = speed;
  const scale = (n: number) => Math.round(n * k);
  const soundScale = k === 0 ? 0.25 : k; // with motion off, sounds still play, compressed
  return {
    flights: k === 0 ? [] : flights.map((f) => ({ ...f, at: scale(f.at), duration: scale(f.duration) })),
    labels: labels.map((l) => ({ ...l, at: scale(l.at) })),
    sounds: sounds.map((s) => ({ ...s, at: Math.round(s.at * soundScale) })),
    boardDelays: Object.fromEntries(Object.entries(boardDelays).map(([c, d]) => [c, scale(d)])),
    seatCardDelays: Object.fromEntries(Object.entries(seatCardDelays).map(([s, d]) => [Number(s), scale(d)])),
    winnerAt: scale(winnerAt),
    folds,
    revealed,
    collect: collect ? { ...collect, at: scale(collect.at), duration: scale(collect.duration) } : null,
    lands: k === 0 ? [] : lands.map((l) => ({ ...l, at: scale(l.at) })),
    awards: awards.map((a) => ({ ...a, at: scale(a.at), duration: scale(a.duration) })),
    reduced: k === 0,
    total: scale(t),
  };
}

/** The pot as the table shows it during a hand: everything in, less the bets still in front of the seats. */
function potShown(view: TableView): number {
  const hand = view.hand;
  if (!hand) return 0;
  return Math.max(0, hand.potTotal - hand.seats.reduce((a, s) => a + s.streetContribution, 0));
}

/** Cards that make each winning hand: winners' best five on the board their portion was won on. */
export function winningCards(view: TableView): { cards: Set<string>; winners: Set<number>; losers: Set<number> } {
  const cards = new Set<string>();
  const winners = new Set<number>();
  const r = view.hand?.result;
  if (!r) return { cards, winners, losers: new Set() };
  for (const pot of r.pots) {
    for (const portion of pot.portions) {
      for (const w of portion.winners) {
        winners.add(w);
        const reveal = r.reveals.find((x) => x.seat === w);
        // Best fives are listed per run, then per board.
        const boards = view.hand?.boards.length ?? 1;
        for (const c of reveal?.bestCards[(portion.run - 1) * boards + portion.board - 1] ?? []) cards.add(c);
      }
    }
  }
  const losers = new Set(r.reveals.map((x) => x.seat).filter((s) => !winners.has(s)));
  return { cards, winners, losers };
}
