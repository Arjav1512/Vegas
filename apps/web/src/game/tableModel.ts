// What the Counter table shows for a TableView: seat states, bets, pot or result, board rows and the console mode.
// Pure: no React, no DOM, no clocks (callers pass `now`). The screen components render these models.
import { readHandLabel, type TableView } from "@vegas/protocol";
import { winningCards } from "../lib/cuePlan";
import { rankText } from "../lib/cards";
import { resultLines as resultLinesFor } from "./hand";
import { kickerText } from "../lib/kicker";

type Hand = NonNullable<TableView["hand"]>;
type HandSeat = Hand["seats"][number];

export type SeatState = "in" | "acting" | "folded" | "away" | "empty" | "pending" | "wait" | "showdown";
/** The server clears a seat's last action when the street ends. "All in" has its own label. */
const LAST_ACTION: Readonly<Record<string, string>> = { CHECK: "Check", CALL: "Call", BET: "Bet", RAISE: "Raise" };
export type PillVariant = "win" | "prize" | "neutral" | "label";

export interface SeatModel {
  readonly seat: number;
  readonly state: SeatState;
  /** Their turn, or the table is resting on what they just did (pacing): the seat is lit either way. */
  readonly lit: boolean;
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
  /** Another player whose connection dropped (QA-03); never the viewer's own seat. */
  readonly offline: boolean;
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

/**
 * Seconds left on the acting seat's clock, and the clock's full length (time bank when it is running). The server starts
 * the clock once the cards are dealt, so until then it stands at the full time.
 */
export function turnClock(view: TableView, now: number): { seconds: number; total: number } | null {
  if (!view.turn) return null;
  const seconds = Math.max(0, (view.turn.deadline - now) / 1000);
  if (view.turn.timeBank) return { seconds, total: Math.max(seconds, view.config.timeBankSec) };
  const total = view.config.actionTimeoutSec;
  return { seconds: Math.min(total, seconds), total };
}

export function seatModel(view: TableView, seat: number, now: number): SeatModel {
  const slot = view.seats.find((s) => s.seat === seat);
  const p = slot?.player ?? null;
  const hs = handSeat(view, seat);
  const hand = view.hand;
  const pending = !p && (view.requests.some((r) => r.seat === seat) || view.you.request?.seat === seat);
  const base = { seat, lit: false, name: p?.nickname ?? (pending ? (view.requests.find((r) => r.seat === seat)?.nickname ?? view.you.nickname) : ""), stack: p?.stack ?? 0, backs: 0, secondsLeft: 0, totalSeconds: view.config.actionTimeoutSec, dealer: Boolean(hand && hand.status !== "CLOSED" && hand.button === seat), cards: undefined, result: undefined, used: [], pill: undefined, offline: Boolean(p && !p.connected && seat !== view.you.seat) } as const;
  if (!p) return { ...base, state: pending ? "pending" : "empty" };
  const win = winningCards(view);
  const won = totalWon(view, seat);
  // H8: everyone who pays the 7-2 bounty shows "−5" (phone: only seats showing cards; see CounterTable).
  const bounty = bountyModel(view);
  const pays = bounty && bounty.payers.includes(seat) ? { text: `−${bounty.each}`, variant: "neutral" as const } : undefined;
  if (hs && hand) {
    const visible = hs.cards && (hs.shown || hand.result) ? hs.cards : hs.shownCards.length > 0 ? hs.shownCards : null;
    if (visible && (hand.result || hs.shown || hs.shownCards.length > 0) && seat !== view.you.seat) {
      const result: SeatModel["result"] = win.winners.has(seat) ? "win" : win.losers.has(seat) ? "lose" : "show";
      const used = visible.map((c, i) => (win.cards.has(c) ? i : -1)).filter((i) => i >= 0);
      const pill = won > 0 ? { text: `+${won}`, variant: "win" as const } : pays ? pays : hs.allIn && !hand.result ? { text: "All in", variant: "label" as const } : result === "show" && hand.status !== "SHOWDOWN" ? { text: "Shown", variant: "label" as const } : undefined;
      return { ...base, state: "showdown", cards: visible, result, used, pill };
    }
    if (hs.folded) return { ...base, state: "folded", pill: pays ?? (base.offline ? { text: "Disconnected", variant: "label" } : undefined) };
    const acting = view.turn?.seat === seat;
    const clock = acting ? turnClock(view, now) : null;
    let pill: SeatModel["pill"];
    if (won > 0) pill = { text: `+${won}`, variant: "win" };
    else if (view.discard) pill = { text: view.discard.waiting.includes(seat) ? "Choosing" : "Done", variant: "label" };
    else if (hs.allIn) pill = { text: "All in", variant: "label" };
    // QA-03 (owner, 2026-12-09): a dropped player's seat says so, in the label pill, before their last action.
    pill ??= base.offline ? { text: "Disconnected", variant: "label" } : undefined;
    // What they last did, until the street ends (owner, 2026-12-20): a check would leave no trace otherwise.
    const last = acting ? undefined : LAST_ACTION[hs.lastAction ?? ""];
    pill ??= last ? { text: last, variant: "label" } : undefined;
    return {
      ...base,
      lit: acting || (!view.turn && hand.acted === seat),
      state: acting ? "acting" : p.status === "SITTING_OUT" ? "away" : "in",
      backs: hs.cardCount,
      secondsLeft: clock?.seconds ?? 0,
      totalSeconds: clock?.total ?? view.config.actionTimeoutSec,
      pill,
    };
  }
  const offlinePill = base.offline ? ({ text: "Disconnected", variant: "label" } as const) : undefined;
  if (p.status === "SITTING_OUT") return { ...base, state: "away", pill: offlinePill };
  return { ...base, state: "wait", pill: offlinePill };
}

/** How many cards each other seat shows face up now (seats showing none are left out). */
export function shownCounts(view: TableView): Map<number, number> {
  const out = new Map<number, number>();
  for (const s of view.hand?.seats ?? []) {
    const m = s.seat === view.you.seat ? null : seatModel(view, s.seat, 0);
    if (m?.state === "showdown" && m.cards) out.set(s.seat, m.cards.length);
  }
  return out;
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
    // H5, H6: a pot won without a showdown reads "Uncontested".
    const handName = r.endedBy === "SHOWDOWN" ? (main?.handName ?? undefined) : "Uncontested";
    if (runs > 1 || boards > 1) {
      const per = Math.floor(r.pots.reduce((a, p) => a + p.amount, 0) / (runs * boards));
      return { label: `Pot · ${per} per ${runs > 1 ? "run" : "board"}`, amount: String(r.pots.reduce((a, p) => a + p.amount, 0)), tone: "pot", hand: undefined };
    }
    if (winners.length > 1) {
      // Two shares fit side by side ("150 / 150"); with more winners the row would run over the seats and the board, so
      // the pot shows its total and each winner's seat shows its own share.
      const shares = winners.map((w) => won.get(w) ?? 0);
      return { label: `Split pot · ${winners.length} ways`, amount: winners.length > 2 ? String(shares.reduce((a, b) => a + b, 0)) : shares.join(" / "), tone: "win", hand: handName };
    }
    const w = winners[0];
    return { label: `${w === view.you.seat ? "You win" : `${n.get(w ?? 0) ?? "Seat " + w} wins`}`, amount: String(w ? won.get(w) : 0), tone: "win", hand: handName };
  }
  const total = hand.potTotal - hand.seats.reduce((a, s) => a + s.streetContribution, 0);
  const label = hand.bombPot ? "Bomb pot" : hand.seats.some((s) => s.allIn) && hand.status !== "BETTING" ? "All in" : "Pot";
  return { label, amount: String(Math.max(0, total)), tone: "pot", hand: undefined };
}

