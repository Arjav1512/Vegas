/** What the table shows for a hand: boards per run (with rabbit cards), result lines, run-it-twice votes. Pure. */
import type { TableView } from "@vegas/protocol";
import { formatChips } from "../lib/amount";

type Hand = NonNullable<TableView["hand"]>;

export interface BoardRow {
  readonly key: string;
  /** "Board 1", "Run 2", "Run 2 · Board 1", or "" for a plain single board. */
  readonly label: string;
  readonly cards: readonly string[];
  /** Rabbit-hunt cards filling the empty slots (shown dimmed). */
  readonly rabbit: readonly string[];
}

export function boardRows(hand: Hand | null): BoardRow[] {
  const boards = hand?.boards.length ? hand.boards : [[]];
  const runs = hand?.secondRun ? [boards, hand.secondRun] : [boards];
  const rows: BoardRow[] = [];
  runs.forEach((run, r) =>
    run.forEach((cards, b) => {
      const parts = [runs.length > 1 ? `Run ${r + 1}` : "", run.length > 1 ? `Board ${b + 1}` : ""].filter(Boolean);
      rows.push({ key: `${r}-${b}`, label: parts.join(" · "), cards, rabbit: r === 0 ? (hand?.rabbit?.[b] ?? []) : [] });
    }),
  );
  return rows;
}

/** One line per portion won, plus the 7-2 bounty and the jackpot drop. */
export function resultLines(view: TableView): string[] {
  const hand = view.hand;
  const r = hand?.result;
  if (!hand || !r) return [];
  const names = new Map(view.seats.filter((s) => s.player).map((s) => [s.seat, s.player!.nickname]));
  const boards = hand.boards.length;
  const lines = r.pots.flatMap((p) =>
    p.portions.map((q) => {
      const who = q.winners.map((w) => names.get(w) ?? `Seat ${w}`).join(" and ");
      const what = r.endedBy === "SHOWDOWN" && q.handName ? ` with ${q.handName.toLowerCase()}` : "";
      const pot = r.pots.length > 1 ? (p.index === 0 ? "main pot" : `side pot ${p.index}`) : "the pot";
      const where = [r.runs > 1 ? `run ${q.run}` : "", boards > 1 ? `board ${q.board}` : ""].filter(Boolean).join(", ");
      return `${who} ${q.winners.length > 1 ? "split" : "wins"} ${pot}${where ? ` (${where})` : ""}: ${formatChips(q.amount)}${what}`;
    }),
  );
  if (hand.bounty) lines.push(`7-2 bounty: ${names.get(hand.bounty.winner) ?? "the winner"} collects ${formatChips(hand.bounty.total)}`);
  if (r.jackpotDrop > 0) lines.push(`${formatChips(r.jackpotDrop)} to the bad beat jackpot`);
  return lines;
}

/** Run-it-twice votes in words, as they arrive (RQ-45). */
export function ritVoteLines(view: TableView): { name: string; text: string }[] {
  if (!view.rit) return [];
  const names = new Map(view.seats.filter((s) => s.player).map((s) => [s.seat, s.player!.nickname]));
  return view.rit.votes.map((v) => ({
    name: names.get(v.seat) ?? `Seat ${v.seat}`,
    text: v.vote === null ? "deciding…" : v.vote ? "wants to run it twice" : "wants one run",
  }));
}

/** The cards an opponent seat shows: all when shown at showdown, else the ones chosen after the hand (null = backs). */
export function visibleCards(seat: Hand["seats"][number]): (string | null)[] | null {
  if (seat.cards) return [...seat.cards];
  if (seat.shownCards.length === 0) return null;
  return [...seat.shownCards, ...Array.from({ length: Math.max(0, seat.cardCount - seat.shownCards.length) }, () => null)];
}

/**
 * Who won the main pot on one board of one run ("Ana wins", "Ana and Ben split"), for the label beside each board
 * when there is more than one. Null before the result or when the hand was won without a showdown.
 */
export function boardWinner(view: TableView, run: number, board: number): string | null {
  const r = view.hand?.result;
  if (!r || r.endedBy !== "SHOWDOWN") return null;
  const portion = r.pots[0]?.portions.find((q) => q.run === run + 1 && q.board === board + 1);
  if (!portion) return null;
  const names = new Map(view.seats.filter((s) => s.player).map((s) => [s.seat, s.player!.nickname]));
  const who = portion.winners.map((w) => names.get(w) ?? `Seat ${w}`);
  return who.length > 1 ? `${who.join(" and ")} split` : `${who[0]} wins`;
}

/** Seconds left until a server deadline. */
export function secondsLeft(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
