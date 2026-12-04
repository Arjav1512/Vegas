// What the Counter table shows for a TableView: seat states, bets, pot or result, board rows and the console mode.
// Pure: no React, no DOM, no clocks (callers pass `now`). The screen components render these models.
import type { TableView } from "@vegas/protocol";
import { winningCards } from "../lib/cuePlan";
import { boardWinner } from "./hand";

type Hand = NonNullable<TableView["hand"]>;
type HandSeat = Hand["seats"][number];

export type SeatState = "in" | "acting" | "folded" | "away" | "empty" | "pending" | "wait" | "showdown";
export type PillVariant = "win" | "prize" | "neutral" | "label";

export interface SeatModel {
  readonly seat: number;
  readonly state: SeatState;
  readonly name: string;
  readonly stack: number;
  readonly backs: number;
  readonly secondsLeft: number;
  readonly totalSeconds: number;
  readonly dealer: boolean;
  readonly cards: readonly string[] | undefined;
  readonly result: "win" | "show" | "lose" | undefined;
  readonly used: readonly number[];
  readonly pill: { readonly text: string; readonly variant: PillVariant } | undefined;
}

function names(view: TableView): Map<number, string> {
  return new Map(view.seats.filter((s) => s.player).map((s) => [s.seat, s.player!.nickname]));
}

function handSeat(view: TableView, seat: number): HandSeat | undefined {
  return view.hand?.seats.find((s) => s.seat === seat);
}

/** Chips each seat won in the hand just played (all pots, runs and boards). */
export function winnings(view: TableView): Map<number, number> {
  const out = new Map<number, number>();
  for (const pot of view.hand?.result?.pots ?? []) for (const q of pot.portions) for (const sh of q.shares) out.set(sh.seat, (out.get(sh.seat) ?? 0) + sh.amount);
  return out;
}

/** Seconds left on the acting seat's clock, and the clock's full length (time bank when it is running). */
export function turnClock(view: TableView, now: number): { seconds: number; total: number } | null {
  if (!view.turn) return null;
  const seconds = Math.max(0, (view.turn.deadline - now) / 1000);
  const total = view.turn.timeBank ? Math.max(seconds, view.config.timeBankSec) : view.config.actionTimeoutSec;
  return { seconds, total };
}

export function seatModel(view: TableView, seat: number, now: number): SeatModel {
  const slot = view.seats.find((s) => s.seat === seat);
  const p = slot?.player ?? null;
  const hs = handSeat(view, seat);
  const hand = view.hand;
  const pending = !p && (view.requests.some((r) => r.seat === seat) || view.you.request?.seat === seat);
  const base = { seat, name: p?.nickname ?? (pending ? (view.requests.find((r) => r.seat === seat)?.nickname ?? view.you.nickname) : ""), stack: p?.stack ?? 0, backs: 0, secondsLeft: 0, totalSeconds: view.config.actionTimeoutSec, dealer: Boolean(hand && hand.status !== "CLOSED" && hand.button === seat), cards: undefined, result: undefined, used: [], pill: undefined } as const;
  if (!p) return { ...base, state: pending ? "pending" : "empty" };
  const win = winningCards(view);
  const won = winnings(view).get(seat) ?? 0;
  if (hs && hand) {
    const visible = hs.cards && (hs.shown || hand.result) ? hs.cards : hs.shownCards.length > 0 ? hs.shownCards : null;
    if (visible && (hand.result || hs.shown || hs.shownCards.length > 0) && seat !== view.you.seat) {
      const result: SeatModel["result"] = win.winners.has(seat) ? "win" : win.losers.has(seat) ? "lose" : "show";
      const used = visible.map((c, i) => (win.cards.has(c) ? i : -1)).filter((i) => i >= 0);
      const pill = won > 0 ? { text: `+${won}`, variant: "win" as const } : result === "show" ? { text: "Shown", variant: "label" as const } : undefined;
      return { ...base, state: "showdown", cards: visible, result, used, pill };
    }
    if (hs.folded) return { ...base, state: "folded" };
    const acting = view.turn?.seat === seat;
    const clock = acting ? turnClock(view, now) : null;
    let pill: SeatModel["pill"];
    if (won > 0) pill = { text: `+${won}`, variant: "win" };
    else if (view.discard) pill = { text: view.discard.waiting.includes(seat) ? "Choosing" : "Done", variant: "label" };
    else if (hs.allIn) pill = { text: "All in", variant: "label" };
    return {
      ...base,
      state: acting ? "acting" : p.status === "SITTING_OUT" ? "away" : "in",
      backs: hs.cardCount,
      secondsLeft: clock?.seconds ?? 0,
      totalSeconds: clock?.total ?? view.config.actionTimeoutSec,
      pill,
    };
  }
  if (p.status === "SITTING_OUT") return { ...base, state: "away" };
  return { ...base, state: "wait" };
}