export type CardState = "lifted" | "used" | "unused" | "rabbit" | "best";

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
  const best = bestCards(view);
  const rows: BoardRowModel[] = [];
  runs.forEach((run, r) =>
    run.forEach((cards, b) => {
      const rabbit = r === 0 ? (hand.rabbit?.[b] ?? []) : [];
      const all = [...cards, ...rabbit];
      const multi = runs.length > 1 || run.length > 1;
      // With more than one board or run, each row outlines the cards its own winners used (H4).
      const used = multi ? rowWinningCards(view, r, b) : win.cards;
      const states: Record<number, CardState> = {};
      const mine = r === 0 ? best?.[b] : undefined;
      all.forEach((c, i) => {
        if (i >= cards.length) states[i] = "rabbit";
        else if (showdown) states[i] = used.has(c) ? "lifted" : "unused";
        else if (mine?.has(c)) states[i] = "best";
      });
      const label = multi ? (runs.length > 1 ? `Run ${r + 1}` : `Board ${b + 1}`) : undefined;
      const tag = multi ? (runs.length > 1 ? `R${r + 1}` : `B${b + 1}`) : undefined;
      const rr = multi ? runRows(view).find((x) => x.run === r + 1 && x.board === b + 1) : undefined;
      rows.push({ cards: all, states, label, tag, winner: rr ? (rr.hand ? `${rr.who} · ${rr.hand}` : rr.who) : undefined });
    }),
  );
  return rows;
}

