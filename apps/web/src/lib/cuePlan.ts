/**
 * Turns one snapshot's cues into a timeline: chip and card flights, floating amounts, sounds and appearance
 * delays for newly dealt or revealed cards. Pure (no DOM), so it is unit-tested. Times are in ms at normal speed
 * and then scaled by the personal animation speed (design.md §10).
 */
import type { TableView } from "@vegas/protocol";
import { betPoint, dealerPoint, type Orientation, type Point } from "./layout";
import type { SoundName } from "./sound";

export interface Flight {
  readonly kind: "chips" | "card";
  readonly from: Point;
  readonly to: Point;
  readonly at: number;
  readonly duration: number;
  readonly amount?: number;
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
  readonly total: number;
}

export const POT_POINT: Point = { x: 50, y: 36 };

const DUR = { deal: 260, dealGap: 85, chip: 360, collect: 440, card: 160, street: 650, reveal: 380, award: 640 };

export { betPoint };

export function planCues(prev: TableView | null, next: TableView, positions: ReadonlyMap<number, Point>, speed: number, orientation: Orientation = "landscape"): Plan {
  const flights: Flight[] = [];
  const labels: FloatLabel[] = [];
  const sounds: { name: SoundName; at: number }[] = [];
  const boardDelays: Record<string, number> = {};
  const seatCardDelays: Record<number, number> = {};
  const folds: number[] = [];
  let t = 0;
  let winnerAt = 0;
  const hero = next.you.seat;
  const seatPos = (s: number) => positions.get(s) ?? POT_POINT;
  const betPos = (s: number) => betPoint(seatPos(s), s === hero, orientation);
  const sameHand = prev?.hand && next.hand && prev.handNumber === next.handNumber;

  // Chips in front of each seat before this change, updated as cues play.
  const bets = new Map<number, number>();
  if (sameHand) for (const s of prev!.hand!.seats) if (s.streetContribution > 0) bets.set(s.seat, s.streetContribution);

  // Board cards that are new in this snapshot, in deal order per board.
  const prevBoards = sameHand ? prev!.hand!.boards : [];
  const newCards: string[][] = (next.hand?.boards ?? []).map((b, i) => b.filter((c) => !(prevBoards[i] ?? []).includes(c)));
  const boardCursor = newCards.map(() => 0);
  let wonSound = false;

  for (const cue of next.cues) {
    switch (cue.kind) {
      case "HAND_STARTED": {
        const dealer = dealerPoint(seatPos(cue.button), orientation);
        const order = [...cue.seats.filter((s) => s > cue.button), ...cue.seats.filter((s) => s <= cue.button)];
        const rounds = 2;
        for (let r = 0; r < rounds; r++) {
          order.forEach((s, i) => {
            const at = t + (r * order.length + i) * DUR.dealGap;
            flights.push({ kind: "card", from: dealer, to: seatPos(s), at, duration: DUR.deal });
            sounds.push({ name: "deal", at });
          });
        }
        order.forEach((s, i) => (seatCardDelays[s] = t + (order.length + i) * DUR.dealGap + DUR.deal));
        t += rounds * order.length * DUR.dealGap + DUR.deal;
        break;
      }
      case "BLIND": {
        if (cue.dead) {
          flights.push({ kind: "chips", from: seatPos(cue.seat), to: POT_POINT, at: t, duration: DUR.chip, amount: cue.amount });
        } else {
          flights.push({ kind: "chips", from: seatPos(cue.seat), to: betPos(cue.seat), at: t, duration: DUR.chip, amount: cue.amount });
          bets.set(cue.seat, (bets.get(cue.seat) ?? 0) + cue.amount);
        }
        sounds.push({ name: "chips", at: t });
        t += 120;
        break;
      }
      case "ACTION": {
        if (cue.action === "FOLD") {
          sounds.push({ name: "fold", at: t });
          folds.push(cue.seat);
        }
        else if (cue.action === "CHECK") sounds.push({ name: "check", at: t });
        else {
          const added = cue.action === "CALL" ? (cue.amount ?? 0) : (cue.amount ?? 0) - (bets.get(cue.seat) ?? 0);
          bets.set(cue.seat, cue.action === "CALL" ? (bets.get(cue.seat) ?? 0) + (cue.amount ?? 0) : (cue.amount ?? 0));
          if (added > 0) flights.push({ kind: "chips", from: seatPos(cue.seat), to: betPos(cue.seat), at: t, duration: DUR.chip, amount: added });
          sounds.push({ name: cue.allIn ? "allIn" : cue.action === "RAISE" ? "raise" : "chips", at: t });
        }
        t += DUR.chip;
        break;
      }
      case "UNCALLED": {
        flights.push({ kind: "chips", from: betPos(cue.seat), to: seatPos(cue.seat), at: t, duration: DUR.chip, amount: cue.amount });
        labels.push({ pos: seatPos(cue.seat), text: `+${cue.amount.toLocaleString("en-US")} back`, at: t + DUR.chip, tone: "return" });
        bets.set(cue.seat, Math.max(0, (bets.get(cue.seat) ?? 0) - cue.amount));
        sounds.push({ name: "chips", at: t });
        t += DUR.chip;
        break;
      }
      case "COLLECT": {
        const moving = [...bets.entries()].filter(([, a]) => a > 0);
        for (const [s, amount] of moving) flights.push({ kind: "chips", from: betPos(s), to: POT_POINT, at: t, duration: DUR.collect, amount });
        if (moving.length > 0) {
          sounds.push({ name: "sweep", at: t });
          t += DUR.collect;
        }
        bets.clear();
        break;
      }
      case "STREET": {
        const b = cue.board - 1;
        const cards = (newCards[b] ?? []).slice(boardCursor[b], (boardCursor[b] ?? 0) + cue.count);
        boardCursor[b] = (boardCursor[b] ?? 0) + cue.count;
        cards.forEach((c, i) => {
          boardDelays[c] = t + i * DUR.card;
          sounds.push({ name: "flip", at: t + i * DUR.card });
        });
        t += cards.length * DUR.card + DUR.street;
        break;
      }
      case "REVEAL":
        seatCardDelays[cue.seat] = t;
        sounds.push({ name: "flip", at: t });
        t += DUR.reveal;
        break;
      case "MUCK":
        break;
      case "AWARD": {
        winnerAt = winnerAt || t;
        for (const share of cue.shares) {
          flights.push({ kind: "chips", from: POT_POINT, to: seatPos(share.seat), at: t, duration: DUR.award, amount: share.amount });
          labels.push({ pos: seatPos(share.seat), text: `+${share.amount.toLocaleString("en-US")}`, at: t + DUR.award, tone: "win" });
        }
        if (!wonSound) sounds.push({ name: "win", at: t });
        wonSound = true;
        t += DUR.award;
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
    total: scale(t),
  };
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