/** Bets in front of each seat this street. */
export function bets(view: TableView): { seat: number; amount: number }[] {
  if (!view.hand || view.hand.status === "CLOSED" || view.hand.result) return [];
  return view.hand.seats.filter((s) => s.streetContribution > 0).map((s) => ({ seat: s.seat, amount: s.streetContribution }));
}

export interface PotModel {
  readonly label: string;
  readonly amount: string;
  readonly tone: "pot" | "win" | "prize";
  readonly hand: string | undefined;
}

/** The pot in the middle, or the result after the hand ("MAYA WINS 240 · Flush, ace high", "SPLIT POT · 2 WAYS"). */
export function potModel(view: TableView): PotModel | null {
  const hand = view.hand;
  if (!hand) return null;
  const r = hand.result;
  const runs = hand.secondRun ? 2 : 1;
  const boards = hand.boards.length;
  if (r) {
    const won = winnings(view);
    const winners = [...won.keys()];
    const n = names(view);
    const main = r.pots[0]?.portions[0];
    const handName = r.endedBy === "SHOWDOWN" ? (main?.handName ?? undefined) : undefined;
    if (runs > 1 || boards > 1) {
      const per = Math.floor(r.pots.reduce((a, p) => a + p.amount, 0) / (runs * boards));
      return { label: `Pot · ${per} per ${runs > 1 ? "run" : "board"}`, amount: String(r.pots.reduce((a, p) => a + p.amount, 0)), tone: "pot", hand: undefined };
    }
    if (winners.length > 1) {
      return { label: `Split pot · ${winners.length} ways`, amount: winners.map((w) => won.get(w)).join(" / "), tone: "win", hand: handName };
    }
    const w = winners[0];
    return { label: `${w === view.you.seat ? "You win" : `${n.get(w ?? 0) ?? "Seat " + w} wins`}`, amount: String(w ? won.get(w) : 0), tone: "win", hand: handName };
  }
  const total = hand.potTotal - hand.seats.reduce((a, s) => a + s.streetContribution, 0);
  const label = hand.bombPot ? "Bomb pot" : hand.seats.some((s) => s.allIn) && hand.status !== "BETTING" ? "All in" : "Pot";
  return { label, amount: String(Math.max(0, total)), tone: "pot", hand: undefined };
}

export type CardState = "lifted" | "used" | "unused" | "rabbit";

export interface BoardRowModel {
  readonly cards: readonly string[];
  readonly states: Readonly<Record<number, CardState>>;
  readonly label: string | undefined;
  readonly tag: string | undefined;
  readonly winner: string | undefined;
}

/** Board rows: one for a plain board; per run and board for run it twice and double boards. */
export function boardModel(view: TableView): BoardRowModel[] {
  const hand = view.hand;
  if (!hand) return [{ cards: [], states: {}, label: undefined, tag: undefined, winner: undefined }];
  const boards = hand.boards.length ? hand.boards : [[]];
  const runs = hand.secondRun ? [boards, hand.secondRun] : [boards];
  const win = winningCards(view);
  const showdown = hand.result?.endedBy === "SHOWDOWN";
  const rows: BoardRowModel[] = [];
  runs.forEach((run, r) =>
    run.forEach((cards, b) => {
      const rabbit = r === 0 ? (hand.rabbit?.[b] ?? []) : [];
      const all = [...cards, ...rabbit];
      const states: Record<number, CardState> = {};
      all.forEach((c, i) => {
        if (i >= cards.length) states[i] = "rabbit";
        else if (showdown) states[i] = win.cards.has(c) ? "lifted" : "unused";
      });
      const multi = runs.length > 1 || run.length > 1;
      const label = multi ? (runs.length > 1 ? `Run ${r + 1}` : `Board ${b + 1}`) : undefined;
      const tag = multi ? (runs.length > 1 ? `R${r + 1}` : `B${b + 1}`) : undefined;
      rows.push({ cards: all, states, label, tag, winner: multi ? (boardWinner(view, r, b) ?? undefined) : undefined });
    }),
  );
  return rows;
}