/** E4: why you are away, for the console. The server sits you out after two timeouts in a row. */
export function sitOutText(reason: TableView["you"]["sitOutReason"], phone: boolean): string {
  // SPEC-GAP: E4 draws only the timeout case; "The host marked you away" uses the same line in the same place.
  const why = reason === "timeouts" ? (phone ? "You timed out twice in a row." : "You timed out twice in a row, so you were sat out.") : reason === "host" ? "The host marked you away." : "";
  const safe = phone ? "Your seat and stack are safe." : "Your seat and stack are safe. You're not dealt in until you come back.";
  return why ? `${why} ${safe}` : safe;
}

export type ConsoleMode = "viewing" | "full" | "waiting-room" | "turn" | "pre-actions" | "folded" | "after-hand" | "between" | "sitting-out" | "busted" | "all-in" | "showdown" | "rit-vote" | "discard";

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
  if (view.rit && hand && hand.status !== "CLOSED") return "rit-vote";
  if (view.discard && hand && hs && !hs.folded) return "discard";
  if (hand && hand.status !== "CLOSED" && hs) {
    if (hs.folded) return "folded";
    if (hand.status === "SHOWDOWN") return "showdown";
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

/** "Maya raises to 60": what the table is resting on before the turn passes (pacing); empty otherwise. */
export function restLine(view: TableView): string {
  const hand = view.hand;
  if (!hand || view.turn || hand.acted === undefined || hand.acted === null) return "";
  const s = handSeat(view, hand.acted);
  if (!s?.lastAction) return "";
  const you = s.seat === view.you.seat;
  const who = you ? "You" : (names(view).get(s.seat) ?? `Seat ${s.seat}`);
  const does = (verb: string) => `${who} ${you ? verb : `${verb}s`}`;
  switch (s.lastAction) {
    case "BET":
      return `${does("bet")} ${s.streetContribution}`;
    case "RAISE":
      return `${does("raise")} to ${s.streetContribution}`;
    case "ALL_IN":
      return `${who} ${you ? "are" : "is"} all in for ${s.streetContribution}`;
    default:
      return does(s.lastAction.toLowerCase());
  }
}

/** Amount you need to call right now (0 when you can check). */
export function toCall(view: TableView): number {
  const hand = view.hand;
  const mine = view.you.seat === null ? undefined : handSeat(view, view.you.seat);
  if (!hand || !mine) return 0;
  return Math.max(0, hand.currentBet - mine.streetContribution);
}

/**
 * Your best five per board while the hand is live (you.handBest, amended INV-8), as sets; null before the flop, after
 * the hand (the showdown highlight takes over) or when the host setting is off.
 */
export function bestCards(view: TableView): ReadonlySet<string>[] | null {
  const hand = view.hand;
  const sets = view.you.handBest;
  if (!hand || hand.result || hand.status === "POST_HAND" || hand.status === "CLOSED" || !sets) return null;
  return sets.map((five) => new Set(rankingCards(five ?? [])));
}

const RANK_ORDER = "23456789TJQKA";

/**
 * The cards that make the ranking, from your best five (owner, 2026-12-06): the pair, both pairs, the trips or the
 * quads, never the kickers. A straight, flush, full house or straight flush is made by all five; a high card by its
 * top card alone.
 */
export function rankingCards(five: readonly string[]): string[] {
  if (five.length < 5) return [...five];
  const counts = new Map<string, number>();
  for (const c of five) counts.set(c[0]!, (counts.get(c[0]!) ?? 0) + 1);
  const flush = new Set(five.map((c) => c[1])).size === 1;
  const ranks = [...counts.keys()].map((r) => RANK_ORDER.indexOf(r)).sort((a, b) => a - b);
  const straight = counts.size === 5 && (ranks[4]! - ranks[0]! === 4 || ranks.join() === "0,1,2,3,12");
  const full = counts.size === 2 && [...counts.values()].includes(3);
  if (flush || straight || full) return [...five];
  const made = five.filter((c) => counts.get(c[0]!)! >= 2);
  if (made.length > 0) return made;
  const top = five.reduce((a, b) => (RANK_ORDER.indexOf(b[0]!) > RANK_ORDER.indexOf(a[0]!) ? b : a));
  return [top];
}

/** Your hole cards and their state for the hand panel: winners lift after the hand, your best five during it. */
export function heroCards(view: TableView): { cards: readonly string[]; folded: boolean; lifted: ReadonlySet<number>; best: ReadonlySet<number> } {
  const mine = view.you.seat === null ? undefined : handSeat(view, view.you.seat);
  const cards = mine?.cards ?? [];
  const win = winningCards(view);
  // No lift for your cards with two runs (H4); with two boards the cards that played on a board you won lift (V4).
  const double = Boolean(view.hand?.secondRun);
  const lifted = new Set(double ? [] : cards.map((c, i) => (win.winners.has(view.you.seat ?? -1) && win.cards.has(c) ? i : -1)).filter((i) => i >= 0));
  const sets = mine?.folded ? null : bestCards(view);
  const best = new Set(sets ? cards.map((c, i) => (sets.some((x) => x.has(c)) ? i : -1)).filter((i) => i >= 0) : []);
  return { cards, folded: Boolean(mine?.folded), lifted, best };
}

/** One ranking badge per board from your hand label, each named in full ("Two pair, kings and nines"). */
export function bestBadges(label: string): { tag?: string; rank: string }[] {
  const parts = label.includes(" · Board 2") ? label.split(" · ") : [label];
  return parts.map((part, i) => ({ ...(parts.length > 1 ? { tag: `B${i + 1}` } : {}), rank: part.replace(/^Board \d+: /, "") }));
}

/** "NLH 1/2" for the header: the game and the blinds now in force. */
export function gameLabel(view: TableView): string {
  const v = view.hand?.variant ?? view.config.variant;
  const name = v === "PLO4" ? "PLO" : v === "PIN" ? "Pineapple" : v === "DBO" ? "Double board PLO" : "NLH";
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

export interface ResultText {
  readonly kicker: string;
  readonly title: string;
  readonly line: string;
  /** Desktop wording when it differs (H2). */
  readonly longLine?: string;
}

/**
 * The console's words after a hand (H1, H2): "Maya wins 240 · Flush, ace high beats your pair of kings.",
 * "Split pot · You and Raj tie. 300 splits two ways, 150 each.". SPEC-GAP: runs and boards (H4, V4 later) list every
 * result line; other cases not drawn (you win, everyone folded) follow the same shape.
 */
export function resultText(view: TableView): ResultText | null {
  const out = resultWords(view);
  const rule = boardRule(view);
  if (!out || !rule) return out;
  return { ...out, line: `${out.line} ${rule}`, ...(out.longLine ? { longLine: `${out.longLine} ${rule}` } : {}) };
}

/**
 * After a Double Board Omaha showdown: "Each board uses its own best two of your four hole cards." (pilot feedback,
 * 2026-12-21: a player thought the four hole cards split 2/2 between the boards; game-rules §14.4).
 */
export function boardRule(view: TableView): string | null {
  const hand = view.hand;
  if (hand?.variant !== "DBO" || hand.result?.endedBy !== "SHOWDOWN") return null;
  const dealt = view.you.seat !== null && hand.seats.some((s) => s.seat === view.you.seat);
  return `Each board uses its own best two of ${dealt ? "your" : "each player's"} four hole cards.`;
}

function resultWords(view: TableView): ResultText | null {
  const hand = view.hand;
  const r = hand?.result;
  if (!hand || !r) return null;
  const n = names(view);
  const won = winnings(view);
  const winners = [...won.keys()];
  const me = view.you.seat;
  const showdown = r.endedBy === "SHOWDOWN";
  const main = r.pots[0]?.portions[0];
  const handName = showdown ? (main?.handName ?? "") : "";
  const kicker = showdown ? "Showdown" : "Uncontested";
  if (r.runs > 1 && r.pots.length === 1 && hand.boards.length === 1) return runResultText(view);
  if (r.runs === 1 && r.pots.length === 1 && hand.boards.length > 1 && showdown) return boardResultText(view);
  if (r.runs > 1 || hand.boards.length > 1 || r.pots.length > 1) {
    const total = r.pots.reduce((a, p) => a + p.amount, 0);
    return { kicker, title: `Pot ${total}`, line: lines(view).join(" ") };
  }
  const name = (s: number) => (s === me ? "You" : (n.get(s) ?? `Seat ${s}`));
  if (winners.length > 1) {
    const total = winners.reduce((a, w) => a + (won.get(w) ?? 0), 0);
    const each = won.get(winners[0]!) ?? 0;
    const who = winners.map(name);
    const ways = winners.length === 2 ? "two" : String(winners.length);
    const both = who.slice(0, -1).join(", ") + ` and ${who.at(-1)}`;
    const split = `${total} splits ${ways} ways, ${each} each.`;
    const phrase = showdown ? handPhrase(handName) : null;
    return {
      kicker,
      title: "Split pot",
      line: `${both} tie. ${split}`,
      // H2 desktop has room for the hand: "You and Raj both have a queen-high straight."
      ...(phrase ? { longLine: `${both} ${winners.length === 2 ? "both" : "all"} have ${phrase}. ${split}` } : {}),
    };
  }
  const w = winners[0];
  if (w === undefined) return { kicker, title: "Hand over", line: "" };
  const high = newHighHand(view);
  if (high && showdown && view.highHand?.nickname === (n.get(w) ?? "")) {
    // H10: "High hand / Theo wins 180 / Four nines is the new high hand of the session. It shows in the header until
    // someone beats it." (phone: "Four nines. New high hand of the session.")
    const amount = won.get(w) ?? 0;
    return {
      kicker: "High hand",
      title: `${name(w)} ${w === me ? "win" : "wins"} ${amount}`,
      line: `${high.hand}. New high hand of the session.`,
      longLine: `${high.hand} is the new high hand of the session. It shows in the header until someone beats it.`,
    };
  }
  const bounty = bountyModel(view);
  if (bounty && bounty.winner === w) {
    // H8: "You win 155 / Pot 120, plus the 7-2 bounty: everyone dealt in pays 5 when 7-2 wins at showdown."
    const pot = won.get(w) ?? 0;
    const rule = `everyone dealt in pays ${bounty.each} when 7-2 wins at showdown.`;
    return {
      kicker: "7-2 bounty",
      title: `${name(w)} ${w === me ? "win" : "wins"} ${pot + bounty.total}`,
      line: `Pot ${pot} + bounty ${bounty.total}. ${rule.charAt(0).toUpperCase()}${rule.slice(1)}`,
      longLine: `Pot ${pot}, plus the 7-2 bounty: ${rule}`,
    };
  }
  const amount = won.get(w) ?? 0;
  const folded = `Everyone ${w === me ? "" : "else "}folded${foldStreet(view)}.`;
  const rabbit = rabbitWords(view);
  // H5 phone has room for less: "Everyone folded. The rabbit is shown for fun; it doesn't change the result."
  const short = rabbit ? { line: `Everyone ${w === me ? "" : "else "}folded. The rabbit is shown for fun; it doesn't change the result.`, longLine: [folded, rabbit].join(" ") } : null;
  if (w === me) return { kicker, title: `You win ${amount}`, ...(showdown ? { line: `${handName}.` } : (short ?? { line: folded })) };
  const myLabel = readHandLabel(view.you.handLabel);
  const mine = myLabel && showdown && hand.seats.find((x) => x.seat === me && !x.folded) ? myLabel : null;
  if (!showdown && short) return { kicker, title: `${name(w)} wins ${amount}`, ...short };
  // Same hand, decided by the kicker: "Pair of kings, ace kicker beats your pair of kings, queen kicker."
  const wk = seatKicker(view, w);
  const yk = seatKicker(view, me);
  const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
  const omaha = showdown && (hand.variant === "PLO4" || hand.variant === "DBO");
  const base = !showdown
    ? folded
    : mine && wk && yk && mine === handName && wk !== yk
      ? `${handName}, ${lower(wk)} beats your ${lower(mine)}, ${lower(yk)}.`
      : mine
        ? `${handName} beats your ${lower(mine)}.`
        : `${handName}.`;
  // V2: Omaha reminds everyone that exactly two hole cards play.
  if (omaha) return { kicker, title: `${name(w)} wins ${amount}`, line: `${base} Exactly two hole cards play.`, longLine: `${base} Omaha hands use exactly two hole cards and three from the board.` };
  const line = base;
  return { kicker, title: `${name(w)} wins ${amount}`, line };
}

function lines(view: TableView): string[] {
  // The console lists runs and boards with the same lines as the hand result.
  return resultLinesFor(view);
}

/** What you won in the hand just played (0 when nothing). */
export function heroWon(view: TableView): number {
  return view.you.seat === null ? 0 : totalWon(view, view.you.seat) + jackpotShare(view, view.you.seat).amount;
}

/** H9: what a seat gets from the bad beat jackpot paid on this hand, and as what. */
export function jackpotShare(view: TableView, seat: number): { amount: number; as: "loser" | "winner" | "table" | null } {
  const j = view.jackpotHit;
  if (!j) return { amount: 0, as: null };
  if (j.loser.seat === seat) return { amount: j.loser.amount, as: "loser" };
  if (j.winner.seat === seat) return { amount: j.winner.amount, as: "winner" };
  if (j.table.seats.includes(seat)) return { amount: j.table.each, as: "table" };
  return { amount: 0, as: null };
}

export interface JackpotRowModel {
  readonly name: string;
  readonly role: string;
  readonly amount: number;
  readonly cards?: readonly string[];
}

/**
 * H9 rows: "Theo · Four fours / Lost the hand · 50%", "Maya · Straight flush / Won the hand · 25%", "Table share /
 * 6 players dealt in · 50 each".
 */
export function jackpotRows(view: TableView): { total: number; rows: JackpotRowModel[] } | null {
  const j = view.jackpotHit;
  if (!j) return null;
  const n = names(view);
  const reveals = view.hand?.result?.reveals ?? [];
  const pct = (x: number) => `${Math.round((x / j.total) * 100)}%`;
  const who = (seat: number) => (seat === view.you.seat ? "You" : (n.get(seat) ?? `Seat ${seat}`));
  const person = (seat: number, amount: number, role: string): JackpotRowModel => {
    const rev = reveals.find((x) => x.seat === seat);
    const hand = rev?.handNames[0];
    return { name: hand ? `${who(seat)} · ${hand}` : who(seat), role: `${role} · ${pct(amount)}`, amount, ...(rev ? { cards: rev.cards } : {}) };
  };
  const rows = [person(j.loser.seat, j.loser.amount, "Lost the hand"), person(j.winner.seat, j.winner.amount, "Won the hand")];
  if (j.table.amount > 0) rows.push({ name: "Table share", role: `${j.table.seats.length} players dealt in · ${j.table.each} each`, amount: j.table.amount });
  return { total: j.total, rows };
}

/** What a seat won in the hand: its pot shares plus the 7-2 bounty when it collected it (H8: 120 + 35 = +155). */
export function totalWon(view: TableView, seat: number): number {
  const b = view.hand?.bounty;
  return (winnings(view).get(seat) ?? 0) + (b && b.winner === seat ? b.total : 0);
}

/** H8: the 7-2 bounty just paid: who collected it, who paid and how much each. */
export function bountyModel(view: TableView): { winner: number; total: number; each: number; payers: number[] } | null {
  const hand = view.hand;
  const b = hand?.bounty;
  if (!hand || !b || !hand.result) return null;
  const payers = hand.seats.map((s) => s.seat).filter((s) => s !== b.winner);
  return { winner: b.winner, total: b.total, each: payers.length ? Math.floor(b.total / payers.length) : 0, payers };
}

/** "Straight, queen high" -> "a queen-high straight" (H2 desktop: "You and Raj both have a queen-high straight."). */
export function handPhrase(handName: string): string | null {
  const m = /^(.+), (\w+) high$/.exec(handName);
  if (!m) return null;
  const words = `${m[2]!.toLowerCase()}-high ${m[1]!.toLowerCase()}`;
  return `${/^[aeiou8]/.test(words) ? "an" : "a"} ${words}`;
}

/** "River to come" / "Turn and river to come": the cards still to deal on the (first) board, for H3. */
export function toCome(view: TableView): string {
  const n = view.hand?.boards[0]?.length ?? 0;
  if (n >= 5) return "";
  if (n === 4) return "River to come";
  if (n === 3) return "Turn and river to come";
  return "Five cards to come";
}

export interface RitVoteRow {
  readonly seat: number;
  readonly name: string;
  readonly you: boolean;
  readonly vote: boolean | null;
}

/** H3: one row per player in the pot, you last ("Maya ✓ Twice", "You · Deciding"). */
export function ritVotes(view: TableView): RitVoteRow[] {
  if (!view.rit) return [];
  const n = names(view);
  const rows = view.rit.votes.map((v) => ({ seat: v.seat, name: v.seat === view.you.seat ? "You" : (n.get(v.seat) ?? `Seat ${v.seat}`), you: v.seat === view.you.seat, vote: v.vote }));
  return [...rows.filter((r) => !r.you), ...rows.filter((r) => r.you)];
}

/** H3 phone: "Maya voted twice. Both must agree." (everyone else's votes so far, then the rule). */
export function ritSummary(view: TableView): string {
  const rows = ritVotes(view);
  const voted = rows.filter((r) => !r.you && r.vote !== null).map((r) => `${r.name} voted ${r.vote ? "twice" : "once"}.`);
  const rule = rows.length > 2 ? "Everyone must agree." : "Both must agree.";
  return [...voted, rule].join(" ");
}

export interface RunRow {
  readonly run: number;
  readonly board: number;
  /** "R1" / "B1" (phone), as on the board rows. */
  readonly tag: string;
  /** "Maya", "You", "Maya and Raj". */
  readonly who: string;
  /** The winning hand in full words; empty without a showdown. */
  readonly hand: string;
  readonly amount: number;
  readonly youWon: boolean;
}

/** One row per run (and board) after a hand run twice or on two boards: who won it, with what, for how much (H4). */
export function runRows(view: TableView): RunRow[] {
  const hand = view.hand;
  const r = hand?.result;
  if (!hand || !r) return [];
  const n = names(view);
  const runs = r.runs;
  const boards = hand.boards.length;
  if (runs < 2 && boards < 2) return [];
  const showdown = r.endedBy === "SHOWDOWN";
  const out: RunRow[] = [];
  for (let run = 1; run <= runs; run++) {
    for (let board = 1; board <= boards; board++) {
      const portions = r.pots.flatMap((p) => p.portions.filter((q) => q.run === run && q.board === board));
      const main = portions[0];
      if (!main) continue;
      const who = main.winners.map((w) => (w === view.you.seat ? "You" : (n.get(w) ?? `Seat ${w}`)));
      const full = showdown ? (main.handName ?? "") : "";
      out.push({
        run,
        board,
        tag: runs > 1 ? `R${run}` : `B${board}`,
        who: who.length > 1 ? `${who.slice(0, -1).join(", ")} and ${who.at(-1)}` : (who[0] ?? ""),
        hand: full,
        amount: portions.reduce((a, q) => a + q.amount, 0),
        youWon: view.you.seat !== null && main.winners.includes(view.you.seat),
      });
    }
  }
  return out;
}

/** The cards the winners of one run and board used (reveals list best fives per run, then board). */
export function rowWinningCards(view: TableView, run: number, board: number): Set<string> {
  const out = new Set<string>();
  const hand = view.hand;
  const r = hand?.result;
  if (!hand || !r) return out;
  const idx = run * hand.boards.length + board;
  for (const p of r.pots) {
    for (const q of p.portions) {
      if (q.run !== run + 1 || q.board !== board + 1) continue;
      for (const w of q.winners) for (const c of r.reveals.find((x) => x.seat === w)?.bestCards[idx] ?? []) out.add(c);
    }
  }
  return out;
}

/** "a pair of kings", "a king-high straight": a hand name inside a sentence. */
function inSentence(handName: string): string {
  const phrase = handPhrase(handName);
  if (phrase) return phrase;
  const lower = handName.charAt(0).toLowerCase() + handName.slice(1);
  return /^(pair|straight|flush|full house|royal flush)/.test(lower) ? `a ${lower}` : lower;
}

/**
 * H4: "Ran it twice / Pot split by run / Run 1 goes to Maya with a pair of kings. Run 2 goes to you with a king-high
 * straight. 356 each." SPEC-GAP: one player winning every run is not drawn ("Maya wins both runs").
 */
function runResultText(view: TableView): ResultText {
  const rows = runRows(view);
  const who = new Set(rows.map((x) => x.who));
  const sentences = rows.map((x) => `Run ${x.run} goes to ${x.who === "You" ? "you" : x.who}${x.hand ? ` with ${inSentence(x.hand)}` : ""}.`);
  const same = rows.every((x) => x.amount === rows[0]!.amount);
  const tail = same && rows.length ? `${rows[0]!.amount} each.` : "";
  if (who.size === 1) {
    const w = rows[0]!.who;
    return { kicker: "Ran it twice", title: `${w} ${w === "You" ? "win" : "wins"} both runs`, line: [...sentences, tail].filter(Boolean).join(" ") };
  }
  return { kicker: "Ran it twice", title: "Pot split by run", line: [...sentences, tail].filter(Boolean).join(" ") };
}

/**
 * V4: "Double board · showdown / Boards split / Board 1 goes to Maya with an ace-high flush. Board 2 goes to you with a
 * queen-high straight. 180 each." SPEC-GAP: one player winning both boards is not drawn ("Maya wins both boards").
 */
function boardResultText(view: TableView): ResultText {
  const rows = runRows(view);
  const who = new Set(rows.map((x) => x.who));
  const sentences = rows.map((x) => `Board ${x.board} goes to ${x.who === "You" ? "you" : x.who}${x.hand ? ` with ${inSentence(x.hand)}` : ""}.`);
  const same = rows.every((x) => x.amount === rows[0]!.amount);
  const line = [...sentences, same && rows.length ? `${rows[0]!.amount} each.` : ""].filter(Boolean).join(" ");
  const kicker = "Double board · showdown";
  if (who.size === 1) {
    const w = rows[0]!.who;
    return { kicker, title: `${w} ${w === "You" ? "win" : "wins"} both boards`, line };
  }
  return { kicker, title: "Boards split", line };
}

/** H4 phone hand panel: "Ran it twice / You split the pot". */
export function runSummary(view: TableView): string {
  const rows = runRows(view);
  const mine = rows.filter((x) => x.youWon).length;
  if (mine === rows.length) return rows.length === 2 ? "You won both runs" : "You won every run";
  if (mine > 0) return "You split the pot";
  const w = new Set(rows.map((x) => x.who));
  return w.size === 1 ? `${[...w][0]} won ${rows.length === 2 ? "both runs" : "every run"}` : "You lost both runs";
}

/** H4 desktop hand panel: your hand on each run ("Run 1 · High card, king", "Run 2 · Straight, king high"). */
export function heroRunHands(view: TableView): { name: string; hand: string }[] {
  const hand = view.hand;
  const r = hand?.result;
  if (!hand || !r || r.runs < 2 || view.you.seat === null) return [];
  const mine = r.reveals.find((x) => x.seat === view.you.seat);
  if (!mine) return [];
  const B = hand.boards.length;
  return Array.from({ length: r.runs }, (_, i) => ({ name: `Run ${i + 1}`, hand: mine.handNames[i * B] ?? "" }));
}

/** " on the flop" / " before the flop": where a hand won without a showdown ended (H5). */
function foldStreet(view: TableView): string {
  const n = view.hand?.boards[0]?.length ?? 0;
  return n === 0 ? " before the flop" : n === 3 ? " on the flop" : n === 4 ? " on the turn" : " on the river";
}

/**
 * H5: "The rabbit: turn and river, shown for fun. They don't change the result." SPEC-GAP: the design names who asked
 * for it ("Theo asked for the rabbit"); the server does not send that, so the sentence leaves it out.
 */
export function rabbitWords(view: TableView): string {
  const rabbit = view.hand?.rabbit?.[0];
  if (!rabbit || rabbit.length === 0) return "";
  const what = rabbit.length >= 5 ? "the flop, turn and river" : rabbit.length === 2 ? "turn and river" : rabbit.length === 1 && (view.hand?.boards[0]?.length ?? 0) === 4 ? "the river" : "the next cards";
  const they = rabbit.length === 1 ? "It doesn't" : "They don't";
  return `The rabbit: ${what}, shown for fun. ${they} change the result.`;
}

/** H6: "Leo showed Q♣ Q♠.": other players who chose to show after the hand. */
export function shownByOthers(view: TableView): string {
  const hand = view.hand;
  if (!hand) return "";
  const n = names(view);
  return hand.seats
    .filter((s) => s.seat !== view.you.seat && s.shownCards.length > 0 && !s.cards)
    .map((s) => `${n.get(s.seat) ?? `Seat ${s.seat}`} showed ${s.shownCards.map(cardText).join(" ")}.`)
    .join(" ");
}

function cardText(c: string): string {
  return `${rankText(c)}${({ s: "♠", h: "♥", d: "♦", c: "♣" } as Record<string, string>)[c[1]!] ?? ""}`;
}

/** H7: a bomb pot's flop before anyone has bet: everyone's ante ("Everyone's in for 10") and whether there are two boards. */
export function bombIntro(view: TableView): { ante: number; double: boolean } | null {
  const hand = view.hand;
  if (!hand || !hand.bombPot || hand.street !== "FLOP" || hand.status !== "BETTING" || hand.currentBet > 0) return null;
  if (hand.seats.some((s) => s.lastAction !== null || s.streetContribution > 0)) return null;
  return { ante: Math.round(hand.potTotal / Math.max(1, hand.seats.length)), double: hand.boards.length > 1 };
}

/** H10: the high hand of the session was made in the hand just played. */
export function newHighHand(view: TableView): { holder: string; hand: string } | null {
  const h = view.highHand;
  if (!h || !view.hand?.result || h.handNumber !== view.handNumber) return null;
  return { holder: h.nickname, hand: h.handName };
}

/** A seat's kicker after a showdown on one board and run ("Ace kicker"), from its revealed best five. */
export function seatKicker(view: TableView, seat: number | null): string | null {
  const hand = view.hand;
  const r = hand?.result;
  if (seat === null || !hand || !r || r.endedBy !== "SHOWDOWN" || r.runs > 1 || hand.boards.length > 1) return null;
  const rev = r.reveals.find((x) => x.seat === seat);
  return rev ? kickerText(rev.handNames[0], rev.bestCards[0]) : null;
}

/**
 * The phone header's game line for the variants (V1-V4): "PLO 1/2 · pot limit", "Pineapple 1/2 · discard" (during the
 * discard step), "Double board PLO 1/2". Null for Hold'em, which keeps the blinds and level line.
 * SPEC-GAP: with rising blinds the variant line replaces the level countdown on the phone, as drawn.
 */
export function phoneGameLine(view: TableView): string | null {
  const v = view.hand?.variant ?? view.config.variant;
  const blinds = `${view.blinds.smallBlind}/${view.blinds.bigBlind}`;
  const me = view.seats.find((s) => s.seat === view.you.seat)?.player;
  const game = `${v === "PLO4" ? "PLO" : v === "DBO" ? "Double board PLO" : v === "PIN" ? "Pineapple" : "NLH"} ${blinds}`;
  // E4: while you sit out, the line says so instead of the level; E6: a watcher at a full table is "watching".
  if (me?.status === "SITTING_OUT") return `${game} · you're sitting out`;
  if (view.you.seat === null && view.seats.every((s) => s.player)) return `${game} · watching`;
  if (v === "PLO4") return `PLO ${blinds} · pot limit`;
  if (v === "DBO") return `Double board PLO ${blinds}`;
  if (v === "PIN" && view.discard) return `Pineapple ${blinds} · discard`;
  return null;
}

/** V3: how many of the other players have discarded ("4 of 6 done"). */
export function discardProgress(view: TableView): { done: number; total: number } | null {
  if (!view.discard || !view.hand) return null;
  const others = view.hand.seats.filter((s) => !s.folded && s.seat !== view.you.seat).map((s) => s.seat);
  return { done: others.filter((s) => !view.discard!.waiting.includes(s)).length, total: others.length };
}