export type ConsoleMode = "viewing" | "full" | "waiting-room" | "turn" | "pre-actions" | "folded" | "after-hand" | "between" | "sitting-out" | "busted" | "all-in";

export function consoleMode(view: TableView): ConsoleMode {
  const mine = view.seats.find((s) => s.seat === view.you.seat)?.player;
  if (view.you.seat === null || !mine) return view.seats.every((s) => s.player) ? "full" : "viewing";
  if (!view.started) return "waiting-room";
  if (view.legal) return "turn";
  if (mine.status === "SITTING_OUT") return "sitting-out";
  if (mine.status === "BUSTED") return "busted";
  const hand = view.hand;
  const hs = handSeat(view, view.you.seat);
  if (hand && hand.result) return "after-hand";
  if (hand && hand.status !== "CLOSED" && hs) {
    if (hs.folded) return "folded";
    if (hs.allIn) return "all-in";
    if (hand.status === "BETTING") return "pre-actions";
    return "all-in";
  }
  return "between";
}

/** "Then Leo, then you.": players still to act after the acting seat, up to you. */
export function orderLine(view: TableView): string {
  const hand = view.hand;
  if (!hand || !view.turn || hand.status !== "BETTING") return "";
  const n = names(view);
  const order = [...hand.seats].sort((a, b) => a.seat - b.seat);
  const i = order.findIndex((s) => s.seat === view.turn!.seat);
  if (i < 0) return "";
  const next: string[] = [];
  for (let k = 1; k < order.length; k++) {
    const s = order[(i + k) % order.length]!;
    if (s.folded || s.allIn) continue;
    if (s.seat === view.you.seat) {
      next.push("you");
      break;
    }
    next.push(n.get(s.seat) ?? `Seat ${s.seat}`);
    if (next.length >= 3) break;
  }
  return next.length ? `Then ${next.join(", then ")}.` : "";
}

/** "Maya bet 20.": the last bet or raise this street, when one is facing you. */
export function facingLine(view: TableView): string {
  const hand = view.hand;
  if (!hand || hand.currentBet === 0) return "";
  const top = hand.seats.filter((s) => s.lastAction === "BET" || s.lastAction === "RAISE" || s.lastAction === "ALL_IN").find((s) => s.streetContribution === hand.currentBet);
  if (!top || top.seat === view.you.seat) return "";
  const who = names(view).get(top.seat) ?? `Seat ${top.seat}`;
  const verb = top.lastAction === "RAISE" ? "raised to" : top.lastAction === "ALL_IN" ? "is all in for" : "bet";
  return `${who} ${verb} ${top.streetContribution}.`;
}

/** Amount you need to call right now (0 when you can check). */
export function toCall(view: TableView): number {
  const hand = view.hand;
  const mine = view.you.seat === null ? undefined : handSeat(view, view.you.seat);
  if (!hand || !mine) return 0;
  return Math.max(0, hand.currentBet - mine.streetContribution);
}

/** Your hole cards and their state for the hand panel. */
export function heroCards(view: TableView): { cards: readonly string[]; folded: boolean; lifted: ReadonlySet<number> } {
  const mine = view.you.seat === null ? undefined : handSeat(view, view.you.seat);
  const cards = mine?.cards ?? [];
  const win = winningCards(view);
  const lifted = new Set(cards.map((c, i) => (win.winners.has(view.you.seat ?? -1) && win.cards.has(c) ? i : -1)).filter((i) => i >= 0));
  return { cards, folded: Boolean(mine?.folded), lifted };
}

/** "NLH 1/2" for the header: the game and the blinds now in force. */
export function gameLabel(view: TableView): string {
  const v = view.hand?.variant ?? view.config.variant;
  const name = v === "PLO4" ? "PLO" : v === "PIN" ? "Pineapple" : v === "DBO" ? "DB PLO" : "NLH";
  return `${name} ${view.blinds.smallBlind}/${view.blinds.bigBlind}`;
}

/**
 * Raise preset labels in the design's words (action-panel.md): Min · ½ pot · ¾ pot · Pot · All-in. The engine names the
 * pot-limit ceiling "Max"; in a pot-limit game that ceiling is the pot.
 */
export function presetLabel(label: string, potLimit: boolean): string {
  if (label === "½ Pot") return "½ pot";
  if (label === "¾ Pot") return "¾ pot";
  if (label === "Max") return potLimit ? "Pot" : "Max";
  return label;
}
